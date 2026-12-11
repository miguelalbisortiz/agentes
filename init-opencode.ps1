<#
.SYNOPSIS
    Wrapper Windows para el instalador canónico (init-opencode.js).
.DESCRIPTION
    Mantiene compatibilidad de parámetros del .ps1 histórico, pero delega toda
    la lógica en init-opencode.js para evitar drift entre instaladores.
    Fuente canónica: init-opencode.js
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory=$false)][string]$ProjectPath,
    [Parameter(Mandatory=$false)][string]$PackPath,
    [Parameter(Mandatory=$false)][switch]$Force,
    [Parameter(Mandatory=$false)][switch]$SkipInstall,
    [Parameter(Mandatory=$false)][switch]$SkipDocs,
    [Parameter(Mandatory=$false)][ValidateSet("","flutter","node","python","rust","go","java","csharp","cpp","php","swift","kotlin")][string]$Stack = "",
    [Parameter(Mandatory=$false)][ValidateSet("","core","web","backend","mobile","devops","data","network","oss","full")][string]$Profile = "full",
    [Parameter(Mandatory=$false)][switch]$AllAgents
)

$ErrorActionPreference = 'Stop'
if (-not $ProjectPath) { $ProjectPath = (Get-Location).Path }
if (-not $PackPath) {
    if ($PSScriptRoot) { $PackPath = $PSScriptRoot }
    else { $PackPath = Split-Path -Parent $MyInvocation.MyCommand.Path }
}

$installer = Join-Path $PackPath 'init-opencode.js'
if (-not (Test-Path $installer)) {
    Write-Host "[ERROR] No se encontro el pack en: $PackPath (falta init-opencode.js)" -ForegroundColor Red
    exit 1
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Host "[ERROR] Node.js no encontrado en PATH. init-opencode.js es el instalador canonico." -ForegroundColor Red
    exit 1
}

$argv = @($installer, '--project-path', $ProjectPath, '--pack-path', $PackPath)
if ($Force) { $argv += '--force' }
if ($SkipInstall) { $argv += '--skip-install' }
if ($SkipDocs) { $argv += '--skip-docs' }
if ($AllAgents) { $argv += '--all-agents' }
if ($Stack -and $Stack -ne '') { $argv += @('--stack', $Stack) }
if ($Profile -and $Profile -ne '') { $argv += @('--profile', $Profile) }

& node @argv
exit $LASTEXITCODE
