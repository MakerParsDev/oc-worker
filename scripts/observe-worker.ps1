param(
  [Parameter(Mandatory=$true)][string]$WorkspaceId,
  [Parameter(Mandatory=$true)][string]$ProjectId,
  [Parameter(Mandatory=$true)][string]$IssueId,
  [Parameter(Mandatory=$true)][string]$RunId,
  [switch]$Follow,
  [ValidateRange(5,60)][int]$PollSeconds=12,
  [ValidateRange(1,150)][int]$MaxPolls=100
)
$ErrorActionPreference='Stop'
$repo='parsfilo/oc-worker'
$root=Split-Path $PSScriptRoot -Parent
if((git -C $root remote get-url origin) -ne 'https://github.com/parsfilo/oc-worker.git'){throw 'Unexpected checkout'}
if($WorkspaceId -notmatch '^[a-f0-9-]{36}$' -or $ProjectId -notmatch '^[a-f0-9-]{36}$' -or $IssueId -notmatch '^[A-Z][A-Z0-9]+-[1-9][0-9]*$' -or $RunId -notmatch '^[1-9][0-9]{0,15}$'){throw 'Invalid identity'}
$issue=multica issue get $IssueId --workspace-id $WorkspaceId --output json | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or $issue.identifier -ne $IssueId -or $issue.workspace_id -ne $WorkspaceId -or $issue.project_id -ne $ProjectId){throw 'Wrong issue scope'}
$rawComments=multica issue comment list $IssueId --workspace-id $WorkspaceId --output json
if($LASTEXITCODE -ne 0){throw 'Issue comments unavailable'}
$parsedComments=ConvertFrom-Json -InputObject ($rawComments | Out-String)
$comments=@($parsedComments | ForEach-Object {$_})
if($LASTEXITCODE -ne 0){throw 'Unable to read issue timeline'}
$runUrl='https://github.com/'+$repo+'/actions/runs/'+$RunId
$link=@($comments | Where-Object {$_.content -like ('Worker dispatch: '+$runUrl+' |*')})
if($link.Count -ne 1){throw 'Run must be bound to exactly one issue'}
$expectedSha=($link[0].content -split ' \| ')[1]
if($expectedSha -notmatch '^[a-f0-9]{40}$'){throw 'Invalid dispatch SHA'}
$seen=[System.Collections.Generic.HashSet[string]]::new()
foreach($comment in $comments){if($comment.content -match '^\[worker telemetry\] ([a-zA-Z0-9.:_-]+) '){[void]$seen.Add($Matches[1])}}
function Publish([string]$key,[string]$body){
  if($seen.Contains($key)){return}
  $msg='[worker telemetry] '+$key+' '+$body
  multica issue comment add $IssueId --workspace-id $WorkspaceId --content $msg --idempotency-key ('worker-telemetry-'+$IssueId+'-'+$RunId+'-'+$key) --output table | Out-Null
  if($LASTEXITCODE -ne 0){throw 'Telemetry write failed'}
  [void]$seen.Add($key)
  Write-Output $msg
}
for($i=0;$i -lt $MaxPolls;$i++){
  $run=gh run view $RunId -R $repo --json 'databaseId,workflowName,event,headSha,status,conclusion,jobs,url' | ConvertFrom-Json
  if($LASTEXITCODE -ne 0 -or [string]$run.databaseId -ne $RunId -or $run.workflowName -ne 'Remote worker' -or $run.event -ne 'workflow_dispatch' -or $run.headSha -ne $expectedSha -or $run.url -ne $runUrl){throw 'Untrusted run'}
  $stepCount=0
  foreach($job in @($run.jobs)){
    foreach($step in @($job.steps)){
      if($step.status -eq 'pending' -or !$step.name -or $step.number -lt 1){continue}
      $stepCount++
      if($stepCount -gt 35){throw 'Unexpected step count'}
      $key='step-'+$job.databaseId+'-'+$step.number+'-'+$step.status
      $cleanName=([string]$step.name -replace '[^a-zA-Z0-9 ._:/-]','').Trim()
      if($cleanName.Length -gt 100){$cleanName=$cleanName.Substring(0,100)}
      $at=if($step.status -eq 'completed'){$step.completedAt}else{$step.startedAt}
      $phase='status='+$step.status+' conclusion='+$step.conclusion+' time='+$at+' | '+$cleanName+' | '+$runUrl
      Publish $key $phase
    }
  }
  if($run.status -eq 'completed'){
    Publish 'terminal' ('status=completed conclusion='+$run.conclusion+' | '+$runUrl)
    if($run.conclusion -eq 'success'){
      & (Join-Path $root 'scripts/worker-controller.ps1') -Operation complete -WorkspaceId $WorkspaceId -ProjectId $ProjectId -IssueId $IssueId -RunId $RunId
      if(!$?){throw 'Receipt reconciliation failed'}
    }else{
      Publish 'failure' ('Result requires investigation. Check the failing step and artifact; issue is not complete. '+$runUrl)
    }
    exit 0
  }
  if(!$Follow){Write-Output ('OBSERVED '+$run.status);exit 0}
  Start-Sleep -Seconds $PollSeconds
}
throw 'Observation budget exhausted; task remains open'
