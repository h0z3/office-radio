# office-radio — one-time setup on the Windows computer with the speakers.
# 1) Downloads yt-dlp into .\bin if it is missing (and checks for ffmpeg)
# 2) Opens the radio's port in Windows Firewall for the local network only (asks for admin)
# 3) Puts an "office-radio" shortcut on the desktop, optionally also in Startup
$ErrorActionPreference = 'Stop'
$app = Split-Path -Parent $MyInvocation.MyCommand.Path
$bat = Join-Path $app 'start-windows.bat'
$port = 3240
$cfgFile = Join-Path $app 'config.json'
if (Test-Path $cfgFile) { try { $c = Get-Content $cfgFile -Raw | ConvertFrom-Json; if ($c.port) { $port = [int]$c.port } } catch {} }
$ruleName = "office-radio ($port)"

function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
Say ''
Say '  OFFICE-RADIO · SETUP' 'Red'
Say "  Folder: $app"
Say ''

# --- 1) Tools
$node = if (Test-Path (Join-Path $app 'bin\node.exe')) { Join-Path $app 'bin\node.exe' } else { (Get-Command node -ErrorAction SilentlyContinue).Source }
if (-not $node) { Say '  Node.js 20+ is required: https://nodejs.org (or put node.exe into .\bin)' 'Yellow'; Read-Host '  Press Enter to exit'; exit 1 }
& $node (Join-Path $app 'scripts\setup.js')
if ($LASTEXITCODE -ne 0) { Say '  Setup of tools failed (see above).' 'Yellow'; Read-Host '  Press Enter to exit'; exit 1 }
Say '  [1/3] Tools ready.' 'Green'

# --- 2) Firewall (local subnet only)
if (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue) {
  Say '  [2/3] Firewall rule already exists.' 'Green'
} else {
  Say '  [2/3] Adding a firewall rule. Windows will ask for permission...'
  $cmd = "New-NetFirewallRule -DisplayName '$ruleName' -Description 'office-radio web page' " +
         "-Direction Inbound -Protocol TCP -LocalPort $port -RemoteAddress LocalSubnet -Action Allow -Profile Any | Out-Null"
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd))
  try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList "-NoProfile -EncodedCommand $enc" }
  catch { Say '  Permission was not given; other computers may not reach the radio.' 'Yellow' }
  if (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue) { Say '        Rule added.' 'Green' }
  else { Say "        Could not add the rule. Run setup again, or ask IT to allow inbound TCP $port." 'Yellow' }
}

# --- 3) Shortcuts
$ws = New-Object -ComObject WScript.Shell
function New-Link($path) {
  $l = $ws.CreateShortcut($path)
  $l.TargetPath = $bat
  $l.WorkingDirectory = $app
  $l.WindowStyle = 7   # minimized
  $l.Description = 'office-radio'
  $l.Save()
}
New-Link (Join-Path ([Environment]::GetFolderPath('Desktop')) 'office-radio.lnk')
Say '  [3/3] Desktop shortcut "office-radio" created.' 'Green'

$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'office-radio.lnk'
Say ''
$a = Read-Host '  Start the radio automatically when this computer starts? (y/n)'
if ($a -match '^[yYeE]') { New-Link $startup; Say '  It will start with Windows.' 'Green' }
elseif (Test-Path $startup) { Remove-Item $startup; Say '  Autostart removed.' }

$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.PrefixOrigin -ne 'WellKnown' } | Select-Object -ExpandProperty IPAddress
Say ''
Say '  Done. Double-click "office-radio" on the desktop, then press "Start broadcast" in the page that opens.' 'Green'
foreach ($ip in $ips) { Say "  Link for the office:  http://${ip}:$port/" 'Cyan' }
Say ''
$b = Read-Host '  Start the radio now? (y/n)'
if ($b -match '^[yYeE]') { Start-Process -FilePath $bat -WorkingDirectory $app }
