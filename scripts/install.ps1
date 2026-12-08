<#
.SYNOPSIS
  Builds agent-admin-gate and registers it as an MCP server in your coding agents.

.DESCRIPTION
  1. Checks Node 20+ and runs npm install + npm run build.
  2. Registers the server with the `add-mcp` tool (npx add-mcp), which knows the config
     format of Claude Code, Codex, Gemini CLI, OpenCode, Pi, Cursor, VS Code, Zed and
     many more. By default it detects installed agents and asks which ones.
       -All            register with every supported agent, no questions
       -Agents a,b     register only with these (names from `npx add-mcp list-agents`)
       -PrintConfig    do not register, just print the JSON for other clients
  3. With -SilenceUac, sets ConsentPromptBehaviorAdmin=0 so this tool's dialog is
     the only prompt. Needs an elevated shell. The previous value is saved and
     scripts\uninstall.ps1 restores it.

.EXAMPLE
  .\scripts\install.ps1                          # pick agents interactively
  .\scripts\install.ps1 -All                     # every agent, no prompts
  .\scripts\install.ps1 -Agents claude-code,codex,pi
  .\scripts\install.ps1 -SilenceUac
#>
[CmdletBinding()]
param(
    [switch]$All,
    [string[]]$Agents,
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
$forward = $entry -replace '\\', '/'
if ($PrintConfig) {
    $escaped = $entry -replace '\\', '\\'
    Write-Host "`nAdd this to your client's MCP config:`n"
    Write-Host @"
{
  "mcpServers": {
    "$Name": {
      "command": "node",
      "args": ["$escaped"]
    }
  }
}
"@
} else {
    $addArgs = @('-y', 'add-mcp@latest', "node $forward", '--name', $Name, '--global')
    if ($All) { $addArgs += @('--all', '--yes') }
    # `powershell -File x.ps1 -Agents a,b` passes "a,b" as one string, so split it here.
    $Agents = @($Agents | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
    if ($Agents) { $addArgs += '--yes' }
    foreach ($a in $Agents) { $addArgs += @('--agent', $a) }
    if (-not $All -and -not $Agents) { Write-Host 'Choose the agents to register with (Space selects, Enter confirms):' -ForegroundColor Cyan }

    & npx @addArgs
    if ($LASTEXITCODE -ne 0) { throw "add-mcp failed (exit $LASTEXITCODE). Try -PrintConfig and add the server by hand." }
    Write-Host 'Not covered by add-mcp: T3 Code. Add it in T3 Code settings (MCP servers) or ask an agent there to do it.' -ForegroundColor Yellow
}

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

Write-Host "`nNext: restart your agent clients, then tell them to use the run_as_admin tool (see docs\AGENT_RULES.md)." -ForegroundColor Cyan
Write-Host 'Try the dialog without elevation: npm run preview'
Complete-Setup
