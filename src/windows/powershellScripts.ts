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

    [int]$EnableDelayMs = 1500
)

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Native -Name Dwm -MemberDefinition '[DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);'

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
        WindowStartupLocation="CenterScreen" ResizeMode="NoResize" ShowInTaskbar="True"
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
$yes = $window.FindName('YesButton')
$no = $window.FindName('NoButton')
$yes.Add_Click({ $script:approved = $true; $window.Close() })
$no.Add_Click({ $window.Close() })
$window.Add_KeyDown({ if ($_.Key -eq 'Escape') { $window.Close() } })

$window.Add_SourceInitialized({
    $handle = (New-Object System.Windows.Interop.WindowInteropHelper($window)).Handle
    $dark = [int]$c.Dark
    [void][Native.Dwm]::DwmSetWindowAttribute($handle, 20, [ref]$dark, 4)
    $round = 2
    [void][Native.Dwm]::DwmSetWindowAttribute($handle, 33, [ref]$round, 4)
})

# Buttons stay disabled briefly so a stray keystroke or click aimed at another
# window cannot approve the request.
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds($EnableDelayMs)
$timer.Add_Tick({ $timer.Stop(); $yes.IsEnabled = $true; $no.IsEnabled = $true })
$timer.Start()

[void]$window.ShowDialog()

if (-not $script:approved) {
    Set-Content -LiteralPath $OutputFile -Value "Execution denied by user." -Encoding utf8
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
        Start-Process powershell -ArgumentList $psArgs -Wait
    } else {
        Start-Process powershell -ArgumentList $psArgs -Verb RunAs -Wait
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
  metaFile: string
): string {
  return `powershell -NoProfile -ExecutionPolicy Bypass -File "${wrapperFile}" -PayloadFile "${payloadFile}" -OutputFile "${outputFile}" -MetaFile "${metaFile}"`;
}
