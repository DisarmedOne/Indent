# Installs, updates and uninstalls the built installer without any window.
# It changes the real user profile, so it only runs on a throwaway CI machine.
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'Refusing to run outside CI: this would replace the installed Indent.' }

$setup = (Get-ChildItem dist\Indent-Setup-*.exe | Select-Object -First 1).FullName
$dir = Join-Path $env:LOCALAPPDATA 'Programs\Indent'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Indent'

function Invoke-Setup($exe, $options) {
  $p = Start-Process $exe -ArgumentList $options -PassThru
  if (-not $p.WaitForExit(180000)) { $p.Kill(); throw "$exe $options did not finish" }
  if ($p.ExitCode) { throw "$exe $options exited with $($p.ExitCode)" }
}
function Assert($ok, $what) { if (-not $ok) { throw "Failed: $what" }; "ok: $what" }

Invoke-Setup $setup '/S'
Assert (Test-Path "$dir\Indent.exe") 'fresh install puts the app in place'
Assert (Test-Path "$dir\resources\app-update.yml") 'the app knows where to find updates'
Assert (Test-Path $key) 'it appears in installed apps'

Set-Content "$dir\stale.txt" 'from the old version'
Invoke-Setup $setup '--updated', '/S'
Assert ((Test-Path "$dir\Indent.exe") -and -not (Test-Path "$dir\stale.txt")) 'update replaces the old version'
Assert (-not (Test-Path "$dir.old") -and -not (Test-Path "$dir.new")) 'update leaves no spare folders'

# The uninstaller hands over to a temp copy and returns at once, so wait for the result.
Invoke-Setup "$dir\Uninstall Indent.exe" '--uninstall', '/S'
foreach ($i in 1..60) { if (-not (Test-Path $dir) -and -not (Test-Path $key)) { break }; Start-Sleep 1 }
Assert (-not (Test-Path $dir)) 'uninstall removes the app'
Assert (-not (Test-Path $key)) 'uninstall removes the installed-apps entry'
