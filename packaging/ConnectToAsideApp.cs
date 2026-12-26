using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Management;
using System.Net;
using System.Runtime.InteropServices;
using System.Security;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        // Installers can start this app with Windows Redirection Guard switched on, and every process it starts
        // (tunnel, bridge, ChatGPT commands) inherits it. Those processes then cannot follow folder junctions that
        // normal users create, such as Aside CLI\current or pnpm node_modules. Start a clean copy once and exit;
        // if that fails, keep running (the bridge also reads the Aside CLI junction target directly).
        if (RedirectionGuard.Enforced() && !Array.Exists(args, delegate(string arg) { return arg == RedirectionGuard.RelaunchedFlag; }) && RedirectionGuard.Relaunch(args))
            return;
        bool startHidden = Array.Exists(args, delegate(string arg) { return arg == "--startup"; });
        bool firstInstance;
        using (var mutex = new Mutex(true, "Local\\ConnectToAsideApp", out firstInstance))
        using (var showSignal = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\ConnectToAsideAppShow"))
        {
            if (!firstInstance)
            {
                if (!startHidden) showSignal.Set();
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var window = new ConnectionWindow(startHidden);
            var registration = ThreadPool.RegisterWaitForSingleObject(showSignal, delegate
            {
                if (window.IsHandleCreated && !window.IsDisposed) window.BeginInvoke(new Action(window.RestoreWindow));
            }, null, -1, false);
            try { Application.Run(window); }
            finally { registration.Unregister(null); }
        }
    }
}

internal sealed class CapturedProcessResult
{
    internal readonly int ExitCode;
    internal readonly string Output;
    internal readonly string Error;
    internal readonly bool TimedOut;
    internal CapturedProcessResult(int exitCode, string output, string error, bool timedOut)
    {
        ExitCode = exitCode; Output = output; Error = error; TimedOut = timedOut;
    }
}

internal static class CapturedProcess
{
    internal static CapturedProcessResult Run(ProcessStartInfo start, int timeoutMs)
    {
        var elapsed = Stopwatch.StartNew();
        using (var process = Process.Start(start))
        {
            var output = process.StandardOutput.ReadToEndAsync();
            var error = process.StandardError.ReadToEndAsync();
            if (!process.WaitForExit(Remaining(timeoutMs, elapsed)) ||
                !Task.WaitAll(new Task[] { output, error }, Remaining(timeoutMs, elapsed)))
            {
                var timeout = new CapturedProcessResult(-1, "", "", true);
                try { if (!process.HasExited) process.Kill(); }
                catch (InvalidOperationException) { return timeout; }
                return timeout;
            }
            return new CapturedProcessResult(process.ExitCode, output.GetAwaiter().GetResult(), error.GetAwaiter().GetResult(), false);
        }
    }

    private static int Remaining(int timeoutMs, Stopwatch elapsed)
    {
        return (int)Math.Max(0, timeoutMs - elapsed.ElapsedMilliseconds);
    }
}

internal static class RedirectionGuard
{
    internal const string RelaunchedFlag = "--relaunched";
    private const int ProcessRedirectionTrustPolicy = 16;
    private const uint EnforceRedirectionTrust = 1;

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetProcessMitigationPolicy(IntPtr process, int policy, out uint buffer, UIntPtr length);

    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();

    internal static bool Enforced()
    {
        try
        {
            uint flags;
            return GetProcessMitigationPolicy(GetCurrentProcess(), ProcessRedirectionTrustPolicy, out flags, (UIntPtr)4) && (flags & EnforceRedirectionTrust) != 0;
        }
        catch (EntryPointNotFoundException) { return false; } // iron-laws: ignore[IL-301] Windows without mitigation policies has no Redirection Guard
    }

    /// <summary>
    /// Task Scheduler starts the copy with the user's interactive logon, so it does not carry this process's
    /// Redirection Guard. (Direct starts and WMI Win32_Process.Create both keep it.) The one-time task runs at normal
    /// priority without a time limit and is deleted right after it starts; deleting it does not stop the copy.
    /// </summary>
    internal static bool Relaunch(string[] args)
    {
        var self = Process.GetCurrentProcess();
        var exe = self.MainModule.FileName;
        var arguments = "";
        foreach (var arg in args) arguments += (arg.IndexOf(' ') >= 0 ? "\"" + arg + "\"" : arg) + " ";
        arguments += RelaunchedFlag;
        var taskName = "Connect to Aside relaunch " + self.Id;
        var xmlFile = Path.Combine(Path.GetTempPath(), "connect-to-aside-relaunch-" + self.Id + ".xml");
        var xml = "<?xml version=\"1.0\" encoding=\"UTF-16\"?>\r\n"
            + "<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">"
            + "<Principals><Principal id=\"Author\"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>"
            + "<Settings><MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>"
            + "<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Priority>4</Priority><Enabled>true</Enabled></Settings>"
            + "<Actions Context=\"Author\"><Exec><Command>" + SecurityElement.Escape(exe) + "</Command><Arguments>" + SecurityElement.Escape(arguments) + "</Arguments>"
            + "<WorkingDirectory>" + SecurityElement.Escape(AppDomain.CurrentDomain.BaseDirectory) + "</WorkingDirectory></Exec></Actions></Task>";
        try
        {
            File.WriteAllText(xmlFile, xml, System.Text.Encoding.Unicode);
            if (Schtasks("/Create /TN \"" + taskName + "\" /XML \"" + xmlFile + "\" /F") != 0) return false;
            if (Schtasks("/Run /TN \"" + taskName + "\"") != 0) return false;
            return WaitForCopy(exe, self.Id, 15000);
        }
        catch (IOException) { return false; } // iron-laws: ignore[IL-301] keep running as is; the bridge also reads the Aside CLI junction directly
        catch (UnauthorizedAccessException) { return false; } // iron-laws: ignore[IL-301] keep running as is
        catch (System.ComponentModel.Win32Exception) { return false; } // iron-laws: ignore[IL-301] schtasks.exe unavailable; keep running as is
        finally
        {
            try { Schtasks("/Delete /TN \"" + taskName + "\" /F"); }
            catch (System.ComponentModel.Win32Exception) { } // iron-laws: ignore[IL-301] nothing was created when schtasks.exe cannot start
            try { File.Delete(xmlFile); }
            catch (IOException) { } // iron-laws: ignore[IL-301] a leftover temp file holds no secret (path and arguments only)
            catch (UnauthorizedAccessException) { } // iron-laws: ignore[IL-301] same as above
        }
    }

    private static int Schtasks(string arguments)
    {
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "schtasks.exe"), arguments)
        {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        return CapturedProcess.Run(start, 15000).ExitCode;
    }

    /// <summary>Exit only after the clean copy is running, so a failed start never leaves the user without the app.</summary>
    private static bool WaitForCopy(string exe, int selfId, int timeoutMs)
    {
        var name = Path.GetFileNameWithoutExtension(exe);
        var deadline = DateTime.UtcNow.AddMilliseconds(timeoutMs);
        while (DateTime.UtcNow < deadline)
        {
            foreach (var process in Process.GetProcessesByName(name))
            {
                using (process)
                {
                    if (process.Id == selfId) continue;
                    try { if (String.Equals(process.MainModule.FileName, exe, StringComparison.OrdinalIgnoreCase) && process.StartTime > DateTime.Now.AddSeconds(-30)) return true; }
                    catch (System.ComponentModel.Win32Exception) { } // iron-laws: ignore[IL-301] a process that exits while being inspected is not the copy
                    catch (InvalidOperationException) { } // iron-laws: ignore[IL-301] same as above
                }
            }
            Thread.Sleep(200);
        }
        return false;
    }
}

internal enum LocalTunnelState { Stopped, Starting, Running }

/// <summary>
/// Daily tunnel log in %USERPROFILE%\.connect-to-aside\logs. tunnel-client writes its log to standard output, which the
/// app used to discard, so the reason a tunnel stopped was lost. Values after key, token, secret, password, cookie and
/// authorization names are replaced before writing. Files older than 14 days are deleted; one day's file stops at 20 MB.
/// </summary>
internal static class TunnelLog
{
    private const long MaxBytesPerDay = 20L * 1024 * 1024;
    private static readonly object Gate = new object();
    private static readonly Regex KeyValue = new Regex("(?i)((?:api[_-]?key|authorization|token|secret|password|cookie)[A-Za-z0-9_\\-]*\"?\\s*[=:]\\s*)(\"[^\"]*\"|[^\\s,}]+)");
    private static readonly Regex Bearer = new Regex("(?i)\\bbearer\\s+[A-Za-z0-9._~+/=\\-]+");
    private static readonly Regex OpenAiKey = new Regex("\\bsk-[A-Za-z0-9_\\-]{16,}");
    private static bool cleaned;

    internal static string Directory()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".connect-to-aside", "logs");
    }

    internal static string Redact(string line)
    {
        if (line == null) return "";
        // Bearer first: "authorization: Bearer x" would otherwise hide only the word Bearer.
        var text = Bearer.Replace(line, "Bearer <hidden>");
        text = OpenAiKey.Replace(text, "<hidden>");
        return KeyValue.Replace(text, "$1<hidden>");
    }

    internal static void Write(string source, string line)
    {
        if (String.IsNullOrWhiteSpace(line)) return;
        try
        {
            lock (Gate)
            {
                var dir = Directory();
                System.IO.Directory.CreateDirectory(dir);
                if (!cleaned)
                {
                    cleaned = true;
                    foreach (var old in System.IO.Directory.GetFiles(dir, "tunnel-*.log"))
                        if (File.GetLastWriteTime(old) < DateTime.Now.AddDays(-14)) File.Delete(old);
                }
                var file = Path.Combine(dir, "tunnel-" + DateTime.Now.ToString("yyyy-MM-dd") + ".log");
                if (File.Exists(file) && new FileInfo(file).Length > MaxBytesPerDay) return;
                File.AppendAllText(file, DateTime.Now.ToString("yyyy-MM-ddTHH:mm:ss.fffzzz") + " [" + source + "] " + Redact(line.TrimEnd()) + Environment.NewLine, new System.Text.UTF8Encoding(false));
            }
        }
        catch (Exception) { } // iron-laws: ignore[IL-301] a full disk or locked log file must not stop the tunnel
    }
}

internal sealed class MonitorCheckBox : CheckBox
{
    internal MonitorCheckBox()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        e.Graphics.Clear(BackColor);
        int edge = Math.Max(16, Font.Height);
        var box = new Rectangle(0, (Height - edge) / 2, edge, edge);
        ControlPaint.DrawCheckBox(e.Graphics, box, (Checked ? ButtonState.Checked : ButtonState.Normal) | (Enabled ? ButtonState.Normal : ButtonState.Inactive));
        var textBounds = new Rectangle(edge + 8, 0, Math.Max(0, Width - edge - 8), Height);
        TextRenderer.DrawText(e.Graphics, Text, Font, textBounds, ForeColor, TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
        if (Focused && ShowFocusCues) ControlPaint.DrawFocusRectangle(e.Graphics, textBounds, ForeColor, BackColor);
    }

    public override Size GetPreferredSize(Size proposedSize)
    {
        var text = TextRenderer.MeasureText(Text, Font);
        return new Size(text.Width + Math.Max(16, Font.Height) + 8, Math.Max(32, text.Height + 8));
    }
}

internal sealed class MonitorPalette
{
    internal readonly Color Background, Surface, Secondary, Ink, Muted, Line, ControlLine, Accent, AccentInk, AccentSurface, Warning, Danger;
    internal MonitorPalette(bool dark)
    {
        Background = ColorTranslator.FromHtml(dark ? "#0a0a0b" : "#f4f6f7");
        Surface = ColorTranslator.FromHtml(dark ? "#131316" : "#ffffff");
        Secondary = ColorTranslator.FromHtml(dark ? "#1c1c21" : "#e9eef0");
        Ink = ColorTranslator.FromHtml(dark ? "#e8e8ea" : "#20252b");
        Muted = ColorTranslator.FromHtml(dark ? "#a1a1aa" : "#59636e");
        Line = ColorTranslator.FromHtml(dark ? "#2b2b31" : "#d5dce0");
        ControlLine = ColorTranslator.FromHtml(dark ? "#71717a" : "#71818b");
        Accent = ColorTranslator.FromHtml(dark ? "#22d3ee" : "#08758a");
        AccentInk = ColorTranslator.FromHtml(dark ? "#06282e" : "#ffffff");
        AccentSurface = ColorTranslator.FromHtml(dark ? "#123036" : "#e0f4f7");
        Warning = ColorTranslator.FromHtml(dark ? "#fbbf24" : "#895500");
        Danger = ColorTranslator.FromHtml(dark ? "#fda4af" : "#b4233b");
    }
}

internal sealed class ConnectionWindow : Form
{
    private MonitorPalette palette = new MonitorPalette(true);
    private bool darkTheme = true;
    private bool statusWarning;
    private readonly bool previewMode;
    private readonly Button appearance = new Button();
    private readonly Label status = new Label();
    private readonly Label detail = new Label();
    private readonly Button connect = new Button();
    private readonly Button disconnect = new Button();
    private readonly Button admin = new Button();
    private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    private readonly NotifyIcon tray = new NotifyIcon();
    private readonly ToolStripMenuItem trayStatus = new ToolStripMenuItem();
    private readonly ToolStripMenuItem trayConnect = new ToolStripMenuItem("연결 켜기");
    private readonly ToolStripMenuItem trayDisconnect = new ToolStripMenuItem("연결 끄기");
    private readonly CheckBox startup = new MonitorCheckBox();
    private readonly ToolStripMenuItem trayStartup = new ToolStripMenuItem("Windows 시작 시 자동 실행");
    private readonly CheckBox autoUpdate = new MonitorCheckBox();
    private readonly Label autoUpdateHelp = new Label();
    private readonly ToolStripMenuItem trayAutoUpdate = new ToolStripMenuItem("새 버전 자동 업데이트");
    private readonly System.Windows.Forms.Timer updateTimer = new System.Windows.Forms.Timer();
    private bool updatingAutoUpdate;
    private bool autoUpdateSaving;
    private bool updateRunning;
    private DateTime nextUpdateCheck = DateTime.Now.AddMinutes(2);
    private bool startHidden;
    private bool updatingStartup;
    private bool startupSaving;
    private int startupRevision;
    private Process tunnel;
    private string lastError = "";
    private bool checking;
    private bool closing;
    private bool exiting;
    // Restart after the tunnel stops by itself. tunnel-client exits when the bridge exits, and nothing started it again,
    // so ChatGPT calls failed with "Connection timed out" and then "Session terminated" until someone reconnected.
    private readonly System.Windows.Forms.Timer restartTimer = new System.Windows.Forms.Timer();
    private bool userStopped;
    private int restartFailures;
    private DateTime tunnelStartedAt;
    private DateTime noRestartUntil = DateTime.MinValue;

    internal ConnectionWindow(bool startHidden = false, bool preview = false)
    {
        this.startHidden = startHidden;
        previewMode = preview;
        Text = "Connect to Aside";
        ClientSize = new Size(640, 560);
        MinimumSize = new Size(600, 560);
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Malgun Gothic", 10F);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScroll = true;
        Icon = AppIcon(SystemInformation.IconSize);
        BuildSurface();
        ApplyTheme(true);

        connect.Click += delegate { StartTunnel(); };
        disconnect.Click += delegate { StopTunnel(); };
        admin.Click += async delegate { await OpenAdmin(); };
        appearance.Click += delegate { ApplyTheme(!darkTheme); };
        startup.CheckedChanged += async delegate { if (!updatingStartup) await SaveStartup(startup.Checked); };
        autoUpdate.CheckedChanged += async delegate { if (!updatingAutoUpdate) await SaveAutoUpdate(autoUpdate.Checked); };

        tray.Icon = AppIcon(SystemInformation.SmallIconSize);
        tray.Text = "Connect to Aside";
        tray.Visible = !preview;
        tray.DoubleClick += delegate { RestoreWindow(); };
        trayStatus.Enabled = false;
        trayConnect.Click += delegate { StartTunnel(); };
        trayDisconnect.Click += delegate { StopTunnel(); };
        var menu = new ContextMenuStrip();
        menu.Items.Add(trayStatus);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("창 열기", null, delegate { RestoreWindow(); });
        menu.Items.Add(trayConnect);
        menu.Items.Add(trayDisconnect);
        menu.Items.Add("관리 페이지 열기", null, async delegate { await OpenAdmin(); });
        trayStartup.Enabled = false;
        trayStartup.Click += async delegate { await SaveStartup(!trayStartup.Checked); };
        menu.Items.Add(trayStartup);
        trayAutoUpdate.Enabled = false;
        trayAutoUpdate.Click += async delegate { await SaveAutoUpdate(!trayAutoUpdate.Checked); };
        menu.Items.Add(trayAutoUpdate);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("완전히 종료", null, delegate { exiting = true; Close(); });
        tray.ContextMenuStrip = menu;

        timer.Interval = 2000;
        timer.Tick += async delegate { await RefreshStatus(); };
        updateTimer.Interval = 60000;
        updateTimer.Tick += async delegate { await AutoUpdateTick(); };
        if (!preview) updateTimer.Start();
        restartTimer.Tick += delegate { RestartTick(); };
        Shown += delegate { if (!preview) { timer.Start(); StartTunnel(); } };
        Resize += delegate { if (WindowState == FormWindowState.Minimized) HideToTray(); };
        FormClosing += delegate(object sender, FormClosingEventArgs e)
        {
            if (preview) { tray.Dispose(); return; }
            if (!exiting && e.CloseReason != CloseReason.WindowsShutDown)
            {
                e.Cancel = true;
                HideToTray();
                return;
            }
            closing = true;
            timer.Stop();
            StopTunnel();
            tray.Visible = false;
            tray.Dispose();
        };
    }

    private static TableLayoutPanel Stack()
    {
        return new TableLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, ColumnCount = 1, Dock = DockStyle.Top, Margin = Padding.Empty };
    }

    private static void AddRow(TableLayoutPanel parent, Control control, int after)
    {
        var row = parent.RowCount++;
        parent.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        control.Dock = DockStyle.Top;
        control.Margin = new Padding(0, 0, 0, after);
        parent.Controls.Add(control, 0, row);
    }

    private TableLayoutPanel Surface()
    {
        var panel = Stack();
        panel.Tag = "surface";
        panel.Padding = new Padding(20);
        panel.Paint += delegate(object sender, PaintEventArgs e)
        {
            using (var pen = new Pen(palette.Line))
                e.Graphics.DrawRectangle(pen, 0, 0, panel.ClientSize.Width - 1, panel.ClientSize.Height - 1);
        };
        return panel;
    }

    private Label Caption(string text)
    {
        return new Label { Text = text, AutoSize = true, Tag = "muted", Margin = Padding.Empty };
    }

    private void BuildSurface()
    {
        var root = Stack();
        root.Padding = new Padding(24);
        var header = new TableLayoutPanel { AutoSize = true, ColumnCount = 2, Dock = DockStyle.Top, Margin = Padding.Empty };
        header.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        header.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        var brand = Stack();
        AddRow(brand, new Label { Text = "Connect to Aside", AutoSize = true, Font = new Font(Font.FontFamily, 16F, FontStyle.Bold) }, 4);
        AddRow(brand, Caption("ChatGPT와 내 PC의 작업 연결"), 0);
        appearance.Text = "밝은 화면";
        appearance.Size = new Size(112, 44);
        appearance.AccessibleName = "화면 테마 전환";
        appearance.Anchor = AnchorStyles.Right;
        header.Controls.Add(brand, 0, 0);
        header.Controls.Add(appearance, 1, 0);
        AddRow(root, header, 20);

        var connectionPanel = Surface();
        AddRow(connectionPanel, Caption("연결 상태"), 12);
        status.AutoSize = true;
        status.Font = new Font(Font.FontFamily, 13F, FontStyle.Bold);
        status.AccessibleName = "연결 상태";
        AddRow(connectionPanel, status, 12);
        detail.AutoSize = true;
        detail.Tag = "muted";
        AddRow(connectionPanel, detail, 20);
        var actions = new FlowLayoutPanel { AutoSize = true, WrapContents = true, Dock = DockStyle.Top, Margin = Padding.Empty };
        connect.Text = "연결 켜기";
        disconnect.Text = "연결 끄기";
        admin.Text = "관리 페이지 열기";
        foreach (var button in new[] { connect, disconnect, admin })
        {
            button.Size = new Size(button == admin ? 172 : 132, 44);
            button.Margin = new Padding(0, 0, 8, 8);
            actions.Controls.Add(button);
        }
        AddRow(connectionPanel, actions, 0);
        AddRow(connectionPanel, Caption("파일·명령·브라우저 작업을 이 연결에서 처리합니다.\n통합 작업의 진행 단계와 승인 요청은 관리 페이지에서 확인합니다."), 12);
        AddRow(root, connectionPanel, 12);

        var settings = Surface();
        startup.Text = "Windows 시작 시 자동 실행";
        startup.AutoSize = true;
        startup.MinimumSize = new Size(0, 32);
        startup.Enabled = false;
        AddRow(settings, startup, 8);
        AddRow(settings, Caption("Windows에 로그인하면 연결을 켭니다.\n창은 오른쪽 아래 아이콘으로 숨겨집니다."), 20);
        autoUpdate.Text = "새 버전 자동 업데이트";
        autoUpdate.AutoSize = true;
        autoUpdate.MinimumSize = new Size(0, 32);
        autoUpdate.Enabled = false;
        AddRow(settings, autoUpdate, 8);
        autoUpdateHelp.Text = "GitLab 또는 GitHub에 새 버전이 나오면 받아서 설치합니다.\n작업 중이면 끝난 뒤 설치합니다.";
        autoUpdateHelp.AutoSize = true;
        autoUpdateHelp.Tag = "muted";
        AddRow(settings, autoUpdateHelp, 0);
        AddRow(root, settings, 0);
        Controls.Add(root);
        connectionPanel.SizeChanged += delegate { detail.MaximumSize = new Size(Math.Max(200, connectionPanel.ClientSize.Width - 40), 0); };
    }

    private void PaintTheme(Control control, Color background)
    {
        control.BackColor = Object.Equals(control.Tag, "surface") ? palette.Surface : background;
        control.ForeColor = Object.Equals(control.Tag, "muted") ? palette.Muted : palette.Ink;
        var button = control as Button;
        if (button != null)
        {
            button.FlatStyle = FlatStyle.Flat;
            button.UseVisualStyleBackColor = false;
            button.FlatAppearance.BorderColor = palette.ControlLine;
            button.FlatAppearance.MouseOverBackColor = button == connect ? palette.Ink : palette.AccentSurface;
            button.FlatAppearance.MouseDownBackColor = button == connect ? palette.Muted : palette.Secondary;
            button.BackColor = button == connect ? palette.Accent : palette.Secondary;
            button.ForeColor = button == connect ? palette.AccentInk : button == disconnect ? palette.Danger : palette.Ink;
        }
        foreach (Control child in control.Controls) PaintTheme(child, control.BackColor);
        control.Invalidate();
    }

    private void ApplyTheme(bool dark)
    {
        darkTheme = dark;
        palette = new MonitorPalette(dark);
        PaintTheme(this, palette.Background);
        status.ForeColor = statusWarning ? palette.Warning : palette.Danger;
        appearance.Text = dark ? "밝은 화면" : "어두운 화면";
    }

    protected override bool ShowWithoutActivation { get { return previewMode; } }

    protected override void SetVisibleCore(bool value)
    {
        if (startHidden && value)
        {
            startHidden = false;
            ShowInTaskbar = false;
            if (!IsHandleCreated) CreateHandle();
            BeginInvoke(new Action(delegate { timer.Start(); StartTunnel(); }));
            base.SetVisibleCore(false);
            return;
        }
        base.SetVisibleCore(value);
    }

    private void ShowStartup(bool enabled)
    {
        updatingStartup = true;
        startup.Checked = enabled;
        trayStartup.Checked = enabled;
        updatingStartup = false;
    }

    private async Task SaveStartup(bool enabled)
    {
        if (startupSaving) return;
        startupSaving = true;
        startupRevision++;
        startup.Enabled = trayStartup.Enabled = false;
        try { ShowStartup((await Task.Run(() => StartupSettings.Run(enabled ? "enable" : "disable"))).enabled); }
        catch (Exception e)
        {
            ShowStartup(!enabled);
            MessageBox.Show(e.Message, "Connect to Aside");
        }
        finally { startupSaving = false; startup.Enabled = trayStartup.Enabled = true; }
    }

    private void ShowAutoUpdate(bool enabled)
    {
        updatingAutoUpdate = true;
        autoUpdate.Checked = enabled;
        trayAutoUpdate.Checked = enabled;
        updatingAutoUpdate = false;
    }

    private async Task SaveAutoUpdate(bool enabled)
    {
        if (autoUpdateSaving) return;
        autoUpdateSaving = true;
        autoUpdate.Enabled = trayAutoUpdate.Enabled = false;
        try
        {
            await Task.Run(() => AutoUpdate.SetEnabled(enabled));
            ShowAutoUpdate(enabled);
            if (enabled) nextUpdateCheck = DateTime.Now.AddSeconds(15);
        }
        catch (Exception e)
        {
            ShowAutoUpdate(!enabled);
            MessageBox.Show(e.Message, "Connect to Aside");
        }
        finally { autoUpdateSaving = false; autoUpdate.Enabled = trayAutoUpdate.Enabled = true; }
    }

    /// <summary>Reflects the setting file, which the admin page can also change.</summary>
    private void RefreshAutoUpdate()
    {
        if (autoUpdateSaving) return;
        var state = AutoUpdate.ReadState();
        var enabled = AutoUpdate.Enabled(state);
        if (enabled && !autoUpdate.Checked && autoUpdate.Enabled) nextUpdateCheck = DateTime.Now.AddSeconds(15);
        ShowAutoUpdate(enabled);
        autoUpdate.Enabled = trayAutoUpdate.Enabled = true;
        var latest = AutoUpdate.Text(state, "latestVersion");
        string line;
        if (AutoUpdate.Text(state, "problem").Length > 0)
        {
            autoUpdateHelp.Text = "자동 업데이트 설정 파일을 읽지 못했습니다.\n체크박스를 다시 선택하면 새로 만듭니다.";
            return;
        }
        switch (AutoUpdate.Text(state, "lastResult"))
        {
            case "up_to_date": line = "마지막 확인: 최신 버전을 사용 중입니다."; break;
            case "available": line = "새 버전 " + latest + "이(가) 있습니다."; break;
            case "waiting": line = "작업이 끝나면 새 버전 " + latest + "을(를) 설치합니다."; break;
            case "installing": line = "새 버전 " + latest + " 설치를 시작했습니다."; break;
            case "failed": line = "마지막 확인에 실패했습니다. 나중에 다시 시도합니다."; break;
            default: line = "작업 중이면 끝난 뒤 설치합니다."; break;
        }
        autoUpdateHelp.Text = "GitLab 또는 GitHub에 새 버전이 나오면 받아서 설치합니다.\n" + line;
    }

    private async Task AutoUpdateTick()
    {
        if (updateRunning || closing || autoUpdateSaving || DateTime.Now < nextUpdateCheck) return;
        if (!AutoUpdate.Enabled(AutoUpdate.ReadState())) return;
        updateRunning = true;
        try
        {
            var outcome = await Task.Run(() => AutoUpdate.Install());
            var result = outcome == null ? "failed" : outcome.result;
            if (result == "installing")
            {
                // The installer stops this app and the tunnel; do not race it by restarting the tunnel.
                noRestartUntil = DateTime.Now.AddMinutes(10);
                tray.ShowBalloonTip(8000, "Connect to Aside", "새 버전 " + outcome.latestVersion + "을(를) 설치합니다. 1분 정도 연결이 끊겼다가 다시 연결됩니다.", ToolTipIcon.Info);
                nextUpdateCheck = DateTime.Now.AddMinutes(30);
            }
            else if (result == "waiting") nextUpdateCheck = DateTime.Now.AddMinutes(30);
            else if (result == "failed") nextUpdateCheck = DateTime.Now.AddHours(1);
            else nextUpdateCheck = DateTime.Now.AddHours(6);
        }
        catch (Exception) { nextUpdateCheck = DateTime.Now.AddHours(1); }
        finally { updateRunning = false; RefreshAutoUpdate(); }
    }

    private void HideToTray()
    {
        ShowInTaskbar = false;
        Hide();
    }

    internal void RestoreWindow()
    {
        ShowInTaskbar = true;
        Show();
        WindowState = FormWindowState.Normal;
        Activate();
    }

    private static bool Ready()
    {
        try
        {
            var request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:47920/readyz");
            request.Timeout = 800;
            request.ReadWriteTimeout = 800;
            using (var response = (HttpWebResponse)request.GetResponse())
                return response.StatusCode == HttpStatusCode.OK;
        }
        catch (WebException) { return false; } // iron-laws: ignore[IL-301] no answer from the local health port means "not ready", which the window shows
    }

    private bool Owned()
    {
        return tunnel != null && !tunnel.HasExited;
    }

    internal static LocalTunnelState ClassifyLocalState(bool ready, bool running)
    {
        return !running ? LocalTunnelState.Stopped : ready ? LocalTunnelState.Running : LocalTunnelState.Starting;
    }

    /// <summary>An error from this window's own tunnel no longer applies once another tunnel serves the connection.</summary>
    internal static bool KeepTunnelError(bool owned, bool external)
    {
        return owned || !external;
    }

    /// <summary>Turns one stderr line from the tunnel and bridge into the text shown to the user, or null for normal notices.</summary>
    internal static string TunnelErrorText(string line)
    {
        if (String.IsNullOrWhiteSpace(line)) return null;
        var text = line.Trim();
        if (text.StartsWith("Connect to Aside stdio ", StringComparison.Ordinal)) return null;
        if (text.StartsWith("오류: ", StringComparison.Ordinal)) text = text.Substring(4);
        if (text.IndexOf("owns this data directory", StringComparison.Ordinal) >= 0 || text.IndexOf("earlier bridge version is still running", StringComparison.Ordinal) >= 0)
            return "이전 연결 프로세스가 남아 있어 새 연결을 시작하지 못했습니다. '연결 끄기'를 누른 뒤 '연결 켜기'를 다시 누르세요.";
        return text;
    }

    /// <summary>Seconds before restarting a tunnel that stopped by itself: 5, 15, 30, 60, then every 5 minutes.</summary>
    internal static int RestartDelaySeconds(int failures)
    {
        int[] steps = { 5, 15, 30, 60 };
        return failures < 0 ? steps[0] : failures < steps.Length ? steps[failures] : 300;
    }

    /// <summary>A tunnel that stayed up this long was healthy, so the next stop starts the delays from the beginning.</summary>
    internal static bool RanLongEnough(TimeSpan uptime)
    {
        return uptime >= TimeSpan.FromMinutes(5);
    }

    /// <summary>Restart only stops nobody asked for: not after '연결 끄기', while the window closes, or while an update installs.</summary>
    internal static bool ShouldRestart(bool userStopped, bool closing, bool updateInstalling)
    {
        return !userStopped && !closing && !updateInstalling;
    }

    private void OnTunnelExited(Process exited)
    {
        int code;
        try { code = exited.ExitCode; } catch (InvalidOperationException) { code = -1; }
        var uptime = DateTime.Now - tunnelStartedAt;
        TunnelLog.Write("app", "tunnel runner exited; code=" + code + "; uptime=" + (int)uptime.TotalSeconds + "s; userStopped=" + userStopped);
        // Output may still be draining on another thread, so the process object is released without Dispose.
        if (tunnel == exited) tunnel = null;
        if (!ShouldRestart(userStopped, closing, DateTime.Now < noRestartUntil)) return;
        if (RanLongEnough(uptime)) restartFailures = 0;
        var delay = RestartDelaySeconds(restartFailures);
        restartFailures++;
        var reason = lastError.Length == 0 ? "" : " 마지막 오류: " + lastError;
        lastError = "연결이 끊겨 " + delay + "초 뒤 다시 연결합니다. (종료 코드 " + code + ")" + reason;
        TunnelLog.Write("app", "restart scheduled in " + delay + "s; attempt=" + restartFailures);
        restartTimer.Stop();
        restartTimer.Interval = delay * 1000;
        restartTimer.Start();
    }

    private void RestartTick()
    {
        restartTimer.Stop();
        if (!ShouldRestart(userStopped, closing, DateTime.Now < noRestartUntil) || Owned()) return;
        if (FindTunnelClient() != 0) { TunnelLog.Write("app", "restart skipped; another tunnel-client is running"); ShowStatus(Ready()); return; }
        TunnelLog.Write("app", "restarting tunnel; attempt=" + restartFailures);
        StartTunnel(true);
    }

    /// <summary>The bridge and tunnel-client write UTF-8; the console code page would garble Korean text.</summary>
    internal static ProcessStartInfo TunnelStartInfo(string powershell, string script, string baseDir)
    {
        return new ProcessStartInfo(powershell, "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\"")
        {
            WorkingDirectory = baseDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = new System.Text.UTF8Encoding(false),
            StandardErrorEncoding = new System.Text.UTF8Encoding(false)
        };
    }

    private void ShowStatus(bool ready)
    {
        if (closing || IsDisposed) return;
        var owned = Owned();
        var external = !owned && FindTunnelClient() != 0;
        if (!KeepTunnelError(owned, external)) lastError = "";
        connect.Enabled = !owned && !external;
        disconnect.Enabled = owned || external;
        trayConnect.Enabled = connect.Enabled;
        trayDisconnect.Enabled = disconnect.Enabled;
        var localState = ClassifyLocalState(ready, owned || external);
        statusWarning = localState != LocalTunnelState.Stopped;
        if (localState == LocalTunnelState.Running)
        {
            status.Text = external ? "로컬 터널 실행 중 (다른 창)" : "로컬 터널 실행 중";
            status.ForeColor = palette.Warning;
            detail.Text = "원격 인증·연결은 아직 확인되지 않았습니다.\nChatGPT에서 도구를 호출해 연결을 확인하세요.";
        }
        else if (localState == LocalTunnelState.Starting)
        {
            status.Text = external ? "로컬 상태 확인 중 (다른 창)" : "로컬 상태 확인 중…";
            status.ForeColor = palette.Warning;
            detail.Text = "로컬 준비 응답을 받지 못했습니다.\n원격 인증·연결 상태도 확인되지 않았습니다.";
        }
        else
        {
            status.Text = "연결 꺼짐";
            status.ForeColor = palette.Danger;
            detail.Text = lastError.Length == 0 ? "'연결 켜기'를 누르면 다시 시작합니다." : lastError;
        }
        if (lastError.Length != 0 && localState != LocalTunnelState.Stopped)
            detail.Text = "터널 오류: " + lastError;
        trayStatus.Text = status.Text;
        tray.Text = "Connect to Aside - " + status.Text;
    }

    private async Task RefreshStatus()
    {
        if (checking || closing) return;
        checking = true;
        try
        {
            ShowStatus(await Task.Run(() => Ready()));
            RefreshAutoUpdate();
            if (!startupSaving)
            {
                var revision = startupRevision;
                var setting = await Task.Run(() => StartupSettings.Run("status"));
                if (!closing && !startupSaving && revision == startupRevision) { ShowStartup(setting.enabled); startup.Text = "Windows 시작 시 자동 실행"; startup.Enabled = trayStartup.Enabled = setting.supported; }
            }
        }
        catch (Exception e) { startup.Enabled = trayStartup.Enabled = false; startup.Text = "자동 실행 설정 확인 실패"; startup.AccessibleDescription = e.Message; }
        finally { checking = false; }
    }

    /// <summary>Connect to Aside icon at the requested size: embedded resource, then the EXE icon, then the system default.</summary>
    internal static Icon AppIcon(Size size)
    {
        try
        {
            using (var stream = typeof(ConnectionWindow).Assembly.GetManifestResourceStream("ConnectToAside.ico"))
            {
                if (stream != null) return new Icon(stream, size);
            }
            return Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Application;
        }
        catch (Exception)
        {
            return SystemIcons.Application;
        }
    }

    private void StartTunnel(bool automatic = false)
    {
        if (!automatic)
        {
            // A start by the user or at sign-in resets the automatic restart.
            userStopped = false;
            restartFailures = 0;
            restartTimer.Stop();
        }
        if (Owned()) return;
        if (FindTunnelClient() != 0) { ShowStatus(Ready()); return; }
        var baseDir = AppDomain.CurrentDomain.BaseDirectory;
        var script = Path.Combine(baseDir, "secure-tunnel", "run-secure-tunnel.ps1");
        var dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".connect-to-aside");
        if (!File.Exists(script) || !File.Exists(Path.Combine(dataDir, "bin", "tunnel-client.exe")) ||
            !File.Exists(Path.Combine(dataDir, "tunnel-profile.yaml")) || !File.Exists(Path.Combine(dataDir, "tunnel-api-key.dpapi")))
        {
            lastError = "Secure Tunnel 설정이 없습니다. 시작 메뉴에서 'Connect to Aside Secure Tunnel 설정'을 먼저 실행하세요.";
            ShowStatus(false);
            return;
        }
        var powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
        var start = TunnelStartInfo(powershell, script, baseDir);
        var process = new Process { StartInfo = start, EnableRaisingEvents = true };
        tunnel = process;
        process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) { TunnelLog.Write("out", e.Data); };
        process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
        {
            TunnelLog.Write("err", e.Data);
            var text = TunnelErrorText(e.Data);
            if (text != null) lastError = text;
        };
        process.Exited += delegate
        {
            if (closing || !IsHandleCreated) return;
            BeginInvoke(new Action(async delegate { OnTunnelExited(process); await RefreshStatus(); }));
        };
        try
        {
            lastError = "";
            tunnelStartedAt = DateTime.Now;
            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            TunnelLog.Write("app", "tunnel runner started; pid=" + process.Id + "; automatic=" + automatic);
            ShowStatus(false);
        }
        catch (Exception e)
        {
            process.Dispose();
            tunnel = null;
            lastError = "시작 실패: " + e.Message;
            TunnelLog.Write("app", "tunnel runner start failed: " + e.Message);
            ShowStatus(false);
        }
    }

    private void StopTunnel()
    {
        // Mark the stop as intended before the tunnel exits, so the exit handler does not restart it.
        userStopped = true;
        restartTimer.Stop();
        if (!Owned() && FindTunnelClient() == 0) return;
        TunnelLog.Write("app", "tunnel stop requested by user");
        var baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
        var script = Path.Combine(baseDir, "secure-tunnel", "stop-running.ps1");
        var powershell = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
        var start = new ProcessStartInfo(powershell, "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\" -AppDir \"" + baseDir + "\" -PreserveApp");
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        try
        {
            var result = CapturedProcess.Run(start, 30000);
            if (result.TimedOut || result.ExitCode != 0) throw new InvalidOperationException("터널 프로세스가 종료되지 않았습니다.");
            if (tunnel != null && !tunnel.WaitForExit(3000)) throw new InvalidOperationException("터널 실행 스크립트가 종료되지 않았습니다.");
            if (Ready()) throw new InvalidOperationException("터널이 아직 응답 중입니다.");
            lastError = "";
        }
        catch (Exception e) { lastError = "종료 실패: " + e.Message; }
        if (!closing) ShowStatus(Ready());
    }

    private static int FindTunnelClient()
    {
        var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".connect-to-aside", "tunnel-profile.yaml");
        using (var search = new ManagementObjectSearcher("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='tunnel-client.exe'"))
        {
            foreach (ManagementObject process in search.Get())
            {
                using (process)
                {
                    var command = Convert.ToString(process["CommandLine"]);
                    if (command.IndexOf(profile, StringComparison.OrdinalIgnoreCase) >= 0)
                        return Convert.ToInt32(process["ProcessId"]);
                }
            }
        }
        return 0;
    }

    private async Task OpenAdmin()
    {
        if (!admin.Enabled) return;
        admin.Enabled = false;
        var baseDir = AppDomain.CurrentDomain.BaseDirectory;
        var node = Path.Combine(baseDir, "runtime", "node.exe");
        var cli = Path.Combine(baseDir, "app", "dist", "cli.js");
        try
        {
            if (!File.Exists(node) || !File.Exists(cli)) throw new FileNotFoundException("설치된 브리지 파일을 찾을 수 없습니다.");
            var url = await Task.Run(() =>
            {
                var start = new ProcessStartInfo(node, "\"" + cli + "\" admin --print") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
                var result = CapturedProcess.Run(start, 5000);
                return result.TimedOut || result.ExitCode != 0 ? "" : result.Output.Trim();
            });
            Uri target;
            if (!Uri.TryCreate(url, UriKind.Absolute, out target) || target.Scheme != "http" || target.Host != "127.0.0.1" || target.AbsolutePath != "/launch")
                throw new InvalidOperationException("관리 페이지는 Connect to Aside가 첫 도구 요청을 받은 뒤 열 수 있습니다.");
            Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true });
        }
        catch (Exception e) { MessageBox.Show(e.Message, "Connect to Aside"); }
        finally { admin.Enabled = true; }
    }
}
