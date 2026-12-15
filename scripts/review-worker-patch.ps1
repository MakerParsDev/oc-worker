param(
  [Parameter(Mandatory=$true)][string]$WorkspaceId,
  [Parameter(Mandatory=$true)][string]$ProjectId,
  [Parameter(Mandatory=$true)][string]$IssueId,
  [Parameter(Mandatory=$true)][string]$RunId,
  [Parameter(Mandatory=$true)][string]$AllowedPath,
  [switch]$Publish
)
$ErrorActionPreference='Stop'
$repo='parsfilo/oc-worker'
$root=Split-Path $PSScriptRoot -Parent
if((git -C $root remote get-url origin) -ne 'https://github.com/parsfilo/oc-worker.git'){throw 'Wrong repository'}
if($WorkspaceId -notmatch '^[a-f0-9-]{36}$' -or $ProjectId -notmatch '^[a-f0-9-]{36}$' -or $IssueId -notmatch '^[A-Z][A-Z0-9]+-[1-9][0-9]*$' -or $RunId -notmatch '^[1-9][0-9]{0,15}$'){throw 'Invalid task identity'}
if($AllowedPath -notmatch '^test/[a-zA-Z0-9_./-]+\.test\.mjs$' -or $AllowedPath.Contains('..') -or $AllowedPath.StartsWith('/')){throw 'Unapproved patch path'}
$issue=multica issue get $IssueId --workspace-id $WorkspaceId --output json | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or $issue.identifier -ne $IssueId -or $issue.workspace_id -ne $WorkspaceId -or $issue.project_id -ne $ProjectId){throw 'Issue mismatch'}
$rawComments=multica issue comment list $IssueId --workspace-id $WorkspaceId --output json
if($LASTEXITCODE -ne 0){throw 'Issue comments unavailable'}
$comments=@((ConvertFrom-Json -InputObject ($rawComments | Out-String)) | ForEach-Object {$_})
$url='https://github.com/'+$repo+'/actions/runs/'+$RunId
$link=@($comments | Where-Object {$_.content -like ('Worker dispatch: '+$url+' |*')})
if($link.Count -ne 1){throw 'Worker run must be uniquely linked to task'}
$parts=$link[0].content -split ' \| '
if($parts.Count -ne 6 -or $parts[0] -ne ('Worker dispatch: '+$url) -or $parts[2] -ne 'task' -or $parts[4] -ne $repo -or $parts[5] -notmatch '^[a-f0-9]{40}$'){throw 'Task dispatch record invalid'}
$workflowSha=$parts[1]
$targetSha=$parts[5]
$run=gh run view $RunId -R $repo --json 'databaseId,workflowName,event,headSha,status,conclusion,url,jobs' | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or [string]$run.databaseId -ne $RunId -or $run.workflowName -ne 'Remote worker' -or $run.event -ne 'workflow_dispatch' -or $run.url -ne $url -or $run.headSha -ne $workflowSha -or $run.status -ne 'completed'){throw 'Unverified run evidence'}
$folder=Join-Path $env:TEMP ('worker-patch-artifact-'+$RunId+'-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $folder | Out-Null
try {
  gh run download $RunId -R $repo -n ('worker-result-'+$RunId) -D $folder | Out-Null
  if($LASTEXITCODE -ne 0){throw 'No worker artifact'}
  $raw=node (Join-Path $root 'src/patch-policy.mjs') $repo $targetSha $folder
  if($LASTEXITCODE -ne 0){throw 'Patch policy rejected the worker artifact'}
  $candidate=$raw | ConvertFrom-Json
  if(!$candidate.readyForReview){throw 'Candidate not verified'}
  git -C $root fetch origin main | Out-Null
  if($LASTEXITCODE -ne 0){throw 'Target revision fetch failed'}
  git -C $root merge-base --is-ancestor $targetSha origin/main
  if($LASTEXITCODE -ne 0){throw 'Target revision no longer belongs to main'}
  $worktree=Join-Path $env:USERPROFILE ('Desktop/OPS_WORKSPACE/GITHUB/.worktrees/parsfilo/oc-worker/patch-'+$RunId)
  $branch='worker/recovered-'+$RunId
  if(Test-Path -LiteralPath $worktree){throw 'Existing worktree requires explicit reconciliation'}
  git -C $root show-ref --verify --quiet ('refs/heads/'+$branch)
  if($LASTEXITCODE -eq 0){throw 'Existing candidate branch requires explicit reconciliation'}
  New-Item -ItemType Directory -Force -Path (Split-Path $worktree -Parent) | Out-Null
  git -C $root worktree add -b $branch $worktree $targetSha
  if($LASTEXITCODE -ne 0){throw 'Unable to create isolated review worktree'}
  $patch=Join-Path $folder 'patch.diff'
  git -C $worktree apply --check -- $patch
  if($LASTEXITCODE -ne 0){throw 'Patch does not apply cleanly'}
  git -C $worktree apply -- $patch
  if($LASTEXITCODE -ne 0){throw 'Patch application failed'}
  git -C $worktree add -N -- .
  if($LASTEXITCODE -ne 0){throw 'Unable to inspect patch paths'}
  $changed=@(git -C $worktree diff --name-only HEAD --)
  if($LASTEXITCODE -ne 0 -or !$changed.Count -or @($changed | Where-Object {$_ -ne $AllowedPath}).Count){throw 'Patch modifies files outside approved scope'}
  git -C $worktree diff --check
  if($LASTEXITCODE -ne 0){throw 'Patch fails whitespace validation'}
  $manifest=Join-Path $worktree 'package.json'
  if(!(Test-Path $manifest)){throw 'Target has no validation manifest'}
  npm --prefix $worktree test
  if($LASTEXITCODE -ne 0){throw 'Trusted target test validation failed'}
  $preview=git -C $worktree diff --stat HEAD --
  Write-Output ('PATCH_VERIFIED '+$RunId+' '+$candidate.modelOutcome+' '+$candidate.patchSha256)
  Write-Output $preview
  if(!$Publish){
    Write-Output ('REVIEW_WORKTREE '+$worktree)
    exit 0
  }
  $author=git -C $worktree var GIT_AUTHOR_IDENT
  $committer=git -C $worktree var GIT_COMMITTER_IDENT
  if($author -notlike 'parsfilo <64752841+parsfilo@users.noreply.github.com> *' -or $committer -notlike 'parsfilo <64752841+parsfilo@users.noreply.github.com> *'){throw 'Unverified owner commit identity'}
  git -C $worktree add -- $AllowedPath
  if($LASTEXITCODE -ne 0){throw 'Staging failed'}
  git -C $worktree diff --cached --check
  if($LASTEXITCODE -ne 0){throw 'Staged changes fail validation'}
  git -C $worktree commit -m 'Test malformed task revisions'
  if($LASTEXITCODE -ne 0){throw 'Commit failed'}
  $commit=git -C $worktree rev-parse HEAD
  $previous=gh api user --jq .login
  if($LASTEXITCODE -ne 0 -or !$previous){throw 'Unknown acting GitHub identity'}
  try {
    if($previous -ne 'parsfilo'){
      gh auth switch --hostname github.com --user parsfilo | Out-Null
      if($LASTEXITCODE -ne 0){throw 'Account switching failed'}
    }
    if((gh api user --jq .login) -ne 'parsfilo'){throw 'Wrong GitHub account'}
    $info=gh repo view $repo --json nameWithOwner,visibility,viewerPermission | ConvertFrom-Json
    if($info.nameWithOwner -ne $repo -or $info.visibility -ne 'PUBLIC' -or $info.viewerPermission -notin @('ADMIN','MAINTAIN','WRITE')){throw 'Missing repository write authorization'}
    git -C $worktree -c credential.helper= -c 'credential.helper=!gh auth git-credential' -c credential.username=parsfilo push origin $branch
    if($LASTEXITCODE -ne 0){throw 'Branch push failed'}
    $body='Add a focused regression test for malformed target revisions. The change was recovered from a partial remote worker result and independently validated with the repository test suite before publication. Follow-up checks and review must pass before completion.'
    $prUrl=gh pr create -R $repo --base main --head $branch --title 'Test malformed task revisions' --body $body
    if($LASTEXITCODE -ne 0){throw 'PR creation failed; inspect pushed branch'}
    Write-Output ('PR_CREATED '+$prUrl.Trim()+' '+$commit)
  }finally{
    if($previous -ne 'parsfilo'){gh auth switch --hostname github.com --user $previous | Out-Null}
  }
  $msg='Worker patch independently validated and opened for CI review: '+$prUrl.Trim()+' | source '+$url+' | exact target '+$targetSha+' | candidate status '+$candidate.status
  multica issue comment add $IssueId --workspace-id $WorkspaceId --content $msg --idempotency-key ('worker-patch-pr-'+$IssueId+'-'+$RunId) --output table | Out-Null
  if($LASTEXITCODE -ne 0){throw 'PR published but issue linkage failed'}
}finally{
  Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
}
