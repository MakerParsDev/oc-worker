param(
  [Parameter(Mandatory=$true)][string]$Repository,
  [Parameter(Mandatory=$true)][int]$Number,
  [Parameter(Mandatory=$true)][string]$ExpectedHead,
  [string]$WorkspaceId='',
  [string]$ProjectId='',
  [string]$IssueId=''
)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
if((git -C $root remote get-url origin) -ne 'https://github.com/parsfilo/oc-worker.git'){throw 'Wrong controller checkout'}
if($Repository -notmatch '^(?:oaslananka|parsfilo)/[a-zA-Z0-9_.-]+$' -or $ExpectedHead -notmatch '^[a-f0-9]{40}$' -or $Number -lt 1){throw 'Invalid target identity'}
$pr=gh pr view $Number -R $Repository --json 'number,state,isDraft,headRefOid,mergeStateStatus,reviewDecision,statusCheckRollup,comments,url' | ConvertFrom-Json
if($LASTEXITCODE -ne 0){throw 'PR lookup failed'}
$reviews=@(gh api ('repos/'+$Repository+'/pulls/'+$Number+'/comments?per_page=100') | ConvertFrom-Json)
if($LASTEXITCODE -ne 0){throw 'PR review comments unavailable'}
$inputJson=@{pr=$pr;reviewComments=$reviews} | ConvertTo-Json -Depth 35 -Compress
$result=$inputJson | node (Join-Path $root 'src/pr-gate.mjs') $Repository $ExpectedHead | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or !$result.state){throw 'Gate evaluation failed'}
$output=$result | ConvertTo-Json -Depth 10 -Compress
Write-Output $output
if($IssueId){
  if($WorkspaceId -notmatch '^[a-f0-9-]{36}$' -or $ProjectId -notmatch '^[a-f0-9-]{36}$' -or $IssueId -notmatch '^[A-Z][A-Z0-9]+-[1-9][0-9]*$'){throw 'Invalid Multica identity'}
  $issue=multica issue get $IssueId --workspace-id $WorkspaceId --output json | ConvertFrom-Json
  if($LASTEXITCODE -ne 0 -or $issue.workspace_id -ne $WorkspaceId -or $issue.project_id -ne $ProjectId){throw 'Issue mismatch'}
  $sha256=[Security.Cryptography.SHA256]::Create()
  try{$bytes=$sha256.ComputeHash([Text.Encoding]::UTF8.GetBytes($output))}
  finally{$sha256.Dispose()}
  $digest=([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant().Substring(0,16)
  $msg='PR gate: '+$result.state+' | '+$result.url+' | head '+$ExpectedHead+' | checks '+$result.checks.total+' (failed: '+@($result.checks.failed).Count+', pending: '+@($result.checks.waiting).Count+') | reasons: '+($result.reasons -join ',')
  multica issue comment add $IssueId --workspace-id $WorkspaceId --content $msg --idempotency-key ('pr-gate-'+$IssueId+'-'+$digest) --output table | Out-Null
  if($LASTEXITCODE -ne 0){throw 'PR gate could not be recorded'}
}
if(!$result.ready){exit 2}
