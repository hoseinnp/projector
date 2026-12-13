# Copies dist\Projector to %LOCALAPPDATA%\Programs\Projector and a Start Menu shortcut.
#   .\install.ps1              pack if needed, then install for this user
#   .\install.ps1 -Uninstall   remove the copy and the shortcut
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dst = Join-Path $env:LOCALAPPDATA 'Programs\Projector'
$start = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs\Projector.lnk'

if ($Uninstall) {
  if (Test-Path $dst) { Remove-Item $dst -Recurse -Force }
  if (Test-Path $start) { Remove-Item $start -Force }
  Write-Host "Removed Projector from $dst"
  exit 0
}

$packed = Join-Path $root 'dist\Projector\Projector.exe'
if (-not (Test-Path $packed)) {
  & (Join-Path $root 'pack.ps1')
  if ($LASTEXITCODE) { exit $LASTEXITCODE }
}
if (-not (Test-Path $packed)) { throw "Nothing to install. Run pack.ps1 first." }

if (Test-Path $dst) { Remove-Item $dst -Recurse -Force }
Copy-Item (Join-Path $root 'dist\Projector') $dst -Recurse
$w = New-Object -ComObject WScript.Shell
$sc = $w.CreateShortcut($start)
$sc.TargetPath = Join-Path $dst 'Projector.exe'
$sc.WorkingDirectory = $dst
$sc.Description = 'Projector'
$sc.Save()
Write-Host "Installed: $dst"
Write-Host "Start Menu: $start"
