<#
.SYNOPSIS
  Builds a .mst transform that carries a client's Oxeegen region and API key, for
  deploying the VOxee .msi through a GPO (which passes no msiexec properties).

.DESCRIPTION
  Works with Windows PowerShell 5.1, through the WindowsInstaller.Installer COM
  object (no Windows SDK needed). The transform is built without product or
  version checks, so the same .mst applies to the following VOxee .msi releases.

  Keys are asked masked (paste with a right click: Ctrl+V can corrupt a masked
  prompt). -ApiKey / -EuKey / -UsKey exist for scripts.

  SECURITY: the key is stored in clear inside the .mst. Restrict the share that
  holds it to the client's computers.

.EXAMPLE
  .\new-voxee-mst.ps1 -Msi .\VOxee-1.3.0.msi -Region eu -Out .\client-a.mst
.EXAMPLE
  .\new-voxee-mst.ps1 -Msi .\VOxee-1.3.0.msi -Region both -Out .\client-b.mst
  (asks the EU key, then the US key)
#>
param(
  [Parameter(Mandatory = $true)][string]$Msi,
  [Parameter(Mandatory = $true)][ValidateSet("eu", "us", "both")][string]$Region,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$ApiKey = "",
  [string]$EuKey = "",
  [string]$UsKey = ""
)

$ErrorActionPreference = "Stop"

function Read-MaskedKey([string]$prompt) {
  $secure = Read-Host -Prompt $prompt -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

function Assert-Key([string]$key, [string]$label) {
  if ($key -eq "") { throw "No API key for $label." }
  if ($key -match '[\s"'']') { throw "The API key for $label must not contain spaces or quotes." }
}

function Mask([string]$value) {
  if ($value.Length -le 4) { return "****" }
  return "$($value.Substring(0, 4))… ($($value.Length) characters)"
}

# Keys: one generic key for a single region, one per region for "both".
$properties = [ordered]@{ OXEEGEN_REGION = $Region }
if ($Region -eq "both") {
  if ($EuKey -eq "") { $EuKey = Read-MaskedKey "Oxeegen EU API key" }
  if ($UsKey -eq "") { $UsKey = Read-MaskedKey "Oxeegen US API key" }
  Assert-Key $EuKey "region eu"
  Assert-Key $UsKey "region us"
  $properties.OXEEGEN_EU_API_KEY = $EuKey
  $properties.OXEEGEN_US_API_KEY = $UsKey
} else {
  if ($ApiKey -eq "") { $ApiKey = Read-MaskedKey "Oxeegen $($Region.ToUpper()) API key" }
  Assert-Key $ApiKey "region $Region"
  $properties.OXEEGEN_API_KEY = $ApiKey
}

$Msi = (Resolve-Path -LiteralPath $Msi).Path
$Out = [System.IO.Path]::GetFullPath($Out)
$work = Join-Path $env:TEMP ("voxee-mst-" + [guid]::NewGuid().ToString("N") + ".msi")
Copy-Item -LiteralPath $Msi -Destination $work

$installer = New-Object -ComObject WindowsInstaller.Installer
function Invoke-Com($target, [string]$member, [object[]]$arguments) {
  return $target.GetType().InvokeMember($member, [Reflection.BindingFlags]::InvokeMethod, $null, $target, $arguments)
}
function Invoke-Sql($database, [string]$sql) {
  $view = Invoke-Com $database "OpenView" @($sql)
  Invoke-Com $view "Execute" @() | Out-Null
  Invoke-Com $view "Close" @() | Out-Null
}

try {
  $original = Invoke-Com $installer "OpenDatabase" @($Msi, 0)   # read-only
  $database = Invoke-Com $installer "OpenDatabase" @($work, 1)  # transact
  foreach ($name in $properties.Keys) {
    Invoke-Sql $database "DELETE FROM ``Property`` WHERE ``Property`` = '$name'"
    Invoke-Sql $database "INSERT INTO ``Property`` (``Property``, ``Value``) VALUES ('$name', '$($properties[$name])')"
  }
  Invoke-Com $database "Commit" @() | Out-Null
  if (Test-Path -LiteralPath $Out) { Remove-Item -LiteralPath $Out -Force }
  Invoke-Com $database "GenerateTransform" @($original, $Out) | Out-Null
  # 0x3F: ignore every apply-time error condition; 0: no product/version validation,
  # so the transform also applies to later .msi builds.
  Invoke-Com $database "CreateTransformSummaryInfo" @($original, $Out, 0x3F, 0) | Out-Null
  $database = $null
  $original = $null
  [GC]::Collect()

  # Check: apply the transform to a fresh copy and read the properties back (masked).
  Copy-Item -LiteralPath $Msi -Destination $work -Force
  $check = Invoke-Com $installer "OpenDatabase" @($work, 1)
  Invoke-Com $check "ApplyTransform" @($Out, 0x3F) | Out-Null
  Write-Host "Transform written: $Out"
  foreach ($name in $properties.Keys) {
    $view = Invoke-Com $check "OpenView" @("SELECT ``Value`` FROM ``Property`` WHERE ``Property`` = '$name'")
    Invoke-Com $view "Execute" @() | Out-Null
    $record = Invoke-Com $view "Fetch" @()
    $value = if ($record) { $record.GetType().InvokeMember("StringData", [Reflection.BindingFlags]::GetProperty, $null, $record, @(1)) } else { "" }
    Invoke-Com $view "Close" @() | Out-Null
    $shown = if ($name -eq "OXEEGEN_REGION") { $value } else { Mask $value }
    Write-Host ("  {0} = {1}" -f $name, $shown)
  }
  $check = $null
} finally {
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
  Remove-Item -LiteralPath $work -Force -ErrorAction SilentlyContinue
}
Write-Host "Declare the .mst in the GPO package's Modifications tab (Advanced mode, at creation)."
