param(
  [Parameter(Mandatory=$true)][string]$WorkspaceId,
  [Parameter(Mandatory=$true)][string]$ProjectId,
  [Parameter(Mandatory=$true)][string]$IssueId,
  [Parameter(Mandatory=$true)][string]$Repository,
  [Parameter(Mandatory=$true)][string]$RunId,
  [Parameter(Mandatory=$true)][string]$HeadSha,
  [Parameter(Mandatory=$true)][string]$WorkflowName
)
$ErrorActionPreference='Stop'
if($WorkspaceId -notmatch '^[a-f0-9-]{36}$' -or $ProjectId -notmatch '^[a-f0-9-]{36}$' -or $IssueId -notmatch '^[A-Z][A-Z0-9]+-[1-9][0-9]*$'){throw 'Invalid Multica identity'}
$receipt=node (Join-Path $PSScriptRoot '../src/ci-receipt.mjs') $Repository $RunId $HeadSha $WorkflowName | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or !$receipt.accepted){throw 'CI evidence not accepted'}
$issue=multica issue get $IssueId --workspace-id $WorkspaceId --output json | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or $issue.workspace_id -ne $WorkspaceId -or $issue.project_id -ne $ProjectId -or $issue.identifier -ne $IssueId){throw 'Issue scope mismatch'}
if(!$issue.description.Contains($Repository) -or !$issue.description.Contains($HeadSha) -or !$issue.description.Contains($receipt.url) -or !$issue.description.Contains($WorkflowName)){throw 'Issue not bound to exact CI receipt'}
if($issue.status -eq 'done'){Write-Output 'Already done'; exit 0}
if($issue.assignee_id -or $issue.status -notin @('backlog','todo','in_progress','in_review')){throw 'Issue not available for manual CI reconciliation'}
$marker='Verified CI receipt: '+$receipt.url+' | '+$receipt.headSha+' | '+$receipt.workflowName+' | '+$receipt.jobCount+' successful job(s). CI validation only; no AI execution or target publication.'
$comments=multica issue comment list $IssueId --workspace-id $WorkspaceId --output json | ConvertFrom-Json
if($LASTEXITCODE -ne 0){throw 'Comment lookup failed'}
if(!(@($comments | Where-Object {$_.content -eq $marker}).Count)){
  multica issue comment add $IssueId --workspace-id $WorkspaceId --content $marker --output table
  if($LASTEXITCODE -ne 0){throw 'Comment failed; inspect before retry'}
}
multica issue status $IssueId done --workspace-id $WorkspaceId --no-start
if($LASTEXITCODE -ne 0){throw 'Status update failed'}
$verified=multica issue get $IssueId --workspace-id $WorkspaceId --output json | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or $verified.status -ne 'done'){throw 'Final status not verified'}
Write-Output ('Verified '+$IssueId+' done')
