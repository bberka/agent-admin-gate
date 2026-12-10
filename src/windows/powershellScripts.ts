import {
  DEFAULT_AUTO_CANCEL_SECONDS,
  DEFAULT_BACKDROP,
  type WindowsDialogOptions,
} from "../config.js";

// PowerShell wrapper that shows a UAC-styled WPF approval dialog and then runs
// the payload elevated. Written with String.raw: do not use backticks or "${"
// inside the script text.
const WRAPPER_SCRIPT = String.raw`param(
    [Parameter(Mandatory = $true)]
    [string]$PayloadFile,

    [Parameter(Mandatory = $true)]
    [string]$OutputFile,

    [Parameter(Mandatory = $true)]
    [string]$MetaFile,

    [ValidateSet('auto', 'light', 'dark')]
    [string]$Theme = 'auto',

    # Show the dialog and run the payload without elevation (for testing).
    [switch]$DryRun,

    # Cover all monitors with a dimmed backdrop and keep the dialog always on top.
    [switch]$Backdrop,

    # Auto-cancel the approval dialog after this many seconds (0 disables).
    [int]$AutoCancelSeconds = 30,

    [int]$EnableDelayMs = 1500
)

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing, System.Windows.Forms
Add-Type -Namespace Native -Name Win32 -MemberDefinition '
[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
[DllImport("user32.dll", SetLastError = true)] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
[DllImport("user32.dll")] public static extern IntPtr GetSystemMenu(IntPtr hWnd, bool bRevert);
[DllImport("user32.dll")] public static extern bool DeleteMenu(IntPtr hMenu, uint uPosition, uint uFlags);
'

function Set-AlwaysOnTop($win) {
    if (-not $win) { return }
    try {
        $win.Topmost = $true
        $h = (New-Object System.Windows.Interop.WindowInteropHelper($win)).Handle
        if ($h -ne [IntPtr]::Zero) {
            [void][Native.Win32]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0053)
        }
    } catch {}
}

function Lock-WindowPosition($win) {
    if (-not $win) { return }
    try {
        $h = (New-Object System.Windows.Interop.WindowInteropHelper($win)).Handle
        if ($h -ne [IntPtr]::Zero) {
            $menu = [Native.Win32]::GetSystemMenu($h, $false)
            if ($menu -ne [IntPtr]::Zero) {
                # Remove SC_MOVE (0xF010) and SC_SIZE (0xF000) so the dialog cannot be dragged or moved.
                [void][Native.Win32]::DeleteMenu($menu, 0xF010, 0x0000)
                [void][Native.Win32]::DeleteMenu($menu, 0xF000, 0x0000)
            }
        }
    } catch {}
}

function Center-OnPrimaryDisplay($win) {
    if (-not $win) { return }
    $w = if ($win.ActualWidth -gt 0) { $win.ActualWidth } else { $win.Width }
    $h = if ($win.ActualHeight -gt 0) { $win.ActualHeight } else { 420 }
    $script:lockedLeft = [Math]::Round(([System.Windows.SystemParameters]::PrimaryScreenWidth - $w) / 2)
    $script:lockedTop = [Math]::Round(([System.Windows.SystemParameters]::PrimaryScreenHeight - $h) / 2)
    $win.Left = $script:lockedLeft
    $win.Top = $script:lockedTop
}

function Sync-BackdropZOrder($backdrops, $win) {
    Set-AlwaysOnTop $win
    if (-not $backdrops -or $backdrops.Count -eq 0) { return }
    $winHandle = [IntPtr](-1)
    if ($win) {
        try {
            $h = (New-Object System.Windows.Interop.WindowInteropHelper($win)).Handle
            if ($h -ne [IntPtr]::Zero) { $winHandle = $h }
        } catch {}
    }
    foreach ($entry in $backdrops) {
        try {
            $b = $entry.Bounds
            # Place each backdrop in the topmost band immediately behind the dialog without activating it.
            [void][Native.Win32]::SetWindowPos($entry.Form.Handle, $winHandle, $b.X, $b.Y, $b.Width, $b.Height, 0x0050)
        } catch {}
    }
}

$rawCommand = Get-Content -LiteralPath $PayloadFile -Raw
$meta = Get-Content -LiteralPath $MetaFile -Raw | ConvertFrom-Json

function Get-Field($value) {
    if ([string]::IsNullOrWhiteSpace($value)) { return 'Not provided' }
    return [string]$value
}

if ($Theme -eq 'auto') {
    $light = 1
    try { $light = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction Stop).AppsUseLightTheme } catch {}
    $Theme = if ($light -eq 0) { 'dark' } else { 'light' }
}

if ($Theme -eq 'dark') {
    $c = @{ Bg = '#2B2B2B'; Fg = '#FFFFFF'; Sub = '#B4B4B4'; Footer = '#202020'; Box = '#1C1C1C'; Border = '#434343'
            Head = '#7A5C00'; HeadFg = '#FFFFFF'; Accent = '#4CC2FF'; AccentFg = '#000000'
            Btn = '#3C3C3C'; BtnFg = '#FFFFFF'; Dim = '#555555'; DimFg = '#8A8A8A'; Dark = 1 }
} else {
    $c = @{ Bg = '#FFFFFF'; Fg = '#1A1A1A'; Sub = '#5F5F5F'; Footer = '#F0F0F0'; Box = '#F3F3F3'; Border = '#D0D0D0'
            Head = '#F2B600'; HeadFg = '#000000'; Accent = '#0067C0'; AccentFg = '#FFFFFF'
            Btn = '#FDFDFD'; BtnFg = '#1A1A1A'; Dim = '#E0E0E0'; DimFg = '#8A8A8A'; Dark = 0 }
}

$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="User Account Control" Width="480" SizeToContent="Height"
        WindowStartupLocation="Manual" ResizeMode="NoResize" ShowInTaskbar="True"
        Topmost="True" FontFamily="Segoe UI" FontSize="12" Background="@Bg@" Foreground="@Fg@">
  <Window.Resources>
    <Style x:Key="Btn" TargetType="Button">
      <Setter Property="Height" Value="32"/>
      <Setter Property="MinWidth" Value="96"/>
      <Setter Property="Margin" Value="8,0,0,0"/>
      <Setter Property="Background" Value="@Btn@"/>
      <Setter Property="Foreground" Value="@BtnFg@"/>
      <Setter Property="BorderBrush" Value="@Border@"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Focusable" Value="False"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="Bd" CornerRadius="4" Background="{TemplateBinding Background}"
                    BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Bd" Property="Opacity" Value="0.88"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="Bd" Property="Background" Value="@Dim@"/>
                <Setter Property="Foreground" Value="@DimFg@"/>
                <Setter TargetName="Bd" Property="BorderBrush" Value="@Dim@"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style x:Key="Label" TargetType="TextBlock">
      <Setter Property="Foreground" Value="@Sub@"/>
      <Setter Property="Margin" Value="0,0,12,8"/>
      <Setter Property="VerticalAlignment" Value="Top"/>
    </Style>
    <Style x:Key="Value" TargetType="TextBlock">
      <Setter Property="TextWrapping" Value="Wrap"/>
      <Setter Property="Margin" Value="0,0,0,8"/>
      <Setter Property="VerticalAlignment" Value="Top"/>
    </Style>
  </Window.Resources>
  <Grid>
    <Grid.RowDefinitions>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="Auto"/>
    </Grid.RowDefinitions>

    <Border Grid.Row="0" Background="@Head@" Padding="20,10">
      <TextBlock Text="An AI agent wants administrator access" Foreground="@HeadFg@" FontSize="12" FontWeight="SemiBold"/>
    </Border>

    <StackPanel Grid.Row="1" Margin="20,18,20,16">
      <StackPanel Orientation="Horizontal" Margin="0,0,0,16">
        <Image x:Name="ShieldIcon" Width="40" Height="40" Margin="0,0,14,0" VerticalAlignment="Top"/>
        <TextBlock Text="Do you want to allow this agent to make changes to your device?"
                   FontSize="17" FontFamily="Segoe UI Semibold" TextWrapping="Wrap" Width="370" VerticalAlignment="Center"/>
      </StackPanel>

      <Grid>
        <Grid.ColumnDefinitions>
          <ColumnDefinition Width="Auto"/>
          <ColumnDefinition Width="*"/>
        </Grid.ColumnDefinitions>
        <Grid.RowDefinitions>
          <RowDefinition Height="Auto"/><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/>
          <RowDefinition Height="Auto"/><RowDefinition Height="Auto"/>
        </Grid.RowDefinitions>
        <TextBlock Grid.Row="0" Grid.Column="0" Style="{StaticResource Label}" Text="Agent"/>
        <TextBlock Grid.Row="0" Grid.Column="1" Style="{StaticResource Value}" x:Name="AgentText" FontWeight="SemiBold"/>
        <TextBlock Grid.Row="1" Grid.Column="0" Style="{StaticResource Label}" Text="Model"/>
        <TextBlock Grid.Row="1" Grid.Column="1" Style="{StaticResource Value}" x:Name="ModelText"/>
        <TextBlock Grid.Row="2" Grid.Column="0" Style="{StaticResource Label}" Text="Thread"/>
        <TextBlock Grid.Row="2" Grid.Column="1" Style="{StaticResource Value}" x:Name="ThreadText"/>
        <TextBlock Grid.Row="3" Grid.Column="0" Style="{StaticResource Label}" Text="Running in"/>
        <TextBlock Grid.Row="3" Grid.Column="1" Style="{StaticResource Value}" x:Name="CwdText" FontFamily="Consolas"/>
        <TextBlock Grid.Row="4" Grid.Column="0" Style="{StaticResource Label}" Text="Reason"/>
        <TextBlock Grid.Row="4" Grid.Column="1" Style="{StaticResource Value}" x:Name="ReasonText"/>
      </Grid>

      <TextBlock Text="Command" Foreground="@Sub@" Margin="0,4,0,6"/>
      <Border Background="@Box@" BorderBrush="@Border@" BorderThickness="1" CornerRadius="4">
        <TextBox x:Name="CommandText" IsReadOnly="True" Focusable="False" Background="Transparent" BorderThickness="0"
                 Foreground="@Fg@" FontFamily="Consolas" FontSize="12" Padding="10,8" TextWrapping="Wrap"
                 AcceptsReturn="True" MaxHeight="150" VerticalScrollBarVisibility="Auto"/>
      </Border>
    </StackPanel>

    <Border Grid.Row="2" Background="@Footer@" Padding="20,14">
      <DockPanel LastChildFill="False">
        <TextBlock x:Name="CountdownText" DockPanel.Dock="Left" VerticalAlignment="Center"
                   Foreground="@Sub@" FontSize="12"/>
        <StackPanel DockPanel.Dock="Right" Orientation="Horizontal">
          <Button x:Name="YesButton" Style="{StaticResource Btn}" Background="@Accent@" Foreground="@AccentFg@" BorderBrush="@Accent@" IsEnabled="False" Content="Yes"/>
          <Button x:Name="NoButton" Style="{StaticResource Btn}" IsEnabled="False" Content="No"/>
        </StackPanel>
      </DockPanel>
    </Border>
  </Grid>
</Window>
'@

foreach ($key in $c.Keys) { $xaml = $xaml.Replace("@$key@", [string]$c[$key]) }
$window = [Windows.Markup.XamlReader]::Parse($xaml)

$window.FindName('AgentText').Text = Get-Field $meta.agent
$window.FindName('ModelText').Text = Get-Field $meta.model
$window.FindName('ThreadText').Text = Get-Field $meta.thread
$window.FindName('CwdText').Text = Get-Field $meta.cwd
$window.FindName('ReasonText').Text = Get-Field $meta.reason
$window.FindName('CommandText').Text = $rawCommand.TrimEnd()
if ($DryRun) { $window.Title = 'User Account Control (dry run, not elevated)' }

try {
    $shield = [System.Drawing.SystemIcons]::Shield
    $window.FindName('ShieldIcon').Source = [System.Windows.Interop.Imaging]::CreateBitmapSourceFromHIcon(
        $shield.Handle, [System.Windows.Int32Rect]::Empty, [System.Windows.Media.Imaging.BitmapSizeOptions]::FromEmptyOptions())
} catch {}

$script:approved = $false
$script:timedOut = $false
$yes = $window.FindName('YesButton')
$no = $window.FindName('NoButton')
$countdownText = $window.FindName('CountdownText')
$yes.Add_Click({ $script:approved = $true; $window.Close() })
$no.Add_Click({ $window.Close() })
$window.Add_KeyDown({ if ($_.Key -eq 'Escape') { $window.Close() } })

$backdrops = @()
if ($Backdrop) {
    foreach ($screen in [System.Windows.Forms.Screen]::AllScreens) {
        $f = New-Object System.Windows.Forms.Form
        $f.FormBorderStyle = 'None'
        $f.StartPosition = 'Manual'
        $f.Bounds = $screen.Bounds
        $f.BackColor = [System.Drawing.Color]::Black
        $f.Opacity = 0.65
        $f.ShowInTaskbar = $false
        $f.TopMost = $false
        $f.Add_Activated({ Sync-BackdropZOrder $backdrops $window })
        $f.Add_MouseDown({ Sync-BackdropZOrder $backdrops $window })
        # Create the native handle ahead of time, but keep hidden until the WPF dialog has rendered.
        [void]$f.Handle
        $backdrops += @{ Form = $f; Bounds = $screen.Bounds }
    }
}

$script:lockedLeft = $null
$script:lockedTop = $null
Center-OnPrimaryDisplay $window

$window.Add_SourceInitialized({
    $handle = (New-Object System.Windows.Interop.WindowInteropHelper($window)).Handle
    $dark = [int]$c.Dark
    [void][Native.Win32]::DwmSetWindowAttribute($handle, 20, [ref]$dark, 4)
    $round = 2
    [void][Native.Win32]::DwmSetWindowAttribute($handle, 33, [ref]$round, 4)
    Lock-WindowPosition $window
    Center-OnPrimaryDisplay $window
    Set-AlwaysOnTop $window
})
$window.Add_ContentRendered({
    Center-OnPrimaryDisplay $window
    Sync-BackdropZOrder $backdrops $window
    try { [void]$window.Activate() } catch {}
})
$window.Add_LocationChanged({
    if ($null -ne $script:lockedLeft -and $null -ne $script:lockedTop) {
        if ([Math]::Abs($window.Left - $script:lockedLeft) -gt 0.5 -or [Math]::Abs($window.Top - $script:lockedTop) -gt 0.5) {
            $window.Left = $script:lockedLeft
            $window.Top = $script:lockedTop
        }
    }
})
$window.Add_Deactivated({
    Sync-BackdropZOrder $backdrops $window
})

# Buttons stay disabled briefly so a stray keystroke or click aimed at another
# window cannot approve the request.
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds($EnableDelayMs)
$timer.Add_Tick({ $timer.Stop(); $yes.IsEnabled = $true; $no.IsEnabled = $true })
$timer.Start()

$countdownTimer = $null
$script:remainingSeconds = $AutoCancelSeconds
if ($AutoCancelSeconds -gt 0) {
    $countdownText.Text = "Auto-cancel in " + $script:remainingSeconds + "s | Esc to deny"
} else {
    $countdownText.Text = "Esc or close to deny"
}
if ($AutoCancelSeconds -gt 0 -or $Backdrop) {
    $countdownTimer = New-Object System.Windows.Threading.DispatcherTimer
    $countdownTimer.Interval = [TimeSpan]::FromSeconds(1)
    $countdownTimer.Add_Tick({
        Sync-BackdropZOrder $backdrops $window
        if ($AutoCancelSeconds -gt 0) {
            $script:remainingSeconds--
            if ($script:remainingSeconds -le 0) {
                $countdownTimer.Stop()
                $script:timedOut = $true
                $window.Close()
                return
            }
            $countdownText.Text = "Auto-cancel in " + $script:remainingSeconds + "s | Esc to deny"
        }
    })
    $countdownTimer.Start()
}

try {
    [void]$window.ShowDialog()
} finally {
    $timer.Stop()
    if ($countdownTimer) { $countdownTimer.Stop() }
    foreach ($entry in $backdrops) {
        try { $entry.Form.Close(); $entry.Form.Dispose() } catch {}
    }
}

if (-not $script:approved) {
    if ($script:timedOut) {
        Set-Content -LiteralPath $OutputFile -Value ("Execution auto-canceled: no response within " + $AutoCancelSeconds + "s.") -Encoding utf8
    } else {
        Set-Content -LiteralPath $OutputFile -Value "Execution denied by user." -Encoding utf8
    }
    return
}

$runnerFile = "$PayloadFile.runner.ps1"
$runnerContent = @'
param([string]$PayloadFile, [string]$OutputFile, [string]$WorkDir)
if ($WorkDir -and (Test-Path -LiteralPath $WorkDir -PathType Container)) { Set-Location -LiteralPath $WorkDir }
. $PayloadFile 2>&1 | Out-File -LiteralPath $OutputFile -Encoding utf8
'@
Set-Content -LiteralPath $runnerFile -Value $runnerContent -Encoding utf8

$psArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', $runnerFile,
            '-PayloadFile', $PayloadFile, '-OutputFile', $OutputFile, '-WorkDir', [string]$meta.cwd)
try {
    if ($DryRun) {
        Start-Process powershell -ArgumentList $psArgs -WindowStyle Hidden -Wait
    } else {
        Start-Process powershell -ArgumentList $psArgs -Verb RunAs -WindowStyle Hidden -Wait
    }
} catch {
    Set-Content -LiteralPath $OutputFile -Value ("Elevation failed: " + $_.Exception.Message) -Encoding utf8
}
Remove-Item -LiteralPath $runnerFile -ErrorAction SilentlyContinue
`;

export function buildWrapperScript(): string {
  return WRAPPER_SCRIPT;
}

export function buildWrapperInvocation(
  wrapperFile: string,
  payloadFile: string,
  outputFile: string,
  metaFile: string,
  options: Partial<WindowsDialogOptions> = {}
): string {
  const backdrop = options.backdrop ?? DEFAULT_BACKDROP;
  const autoCancelSeconds = Math.max(
    0,
    Math.floor(options.autoCancelSeconds ?? DEFAULT_AUTO_CANCEL_SECONDS)
  );
  const modeArgs = [
    backdrop ? "-Backdrop" : "",
    `-AutoCancelSeconds ${autoCancelSeconds}`,
  ]
    .filter(Boolean)
    .join(" ");

  return `powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${wrapperFile}" -PayloadFile "${payloadFile}" -OutputFile "${outputFile}" -MetaFile "${metaFile}" ${modeArgs}`;
}
