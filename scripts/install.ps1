<#
.SYNOPSIS
  Builds agent-admin-gate and registers it as an MCP server.

.DESCRIPTION
  1. Checks Node 20+ and runs npm install + npm run build.
  2. Registers the server with every client CLI it finds (Claude Code, Codex).
     Use -PrintConfig to just print the JSON for other clients.
  3. With -SilenceUac, sets ConsentPromptBehaviorAdmin=0 so this tool's dialog is
     the only prompt. Needs an elevated shell. The previous value is saved and
     scripts\uninstall.ps1 restores it.

.EXAMPLE
  .\scripts\install.ps1
  .\scripts\install.ps1 -SilenceUac
  .\scripts\install.ps1 -PrintConfig
#>
[CmdletBinding()]
param(
    [switch]$SilenceUac,
    [switch]$PrintConfig,
    [switch]$SkipBuild,
    [string]$Name = 'agent-admin-gate',
    # Do not wait for Enter at the end or on errors.
    [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '_common.ps1')
Start-SetupLog
trap { Stop-WithError $_ }

$root = Split-Path -Parent $PSScriptRoot
$entry = Join-Path $root 'dist\index.js'
$policyKey = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$backupFile = Join-Path $root '.uac-backup.json'

function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    return ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# 1. Build
if (-not $SkipBuild) {
    $nodeVersion = & node --version 2>$null
    if (-not $nodeVersion) { throw 'Node.js 20 or newer is required (node not found).' }
    if ([int]($nodeVersion.TrimStart('v').Split('.')[0]) -lt 20) { throw "Node 20+ required, found $nodeVersion." }
    Push-Location $root
    try {
        npm install
        if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw 'npm run build failed.' }
    } finally { Pop-Location }
}
if (-not (Test-Path -LiteralPath $entry)) { throw "Build output missing: $entry. Run without -SkipBuild." }
Write-Host "Server entry: $entry" -ForegroundColor Green

# 2. Register with MCP clients
$escaped = $entry -replace '\\', '\\'
$json = @"
{
  "mcpServers": {
    "$Name": {
      "command": "node",
      "args": ["$escaped"]
    }
  }
}
"@

if ($PrintConfig) {
    Write-Host "`nAdd this to your client's MCP config:`n"
    Write-Host $json
} else {
    $registered = @()
    # claude/codex print to stderr when nothing is registered yet; don't treat that as fatal.
    $ErrorActionPreference = 'Continue'
    if (Get-Command claude -ErrorAction SilentlyContinue) {
        & claude mcp remove --scope user $Name 2>&1 | Out-Null
        & claude mcp add --scope user $Name -- node $entry
        if ($LASTEXITCODE -eq 0) { $registered += 'Claude Code' }
    }
    if (Get-Command codex -ErrorAction SilentlyContinue) {
        & codex mcp remove $Name 2>&1 | Out-Null
        & codex mcp add $Name -- node $entry
        if ($LASTEXITCODE -eq 0) { $registered += 'Codex' }
    }
    if (Get-Command gemini -ErrorAction SilentlyContinue) {
        & gemini mcp remove --scope user $Name 2>&1 | Out-Null
        & gemini mcp add --scope user $Name node $entry
        if ($LASTEXITCODE -eq 0) { $registered += 'Gemini CLI' }
    }
    $opencodeConfig = Join-Path $env:USERPROFILE '.config\opencode\opencode.jsonc'
    if (Test-Path -LiteralPath $opencodeConfig) {
        # Plain JSON config (no comments) can be edited safely; skip anything else.
        try {
            $cfg = Get-Content -LiteralPath $opencodeConfig -Raw | ConvertFrom-Json
            if (-not $cfg.PSObject.Properties['mcp']) { $cfg | Add-Member -NotePropertyName mcp -NotePropertyValue ([pscustomobject]@{}) }
            $cfg.mcp | Add-Member -NotePropertyName $Name -NotePropertyValue ([pscustomobject]@{ type = 'local'; command = @('node', $entry); enabled = $true }) -Force
            $cfg | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $opencodeConfig -Encoding utf8
            $registered += 'OpenCode'
        } catch {
            Write-Host "OpenCode config has comments or is not plain JSON; add the server by hand (see -PrintConfig). $($_.Exception.Message)" -ForegroundColor Yellow
        }
    }
    if ($registered.Count -gt 0) {
        Write-Host "Registered with: $($registered -join ', ')" -ForegroundColor Green
    } else {
        Write-Host 'No client CLI found (claude, codex). Use -PrintConfig and paste the JSON into your client.' -ForegroundColor Yellow
    }
}

$ErrorActionPreference = 'Stop'

# 3. Optionally silence real UAC
if ($SilenceUac) {
    if (-not (Test-Admin)) { throw '-SilenceUac needs an elevated PowerShell. Re-run as administrator.' }
    $current = (Get-ItemProperty -Path $policyKey -Name ConsentPromptBehaviorAdmin).ConsentPromptBehaviorAdmin
    if (-not (Test-Path -LiteralPath $backupFile)) {
        @{ ConsentPromptBehaviorAdmin = $current } | ConvertTo-Json | Set-Content -LiteralPath $backupFile -Encoding utf8
    }
    Set-ItemProperty -Path $policyKey -Name ConsentPromptBehaviorAdmin -Value 0 -Type DWord
    Write-Host "UAC prompts for administrators are now silent (was $current). Run scripts\uninstall.ps1 to restore." -ForegroundColor Yellow
    Write-Host 'Only agents that go through agent-admin-gate are gated. Any other process can now elevate without a prompt.' -ForegroundColor Yellow
}

Write-Host "`nNext: restart your agent client, then tell it to use the run_as_admin tool (see docs\AGENT_RULES.md)." -ForegroundColor Cyan
Write-Host 'Try the dialog without elevation: npm run preview'
Complete-Setup
