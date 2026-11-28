$ErrorActionPreference = 'Stop'

$bundleDir = Join-Path $PSScriptRoot '..\src-tauri\target\release\bundle\nsis'
$bundleDir = [System.IO.Path]::GetFullPath($bundleDir)
if (-not (Test-Path -LiteralPath $bundleDir -PathType Container)) {
  throw "Tauri NSIS bundle directory not found: $bundleDir"
}

$candidates = Get-ChildItem -LiteralPath $bundleDir -File -Filter '*-setup.exe'
if (@($candidates).Count -ne 1) {
  throw "Expected one Ashen Crown NSIS setup executable, found $(@($candidates).Count)."
}

$runnerTemp = [System.IO.Path]::GetFullPath($env:RUNNER_TEMP).TrimEnd('\') + '\'
$installDir = [System.IO.Path]::GetFullPath((Join-Path $runnerTemp 'ashen-crown-desktop-smoke'))
if (-not $installDir.StartsWith($runnerTemp, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Refusing to install outside RUNNER_TEMP: $installDir"
}
if (Test-Path -LiteralPath $installDir) {
  throw "Smoke install directory already exists: $installDir"
}

$installer = Start-Process -FilePath $candidates[0].FullName -ArgumentList @('/S', "/D=$installDir") -PassThru
try {
  if (-not $installer.WaitForExit(90000)) {
    Stop-Process -Id $installer.Id -Force
    throw 'NSIS installer timed out after 90 seconds.'
  }
  if ($installer.ExitCode -ne 0) {
    throw "NSIS installer exited with code $($installer.ExitCode)."
  }

  # Cargo names the executable from the src-tauri package name (`app`);
  # Tauri's productName only controls the installer and display branding.
  $appPath = Join-Path $installDir 'app.exe'
  if (-not (Test-Path -LiteralPath $appPath -PathType Leaf)) {
    throw "Installed desktop executable not found: $appPath"
  }

  $process = Start-Process -FilePath $appPath -PassThru
  try {
    Start-Sleep -Seconds 8
    $process.Refresh()
    if ($process.HasExited) {
      throw "Desktop executable exited during startup with code $($process.ExitCode)."
    }
    Write-Host 'Installed desktop executable stayed running for the startup window.'
  }
  finally {
    $process.Refresh()
    if (-not $process.HasExited) {
      Stop-Process -Id $process.Id -Force
    }
  }
}
finally {
  $uninstaller = Join-Path $installDir 'uninstall.exe'
  if (Test-Path -LiteralPath $uninstaller -PathType Leaf) {
    $uninstallProcess = Start-Process -FilePath $uninstaller -ArgumentList '/S' -PassThru
    if (-not $uninstallProcess.WaitForExit(90000)) {
      Stop-Process -Id $uninstallProcess.Id -Force
      throw 'NSIS uninstaller timed out after 90 seconds.'
    }
    if ($uninstallProcess.ExitCode -ne 0) {
      throw "NSIS uninstaller exited with code $($uninstallProcess.ExitCode)."
    }
  }
}
