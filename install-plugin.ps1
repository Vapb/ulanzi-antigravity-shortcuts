param(
  [switch]$SkipHooks
)

$ErrorActionPreference = "Stop"

$PluginName = "com.ulanzi.antigravity.ulanziPlugin"
$LegacyName = "com.antigravity.shortcuts.ulanziPlugin"
$SourceDir = Join-Path $PSScriptRoot $PluginName
$TargetRoot = Join-Path $env:APPDATA "Ulanzi\UlanziDeck\Plugins"
$TargetDir = Join-Path $TargetRoot $PluginName
$LegacyDir = Join-Path $TargetRoot $LegacyName

if (-not (Test-Path $SourceDir)) {
  Write-Error "Diretorio do plugin nao encontrado: $SourceDir"
  exit 1
}

if (-not (Test-Path $TargetRoot)) {
  New-Item -ItemType Directory -Path $TargetRoot -Force | Out-Null
}

if (Test-Path $LegacyDir) {
  Remove-Item -Path $LegacyDir -Recurse -Force
  Write-Host "Removida versao anterior ($LegacyName)" -ForegroundColor Yellow
}

if (-not (Test-Path $TargetDir)) {
  New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

# Copy files in-place without deleting assets/runtime directory inode of a running Ulanzi plugin
Get-ChildItem -Path $SourceDir -Force | ForEach-Object {
  Copy-Item -Path $_.FullName -Destination $TargetDir -Recurse -Force
}
$RuntimeTarget = Join-Path $TargetDir "assets\runtime"
if (Test-Path $RuntimeTarget) {
  Get-ChildItem -Path $RuntimeTarget -Filter "*.png" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
}
Write-Host "Plugin instalado com sucesso em: $TargetDir" -ForegroundColor Green

if (-not $SkipHooks) {
  $ConfigureScript = Join-Path $PSScriptRoot "configure-hooks.js"
  if (Get-Command node -ErrorAction SilentlyContinue) {
    node $ConfigureScript --plugin-dir $TargetDir
    Write-Host "Hooks de Status Ao Vivo & Alerta de Permissao configurados em ~/.gemini/config/hooks.json!" -ForegroundColor Green
  } else {
    Write-Host "Aviso: 'node' nao encontrado no PATH para configurar ~/.gemini/config/hooks.json automaticamente." -ForegroundColor Yellow
  }
}

Write-Host "Reinicie o Ulanzi Studio para carregar todas as 12 acoes e a ponte de Status Ao Vivo." -ForegroundColor Cyan
