$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$base = Join-Path $env:TEMP ('cta-stop-' + [guid]::NewGuid().ToString('N'))
$app = Join-Path $base 'app install'
$priorData = $env:CTA_DATA_DIR
$owned = New-Object 'System.Collections.Generic.List[System.Diagnostics.Process]'
$powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
try {
    New-Item -ItemType Directory -Path "$app\runtime", "$app\app\dist", "$base\data" -Force | Out-Null
    $env:CTA_DATA_DIR = "$base\data"
    Copy-Item -LiteralPath (Get-Command node.exe).Source -Destination "$app\runtime\node.exe"
    Copy-Item -LiteralPath (Get-Command node.exe).Source -Destination "$app\ConnectToAside.exe"
    Copy-Item -LiteralPath "$repo\tests\fixtures\process-owner.cjs" -Destination "$app\app\dist\cli.js"
    foreach ($role in 'stdio','update','tray') {
        $exe = if ($role -eq 'tray') { "$app\ConnectToAside.exe" } else { "$app\runtime\node.exe" }
        $args = '"' + "$app\app\dist\cli.js" + '" ' + $role + ' "' + $base + '" "' + "$repo\dist\commands\runner.js" + '"'
        $owned.Add((Start-Process -FilePath $exe -ArgumentList $args -WindowStyle Hidden -PassThru))
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    do {
        $ready = (Test-Path "$base\stdio.ready") -and (Test-Path "$base\update.ready") -and (Test-Path "$base\tray.ready") -and (Test-Path "$base\user-program.ready")
        if (!$ready) { Start-Sleep -Milliseconds 50 }
    } until ($ready -or [DateTime]::UtcNow -gt $deadline)
    if (!$ready) { throw 'Process fixture startup failed.' }
    $child = Get-Process -Id ([int][IO.File]::ReadAllText("$base\child.pid"))
    $owned.Add($child)
    $userProgram = Get-Process -Id ([int][IO.File]::ReadAllText("$base\user-program.ready"))
    if ($userProgram.Id -ne $child.Id) { $owned.Add($userProgram) }
    $stop = "$repo\packaging\secure-tunnel\stop-running.ps1"
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $stop -AppDir $app -CheckOnly
    if ($LASTEXITCODE -ne 10) { throw 'CheckOnly missed the fixture Core.' }
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $stop -AppDir $app -PreserveApp
    if ($LASTEXITCODE -ne 0 -or !$owned[0].WaitForExit(3000)) { throw 'Fixture Core did not stop.' }
    $beforeHeartbeat = [IO.File]::ReadAllText("$base\user-program.heartbeat")
    $heartbeatDeadline = [DateTime]::UtcNow.AddSeconds(3)
    do {
        Start-Sleep -Milliseconds 50
        $afterHeartbeat = [IO.File]::ReadAllText("$base\user-program.heartbeat")
    } until ($afterHeartbeat -ne $beforeHeartbeat -or [DateTime]::UtcNow -gt $heartbeatDeadline)
    if ($afterHeartbeat -eq $beforeHeartbeat) { throw 'User program stopped producing output after disconnect.' }
    foreach ($process in @($owned[1],$owned[2],$child)) { $process.Refresh(); if ($process.HasExited) { throw ('Preserved fixture stopped: ' + $process.Id + '; child=' + $child.Id + '; updater=' + $owned[1].Id + '; tray=' + $owned[2].Id + '; exit=' + $process.ExitCode) } }
    Write-Output 'PASS: disconnect stopped Core and preserved its child, updater and tray.'
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $stop -AppDir $app
    if ($LASTEXITCODE -ne 0 -or !$owned[2].WaitForExit(3000)) { throw 'Fixture tray did not stop.' }
    foreach ($process in @($owned[1],$child)) { $process.Refresh(); if ($process.HasExited) { throw 'Installer shutdown stopped an unrelated process.' } }
    Write-Output 'PASS: installer shutdown preserved user child and update runner.'
} finally {
    foreach ($process in $owned) { if (!$process.HasExited) { $process.Kill(); $process.WaitForExit() }; $process.Dispose() }
    $env:CTA_DATA_DIR = $priorData
    $resolved = [IO.Path]::GetFullPath($base)
    if ($resolved.StartsWith([IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
