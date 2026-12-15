param([Parameter(Mandatory=$true)][string[]]$SkillRoot)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$manifest=Get-Content -Raw (Join-Path $root 'runtime/profiles.json') | ConvertFrom-Json
$checks=@{git='git';node='node';playwright='playwright-cli';actionlint='actionlint';zizmor='zizmor';'osv-scanner'='osv-scanner'}
$tools=@{}
$skills=@{}
$mcp=@{}
foreach($profile in $manifest.profiles.PSObject.Properties.Value){
  foreach($id in $profile.tools){
    if($tools.ContainsKey($id)){continue}
    if(!$checks.ContainsKey($id)){throw ('Unknown tool ID: '+$id)}
    $cmd=Get-Command $checks[$id] -ErrorAction SilentlyContinue | Select-Object -First 1
    if(!$cmd){$tools[$id]='missing';continue}
    try {
      $output=& $cmd.Source --version 2>&1
      if($LASTEXITCODE -eq 0 -and (($output | Out-String) -match '\d+\.\d+')){$tools[$id]='verified'}else{$tools[$id]='unverified'}
    } catch {$tools[$id]='unverified'}
  }
  foreach($id in $profile.skills){
    if($id -notmatch '^[a-z0-9][a-z0-9-]*$'){throw 'Invalid skill name'}
    if($skills.ContainsKey($id)){continue}
    $found=$false
    foreach($dir in $SkillRoot){$f=Join-Path (Join-Path $dir $id) 'SKILL.md'; if((Test-Path -LiteralPath $f -PathType Leaf) -and (Get-Item -LiteralPath $f).Length -gt 0){$found=$true;break}}
    # File presence is not proof that the runtime loaded the skill.
    $skills[$id]=if($found){'unverified'}else{'missing'}
  }
  foreach($id in $profile.mcp){$mcp[$id]='unverified'}
}
$runtime=opencode --version | Out-String
if($LASTEXITCODE -ne 0){throw 'Runtime version check failed'}
$version=[regex]::Match($runtime,'\d+\.\d+\.\d+').Value
$evidence=@{version=1;runtimeVersion=$version;tools=$tools;skills=$skills;mcp=$mcp}
$evidence | ConvertTo-Json -Depth 6 | node (Join-Path $root 'src/profile-readiness.mjs')
if($LASTEXITCODE -ne 0){throw 'Profile assessment failed'}
