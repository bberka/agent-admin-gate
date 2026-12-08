<#
.SYNOPSIS
  Removes the MCP registration and restores the UAC setting saved by install.ps1 -SilenceUac.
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

$ErrorActionPreference = 'Continue'
if (Get-Command claude -ErrorAction SilentlyContinue) { & claude mcp remove --scope user $Name 2>&1 | Out-Null; Write-Host 'Removed from Claude Code.' }
if (Get-Command codex -ErrorAction SilentlyContinue) { & codex mcp remove $Name 2>&1 | Out-Null; Write-Host 'Removed from Codex.' }
if (Get-Command gemini -ErrorAction SilentlyContinue) { & gemini mcp remove --scope user $Name 2>&1 | Out-Null; Write-Host 'Removed from Gemini CLI.' }
$opencodeConfig = Join-Path $env:USERPROFILE '.config\opencode\opencode.jsonc'
if (Test-Path -LiteralPath $opencodeConfig) {
    try {
        $cfg = Get-Content -LiteralPath $opencodeConfig -Raw | ConvertFrom-Json
        if ($cfg.PSObject.Properties['mcp'] -and $cfg.mcp.PSObject.Properties[$Name]) {
            $cfg.mcp.PSObject.Properties.Remove($Name)
            $cfg | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $opencodeConfig -Encoding utf8
            Write-Host 'Removed from OpenCode.'
        }
    } catch { Write-Host "Could not edit OpenCode config: $($_.Exception.Message)" -ForegroundColor Yellow }
}

$ErrorActionPreference = 'Stop'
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
