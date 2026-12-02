#Requires -Version 5.1
<#
Gera um dump SQL completo do banco Neon a partir da DATABASE_URL em .env.local.
Uso: powershell -File scripts\backup-db.ps1
#>

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root ".env.local"

if (-not (Test-Path $envFile)) {
    Write-Error "Arquivo nao encontrado: $envFile"
    exit 1
}

$line = Get-Content $envFile | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
if (-not $line) {
    Write-Error "DATABASE_URL nao encontrada em $envFile"
    exit 1
}

$rawUrl = $line -replace '^DATABASE_URL=', ''

$pattern = '^postgres(?:ql)?://(?<user>[^:]+):(?<pass>[^@]+)@(?<host>[^/]+)/(?<db>[^?]+)(?:\?(?<query>.*))?$'
$match = [regex]::Match($rawUrl, $pattern)
if (-not $match.Success) {
    Write-Error "Nao foi possivel interpretar DATABASE_URL. Formato esperado: postgresql://user:pass@host/db?params"
    exit 1
}

$user = $match.Groups['user'].Value
$pass = [System.Uri]::UnescapeDataString($match.Groups['pass'].Value)
$host_ = $match.Groups['host'].Value
$db = $match.Groups['db'].Value

# Usa o endpoint direto (sem pooler) para o dump, conforme recomendado pela Neon
$directHost = $host_ -replace '-pooler\.', '.'

# Pasta com os binarios portateis do PostgreSQL, usada como fallback quando pg_dump nao esta no PATH
$fallbackBinDir = "C:\Users\hemoliveira\Documents\install\postgresql-18.7-1-windows-x64-binaries\bin"

$pgDumpCmd = Get-Command pg_dump -ErrorAction SilentlyContinue
if ($pgDumpCmd) {
    $pgDumpExe = $pgDumpCmd.Source
}
elseif (Test-Path (Join-Path $fallbackBinDir "pg_dump.exe")) {
    $pgDumpExe = Join-Path $fallbackBinDir "pg_dump.exe"
}
else {
    Write-Error @"
pg_dump nao encontrado no PATH nem em $fallbackBinDir.
Instale com: winget install -e --id PostgreSQL.PostgreSQL
(ou baixe os binarios em https://www.enterprisedb.com/download-postgresql-binaries)
"@
    exit 1
}

$backupsDir = Join-Path $root "backups"
if (-not (Test-Path $backupsDir)) {
    New-Item -ItemType Directory -Path $backupsDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = Join-Path $backupsDir "estoque_backup_$timestamp.sql"

$connString = "postgresql://$user@$directHost/$db`?sslmode=require"

Write-Output "Conectando a $directHost..."
Write-Output "Usando pg_dump em: $pgDumpExe"
Write-Output "Gerando dump em $outFile"

$env:PGPASSWORD = $pass
try {
    & $pgDumpExe $connString --no-owner --no-privileges -F p -f $outFile
    if ($LASTEXITCODE -ne 0) {
        throw "pg_dump saiu com codigo $LASTEXITCODE"
    }
    Write-Output "Backup concluido: $outFile"
}
finally {
    Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
}
