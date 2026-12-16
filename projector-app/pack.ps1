# Builds Projector and puts it in dist\Projector\ with libmpv-2.dll beside it, ready to run or copy.
#   .\pack.ps1            build and pack; refresh the Desktop shortcut to that build
#   .\pack.ps1 -Zip       also write dist\Projector.zip
#   .\pack.ps1 -Install   then copy to %LOCALAPPDATA%\Programs\Projector and a Start Menu shortcut
param([switch]$Zip, [switch]$Install)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dll = Join-Path $root 'vendor\libmpv-2.dll'

# check the DLL first, so a missing one fails before a long build
if (-not (Test-Path $dll)) {
  Write-Error "Missing $dll. Download mpv-dev-x86_64-*.7z (see 'Get libmpv' in projector-app\README.md), unpack it and put libmpv-2.dll in projector-app\vendor\." -ErrorAction Continue
  exit 1
}

Push-Location (Join-Path $root 'src-tauri')
try {
  cargo build --release
  if ($LASTEXITCODE) { throw "cargo build failed ($LASTEXITCODE)" }
} finally { Pop-Location }

$target = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { Join-Path $root 'src-tauri\target' }
$exe = Join-Path $target 'release\projector.exe'
if (-not (Test-Path $exe)) { throw "Built exe not found at $exe" }

$out = Join-Path $root 'dist\Projector'
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force $out | Out-Null
$packed = Join-Path $out 'Projector.exe'
Copy-Item $exe $packed
Copy-Item $dll $out
Write-Host "Packed: $out (Projector.exe + libmpv-2.dll)"

# Desktop always opens this pack folder, so a new pack is what the shortcut launches
$desk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Projector.lnk'
$w = New-Object -ComObject WScript.Shell
$sc = $w.CreateShortcut($desk)
$sc.TargetPath = $packed
$sc.WorkingDirectory = $out
$sc.Description = 'Projector (latest pack)'
$sc.Save()
Write-Host "Desktop shortcut: $desk -> $packed"

if ($Zip) {
  $zipPath = Join-Path $root 'dist\Projector.zip'
  if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
  Compress-Archive -Path $out -DestinationPath $zipPath
  Write-Host "Zipped: $zipPath"
}

if ($Install) {
  & (Join-Path $root 'install.ps1')
  if ($LASTEXITCODE) { exit $LASTEXITCODE }
}
