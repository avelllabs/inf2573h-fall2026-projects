param(
  [Parameter(Mandatory = $true)][string]$ConfigPath,
  [ValidateRange(1024, 65535)][int]$Port = 8792,
  [string]$NodePath,
  [switch]$Send,
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$mutex = $null
$ownsMutex = $false
$exitCode = 0

function Test-Fields($value, [string[]]$names) {
  if ($null -eq $value -or $value -isnot [System.Management.Automation.PSCustomObject]) { return $false }
  $actual = @($value.PSObject.Properties.Name | Sort-Object)
  $expected = @($names | Sort-Object)
  return $actual.Count -eq $expected.Count -and ($actual -join ',') -ceq ($expected -join ',')
}
function Test-ControlState($state) {
  if (-not (Test-Fields $state @('status', 'busy', 'expired', 'expiresAt', 'cooldownSeconds', 'sendCount', 'notice', 'canSend', 'canCheck'))) { return $false }
  if ($state.status -isnot [string] -or @('ready', 'sending', 'accepted', 'pending', 'provider_delivered', 'failed', 'unknown') -cnotcontains $state.status) { return $false }
  foreach ($flag in @('busy', 'expired', 'canSend', 'canCheck')) { if ($state.$flag -isnot [bool]) { return $false } }
  foreach ($number in @('cooldownSeconds', 'sendCount')) {
    if (($state.$number -isnot [int] -and $state.$number -isnot [long]) -or $state.$number -lt 0 -or $state.$number -gt [int]::MaxValue) { return $false }
  }
  $expiry = [DateTimeOffset]::MinValue
  if ($state.expiresAt -isnot [string] -or -not [DateTimeOffset]::TryParse($state.expiresAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$expiry)) { return $false }
  return $state.notice -is [string] -and $state.notice.Length -le 80
}

try {
  $resolvedConfig = (Resolve-Path -LiteralPath $ConfigPath).Path
  # Ignore an overlapping activation instead of queueing a later notification.
  # Once idle, the next deliberate launch reads the persisted cooldown/outcome.
  $mutex = New-Object System.Threading.Mutex($false, "Local\Forme.DemoPush.Port$Port")
  try { $ownsMutex = $mutex.WaitOne(0) }
  catch [System.Threading.AbandonedMutexException] { $ownsMutex = $true }
  if (-not $ownsMutex) {
    Write-Output 'A Forme shortcut action is already running. This extra activation was ignored.'
    return
  }
  $hasher = [System.Security.Cryptography.SHA256]::Create()
  $configStream = [System.IO.File]::OpenRead($resolvedConfig)
  try {
    if ($configStream.Length -lt 1 -or $configStream.Length -gt 16384) { throw 'Invalid encrypted configuration size.' }
    $fingerprint = [BitConverter]::ToString($hasher.ComputeHash($configStream)).Replace('-', '').ToLowerInvariant()
  }
  finally { $configStream.Dispose(); $hasher.Dispose() }
  $url = "http://127.0.0.1:$Port"
  function Get-FormeHealth {
    try { Invoke-RestMethod -Uri "$url/health" -TimeoutSec 2 -MaximumRedirection 0 -UseBasicParsing } catch { $null }
  }
  function Test-FormeHealth($health) {
    return (Test-Fields $health @('app', 'version', 'instance', 'fingerprint')) -and $health.app -ceq 'forme-demo-push' `
      -and $health.version -is [int] -and $health.version -eq 1 `
      -and $health.instance -is [string] -and $health.instance -cmatch '^[a-f0-9]{32}$' `
      -and $health.fingerprint -is [string] -and $health.fingerprint -ceq $fingerprint
  }
  $health = Get-FormeHealth
  if (-not (Test-FormeHealth $health)) {
    $socket = New-Object System.Net.Sockets.TcpClient
    try {
      $pendingConnection = $socket.ConnectAsync('127.0.0.1', $Port)
      try { [void]$pendingConnection.Wait(400) } catch { }
      $portOccupied = $socket.Connected
    } finally { $socket.Dispose() }
    if ($portOccupied) { throw 'The selected port belongs to another process or control.' }

    if (-not $NodePath) { $NodePath = (Get-Command node.exe -ErrorAction Stop).Source }
    $resolvedNode = (Resolve-Path -LiteralPath $NodePath).Path
    $nodeVersion = & $resolvedNode --version
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 22) { throw 'Node 22 or later is required.' }
    $serverPath = Join-Path $PSScriptRoot 'server.mjs'
    # Windows paths cannot contain quote characters. Quoting each resolved file
    # keeps spaces intact without inserting any secret into process arguments.
    $arguments = '"' + $serverPath + '" --config "' + $resolvedConfig + '" --port ' + $Port
    $launched = Start-Process -FilePath $resolvedNode -ArgumentList $arguments -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    do {
      Start-Sleep -Milliseconds 250
      $health = Get-FormeHealth
      if (Test-FormeHealth $health) { break }
      if ($launched.HasExited) { throw 'The local control could not start.' }
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not (Test-FormeHealth $health)) { throw 'The local control did not become ready.' }
  }
  $message = 'Forme demo control is ready.'
  if ($Send) {
    $instance = $health.instance
    $envelope = Invoke-RestMethod -Uri "$url/api/state" -TimeoutSec 5 -MaximumRedirection 0 -UseBasicParsing
    if (-not (Test-Fields $envelope @('csrf', 'state')) -or $envelope.csrf -isnot [string] `
      -or $envelope.csrf -cnotmatch '^[A-Za-z0-9_-]{43}$' -or -not (Test-ControlState $envelope.state)) { throw 'The local state could not be verified.' }
    $confirmed = Get-FormeHealth
    if (-not (Test-FormeHealth $confirmed) -or $confirmed.instance -cne $instance) { throw 'The local control changed.' }
    $state = $envelope.state
    if ($state.canSend -and -not $state.busy -and -not $state.expired -and $state.cooldownSeconds -eq 0 `
      -and [DateTimeOffset]::Parse($state.expiresAt, [Globalization.CultureInfo]::InvariantCulture) -gt [DateTimeOffset]::UtcNow `
      -and @('ready', 'accepted', 'provider_delivered', 'failed') -ccontains $state.status) {
      try {
        # This is the only dispatch. Never retry a POST after timeout or a lost
        # response: the server journal owns its request ID and uncertain state.
        $result = Invoke-RestMethod -Uri "$url/api/action" -Method Post -TimeoutSec 35 -MaximumRedirection 0 -UseBasicParsing `
          -Headers @{ Origin = $url; 'X-Forme-CSRF' = $envelope.csrf } -ContentType 'application/json' -Body '{"action":"send"}'
        if (-not (Test-Fields $result @('state')) -or -not (Test-ControlState $result.state) `
          -or $result.state.status -ceq 'ready' -or $result.state.sendCount -ne ($state.sendCount + 1)) { throw 'The request outcome could not be verified.' }
        $message = 'Forme requested one encouragement. Check the status page and your phone for its outcome.'
      } catch {
        $exitCode = 1
        $message = 'The request outcome is not confirmed. Open the status page before trying again; no automatic retry was made.'
      }
    } else {
      $message = 'No new message was sent. The status page shows the existing request, cooldown, or expired control.'
    }
  }
  if (-not $NoBrowser) { Start-Process $url }
  Write-Output $message
} catch {
  # Exception text can contain paths or provider details. Keep launcher output
  # generic; never print decrypted configuration or child-process stderr.
  Write-Error 'Forme could not open its demo control. Check the encrypted configuration, Node 22, and the selected local port.' -ErrorAction Continue
  $exitCode = 1
} finally {
  if ($ownsMutex) { $mutex.ReleaseMutex() }
  if ($null -ne $mutex) { $mutex.Dispose() }
}
exit $exitCode
