param([Parameter(Mandatory = $true)][string]$AppDir, [switch]$CheckOnly, [switch]$PreserveApp)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($AppDir).TrimEnd('\')
$data = if ($env:CTA_DATA_DIR) { $env:CTA_DATA_DIR } else { Join-Path $env:USERPROFILE '.connect-to-aside' }
$data = [IO.Path]::GetFullPath($data).TrimEnd('\')
$cli = [regex]::Escape((Join-Path $root 'app\dist\cli.js').Replace('\','/'))
$script = [regex]::Escape((Join-Path $root 'secure-tunnel\run-secure-tunnel.ps1').Replace('\','/'))
$profile = [regex]::Escape((Join-Path $data 'tunnel-profile.yaml').Replace('\','/'))
$all = @(Get-CimInstance Win32_Process)
$core = @($all | Where-Object {
    $_.ExecutablePath -eq (Join-Path $root 'runtime\node.exe') -and
    $_.CommandLine -and $_.CommandLine.Replace('\','/') -match ('(?:"' + $cli + '"|' + $cli + ')\s+(?:stdio|serve)(?:\s|$)')
})
$coreIds = @($core | ForEach-Object ProcessId)
$found = @($all | Where-Object {
    $command = if ($_.CommandLine) { $_.CommandLine.Replace('\','/') } else { '' }
    (!$PreserveApp -and $_.ExecutablePath -eq (Join-Path $root 'ConnectToAside.exe')) -or
    ($_.ExecutablePath -eq (Join-Path $data 'bin\tunnel-client.exe') -and $command -match ('--profile-file\s+"?' + $profile + '"?(?:\s|$)')) -or
    ($_.ProcessId -in $coreIds) -or
    ($_.Name -eq 'aside.exe' -and $_.ParentProcessId -in $coreIds -and $command -match '\bmcp\b') -or
    ($_.Name -eq 'powershell.exe' -and $command -match ('-File\s+"?' + $script + '"?(?:\s|$)'))
})
if ($CheckOnly) { if ($found.Count) { exit 10 }; exit 0 }
foreach ($name in 'ConnectToAside.exe','tunnel-client.exe','node.exe','aside.exe','powershell.exe') {
    foreach ($candidate in @($found | Where-Object Name -eq $name)) {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId=$($candidate.ProcessId)"
        if (!$current -or $current.CreationDate -ne $candidate.CreationDate -or $current.ExecutablePath -ne $candidate.ExecutablePath) { continue }
        try {
            $process = Get-Process -Id $candidate.ProcessId -ErrorAction Stop
            $process.Kill()
            if (!$process.WaitForExit(5000)) { throw 'Owned process did not stop.' }
        } catch [Microsoft.PowerShell.Commands.ProcessCommandException] { continue }
        catch [InvalidOperationException] { continue }
    }
}
Write-Output 'Connect to Aside bridge processes stopped.'
