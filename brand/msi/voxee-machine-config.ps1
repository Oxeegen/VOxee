<#
  VOxee: writes the administrator-managed Oxeegen connection to the machine file
  %ProgramData%\VOxee\oxeegen.env, read by the app at every startup
  (brand/helpers/machineConfig.js).

  Run by the .msi as a deferred custom action under SYSTEM (brand/msi/msiProjectCreated.js),
  only when one of the OXEEGEN_* properties is given. It can also be run by hand,
  as an administrator, to (re)write the file on a VDI image:

    powershell -ExecutionPolicy Bypass -File voxee-machine-config.ps1 -Region eu -ApiKey sk-...

  Rules:
  - Region: eu, us or both (empty defaults to eu when a key is given).
  - A key replaces OXEEGEN_REGION and every OXEEGEN_*API_KEY line, so a key of
    another region never survives. A region alone replaces only its own line.
  - Lines added by hand are kept.
  - The folder is readable by Users and writable by SYSTEM and Administrators only
    (SIDs, so it does not depend on the Windows language).
  - Nothing is printed: msiexec logs what a custom action prints. A validation
    error exits 1 (msiexec 1603) and never quotes a key.
#>
param(
  [string]$Region = "",
  [string]$ApiKey = "",
  [string]$EuKey = "",
  [string]$UsKey = ""
)

$ErrorActionPreference = "Stop"

$Region = $Region.Trim().ToLowerInvariant()
$ApiKey = $ApiKey.Trim()
$EuKey = $EuKey.Trim()
$UsKey = $UsKey.Trim()
$hasKey = ($ApiKey -ne "") -or ($EuKey -ne "") -or ($UsKey -ne "")

if ($Region -eq "" -and $hasKey) { $Region = "eu" }
if ($Region -ne "" -and @("eu", "us", "both") -notcontains $Region) { exit 1 }
foreach ($key in @($ApiKey, $EuKey, $UsKey)) {
  if ($key -match '[\s"'']') { exit 1 }
}
if ($hasKey) {
  # Every region in scope must end up with a key.
  $needed = if ($Region -eq "both") { @("eu", "us") } else { @($Region) }
  foreach ($r in $needed) {
    $specific = if ($r -eq "eu") { $EuKey } else { $UsKey }
    if ($specific -eq "" -and $ApiKey -eq "") { exit 1 }
  }
}
if ($Region -eq "" -and -not $hasKey) { exit 0 }

$dir = Join-Path $env:ProgramData "VOxee"
$file = Join-Path $dir "oxeegen.env"

if (-not (Test-Path -LiteralPath $dir)) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
}
# SYSTEM and Administrators: full control; Users: read.
& icacls.exe $dir /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-32-545:(OI)(CI)RX" | Out-Null
if ($LASTEXITCODE -ne 0) { exit 1 }

$kept = New-Object System.Collections.Generic.List[string]
if (Test-Path -LiteralPath $file) {
  foreach ($line in [System.IO.File]::ReadAllLines($file)) {
    $name = ($line -replace '^\s*(export\s+)?', '') -replace '\s*=.*$', ''
    if ($name -eq "OXEEGEN_REGION") { continue }
    if ($hasKey -and $name -match '^OXEEGEN_([A-Z]+_)?API_KEY$') { continue }
    $kept.Add($line)
  }
}

$lines = New-Object System.Collections.Generic.List[string]
$lines.Add("OXEEGEN_REGION=$Region")
if ($ApiKey -ne "") { $lines.Add("OXEEGEN_API_KEY=$ApiKey") }
if ($EuKey -ne "") { $lines.Add("OXEEGEN_EU_API_KEY=$EuKey") }
if ($UsKey -ne "") { $lines.Add("OXEEGEN_US_API_KEY=$UsKey") }
foreach ($line in $kept) { if ($line.Trim() -ne "") { $lines.Add($line) } }

$tmp = "$file.tmp"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($tmp, (($lines -join "`r`n") + "`r`n"), $utf8NoBom)
Move-Item -LiteralPath $tmp -Destination $file -Force
# The file inherits the folder's rules.
& icacls.exe $file /reset | Out-Null
exit 0
