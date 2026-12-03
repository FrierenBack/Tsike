# electron-builder unpacks its "winCodeSign" helper with symbolic links, which Windows only allows
# for admins / Developer Mode ("A required privilege is not held by the client").
# The links are only for macOS files we never use, so unpack the archive without them and put it
# where electron-builder looks, then it skips its own (failing) unpacking.
$dest = Join-Path $env:LOCALAPPDATA 'electron-builder\Cache\winCodeSign\winCodeSign-2.6.0'
if (Test-Path (Join-Path $dest 'rcedit-x64.exe')) { Write-Host 'winCodeSign cache already fine.'; exit 0 }
try {
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  $tmp = Join-Path $env:TEMP 'winCodeSign-2.6.0.7z'
  $url = 'https://github.com/electron-userland/electron-builder-binaries/releases/download/winCodeSign-2.6.0/winCodeSign-2.6.0.7z'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest -UseBasicParsing $url -OutFile $tmp
  $z = Join-Path $PSScriptRoot 'node_modules\7zip-bin\win\x64\7za.exe'
  & $z x -y -bd $tmp "-o$dest" | Out-Null   # exit code may be non-zero because of the links: that is fine
  if (Test-Path (Join-Path $dest 'rcedit-x64.exe')) { Write-Host 'winCodeSign cache prepared.' } else { Write-Host 'Could not prepare the cache; trying the normal way.' }
} catch { Write-Host ('Cache step skipped: ' + $_.Exception.Message) }
exit 0
