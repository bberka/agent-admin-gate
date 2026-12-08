<#
.SYNOPSIS
  Removes the MCP registration (all agents add-mcp finds) and restores the UAC setting
  saved by install.ps1 -SilenceUac.
#>
[CmdletBinding()]
param([string]$Name = 'agent-admin-gate', [switch]$NoPause)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')
Start-SetupLog
trap { Stop-WithError $_ }

$root = Split-Path -Parent $PSScriptRoot
$policyKey = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$backupFile = Join-Path $root '.uac-backup.json'

& npx -y add-mcp@latest remove $Name --global --yes
if ($LASTEXITCODE -ne 0) { Write-Host "add-mcp remove exited with $LASTEXITCODE (nothing to remove?)." -ForegroundColor Yellow }

if (Test-Path -LiteralPath $backupFile) {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    if (-not ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw 'Restoring the UAC setting needs an elevated PowerShell. Re-run as administrator.'
    }
    $saved = (Get-Content -LiteralPath $backupFile -Raw | ConvertFrom-Json).ConsentPromptBehaviorAdmin
    Set-ItemProperty -Path $policyKey -Name ConsentPromptBehaviorAdmin -Value $saved -Type DWord
    Remove-Item -LiteralPath $backupFile
    Write-Host "Restored ConsentPromptBehaviorAdmin to $saved."
} else {
    Write-Host 'No saved UAC setting, leaving it unchanged.'
}
Complete-Setup
