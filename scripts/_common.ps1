# Shared helpers for install.ps1 / uninstall.ps1. Dot-source this file.
# Keeps the window open on errors (and when launched from Explorer) so messages
# are not lost, and writes everything to a log file.

$script:LogFile = Join-Path ([IO.Path]::GetTempPath()) 'agent-admin-gate-setup.log'

function Start-SetupLog {
    try { Start-Transcript -LiteralPath $script:LogFile -Force | Out-Null } catch {}
}

function Test-OwnWindow {
    # True when this PowerShell was started by Explorer (double-click / "Run with PowerShell"),
    # i.e. the window disappears as soon as the script ends.
    try {
        $parentId = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId
        return (Get-Process -Id $parentId -ErrorAction Stop).ProcessName -eq 'explorer'
    } catch { return $false }
}

function Wait-ForKey([string]$Message = 'Press Enter to close') {
    if ($script:NoPause) { return }
    try { Stop-Transcript | Out-Null } catch {}
    Write-Host "`n$Message" -ForegroundColor Cyan
    [void](Read-Host)
}

function Stop-WithError($ErrorRecord) {
    Write-Host "`nERROR: $($ErrorRecord.Exception.Message)" -ForegroundColor Red
    Write-Host ($ErrorRecord | Out-String) -ForegroundColor DarkGray
    Write-Host "Full log: $script:LogFile" -ForegroundColor Yellow
    Wait-ForKey 'Failed. Press Enter to close'
    exit 1
}

function Complete-Setup {
    if (Test-OwnWindow) { Wait-ForKey 'Done. Press Enter to close' }
    else { try { Stop-Transcript | Out-Null } catch {} }
}
