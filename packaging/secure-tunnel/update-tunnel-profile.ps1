function Update-TunnelProfileCommand {
  param([string]$ProfilePath, [string]$InstallDirectory)
  $node = Join-Path $InstallDirectory 'runtime\node.exe'
  $cli = Join-Path $InstallDirectory 'app\dist\cli.js'
  if (-not (Test-Path -LiteralPath $node -PathType Leaf) -or -not (Test-Path -LiteralPath $cli -PathType Leaf)) {
    throw 'Current installation is missing runtime/node.exe or app/dist/cli.js.'
  }
  $text = [IO.File]::ReadAllText($ProfilePath)
  $lines = [regex]::Split($text, '(?<=\n)')
  $inMcp = $false
  $inCommands = $false
  $inMain = $false
  $mainCount = 0
  $commandIndexes = @()
  for ($i = 0; $i -lt $lines.Length; $i++) {
    $line = $lines[$i].TrimEnd("`r", "`n")
    if ($line -match '^\s*(#.*)?$') { continue }
    if ($line -match '^\S') {
      $inMcp = $line -match '^mcp:\s*(#.*)?$'
      $inCommands = $false
      $inMain = $false
      continue
    }
    if (-not $inMcp) { continue }
    if ($line -match '^  \S') {
      $inCommands = $line -match '^  commands:\s*(#.*)?$'
      $inMain = $false
      continue
    }
    if (-not $inCommands) { continue }
    if ($line -match '^    -\s') {
      $inMain = $line -match '^    -\s+channel:\s*(main|"main"|''main'')\s*(#.*)?$'
      if ($inMain) { $mainCount++ }
      continue
    }
    if ($inMain -and $line -match '^      command:\s*(.*)$') {
      if ([string]::IsNullOrWhiteSpace($Matches[1]) -or $Matches[1] -match '^[>|]') {
        throw 'The main command must be a single-line YAML value; profile was not changed.'
      }
      $commandIndexes += $i
    }
    if ($inMain -and $commandIndexes.Count -gt 0 -and $line -match '^        \S') {
      throw 'The main command has unsupported nested YAML; profile was not changed.'
    }
  }
  if ($mainCount -ne 1 -or $commandIndexes.Count -ne 1) {
    throw 'Expected one generated mcp.commands main channel and command; profile was not changed.'
  }
  $command = ('"' + $node.Replace('\', '/') + '" "' + $cli.Replace('\', '/') + '" stdio') | ConvertTo-Json -Compress
  $index = $commandIndexes[0]
  $ending = [regex]::Match($lines[$index], '\r?\n$').Value
  $lines[$index] = '      command: ' + $command + $ending
  $updated = $lines -join ''
  if ($updated -ceq $text) { return }
  $temporary = $ProfilePath + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
  try {
    [IO.File]::WriteAllText($temporary, $updated, [Text.UTF8Encoding]::new($false))
    [IO.File]::Replace($temporary, $ProfilePath, [NullString]::Value)
  } finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
  }
}
