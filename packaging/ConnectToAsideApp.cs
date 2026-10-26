using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Management;
using System.Net;
using System.Runtime.InteropServices;
using System.Security;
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
        using (var process = Process.Start(start))
        {
            process.StandardOutput.ReadToEnd();
            process.StandardError.ReadToEnd();
            if (!process.WaitForExit(15000)) { try { process.Kill(); } catch (InvalidOperationException) { } return -1; } // iron-laws: ignore[IL-301] already exited
            return process.ExitCode;
        }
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

internal sealed class ConnectionWindow : Form
{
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
    private readonly CheckBox startup = new CheckBox();
    private readonly ToolStripMenuItem trayStartup = new ToolStripMenuItem("Windows 시작 시 자동 실행");
    private readonly CheckBox autoUpdate = new CheckBox();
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

    internal ConnectionWindow(bool startHidden = false)
    {
        this.startHidden = startHidden;
        Text = "Connect to Aside";
        ClientSize = new Size(510, 400);
        MinimumSize = new Size(510, 440);
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Malgun Gothic", 10F);
        BackColor = Color.FromArgb(246, 248, 250);
        AutoScaleMode = AutoScaleMode.Dpi;
        Icon = AppIcon(SystemInformation.IconSize);

        var title = new Label { Text = "Connect to Aside", Font = new Font(Font.FontFamily, 16F, FontStyle.Bold), Location = new Point(24, 20), Size = new Size(450, 34) };
        status.Location = new Point(24, 67);
        status.Size = new Size(450, 30);
        status.Font = new Font(Font.FontFamily, 12F, FontStyle.Bold);
        detail.Location = new Point(24, 103);
        detail.Size = new Size(460, 54);
        detail.ForeColor = Color.FromArgb(80, 96, 111);

        connect.Text = "연결 켜기";
        connect.SetBounds(24, 170, 130, 40);
        connect.Click += delegate { StartTunnel(); };
        disconnect.Text = "연결 끄기";
        disconnect.SetBounds(165, 170, 130, 40);
        disconnect.Click += delegate { StopTunnel(); };
        admin.Text = "관리 페이지 열기";
        admin.SetBounds(306, 170, 178, 40);
        admin.Click += async delegate { await OpenAdmin(); };
        startup.Text = "Windows 시작 시 자동 실행";
        startup.SetBounds(24, 228, 450, 28);
        startup.Enabled = false;
        startup.CheckedChanged += async delegate { if (!updatingStartup) await SaveStartup(startup.Checked); };
        var startupHelp = new Label { Text = "Windows에 로그인하면 연결을 켭니다.\n창은 오른쪽 아래 아이콘으로 숨겨집니다.", Location = new Point(24, 265), Size = new Size(460, 44), ForeColor = detail.ForeColor };
        autoUpdate.Text = "새 버전 자동 업데이트";
        autoUpdate.SetBounds(24, 312, 450, 28);
        autoUpdate.Enabled = false;
        autoUpdate.CheckedChanged += async delegate { if (!updatingAutoUpdate) await SaveAutoUpdate(autoUpdate.Checked); };
        autoUpdateHelp.Text = "GitLab에 새 버전이 나오면 받아서 설치합니다.\n작업 중이면 끝난 뒤 설치합니다.";
        autoUpdateHelp.Location = new Point(24, 349);
        autoUpdateHelp.Size = new Size(460, 44);
        autoUpdateHelp.ForeColor = detail.ForeColor;
        Controls.AddRange(new Control[] { title, status, detail, connect, disconnect, admin, startup, startupHelp, autoUpdate, autoUpdateHelp });

        tray.Icon = AppIcon(SystemInformation.SmallIconSize);
        tray.Text = "Connect to Aside";
        tray.Visible = true;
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
        updateTimer.Start();
        Shown += delegate { timer.Start(); StartTunnel(); };
        Resize += delegate { if (WindowState == FormWindowState.Minimized) HideToTray(); };
        FormClosing += delegate(object sender, FormClosingEventArgs e)
        {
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
        autoUpdateHelp.Text = "GitLab에 새 버전이 나오면 받아서 설치합니다.\n" + line;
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

    private void ShowStatus(bool ready)
    {
        if (closing || IsDisposed) return;
        var owned = Owned();
        var external = !owned && FindTunnelClient() != 0;
        connect.Enabled = !owned && !external;
        disconnect.Enabled = owned || external;
        trayConnect.Enabled = connect.Enabled;
        trayDisconnect.Enabled = disconnect.Enabled;
        var localState = ClassifyLocalState(ready, owned || external);
        if (localState == LocalTunnelState.Running)
        {
            status.Text = external ? "로컬 터널 실행 중 (다른 창)" : "로컬 터널 실행 중";
            status.ForeColor = Color.FromArgb(150, 91, 0);
            detail.Text = "원격 인증·연결은 아직 확인되지 않았습니다.\nChatGPT에서 도구를 호출해 연결을 확인하세요.";
        }
        else if (localState == LocalTunnelState.Starting)
        {
            status.Text = external ? "로컬 상태 확인 중 (다른 창)" : "로컬 상태 확인 중…";
            status.ForeColor = Color.FromArgb(150, 91, 0);
            detail.Text = "로컬 준비 응답을 받지 못했습니다.\n원격 인증·연결 상태도 확인되지 않았습니다.";
        }
        else
        {
            status.Text = "연결 꺼짐";
            status.ForeColor = Color.FromArgb(146, 46, 46);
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

    private void StartTunnel()
    {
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
        var start = new ProcessStartInfo(powershell, "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\"");
        start.WorkingDirectory = baseDir;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        tunnel = new Process { StartInfo = start, EnableRaisingEvents = true };
        tunnel.OutputDataReceived += delegate { };
        tunnel.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) { if (!String.IsNullOrWhiteSpace(e.Data)) lastError = e.Data; };
        tunnel.Exited += delegate { if (!closing && IsHandleCreated) BeginInvoke(new Action(async delegate { await RefreshStatus(); })); };
        try
        {
            lastError = "";
            tunnel.Start();
            tunnel.BeginOutputReadLine();
            tunnel.BeginErrorReadLine();
            ShowStatus(false);
        }
        catch (Exception e)
        {
            tunnel.Dispose();
            tunnel = null;
            lastError = "시작 실패: " + e.Message;
            ShowStatus(false);
        }
    }

    private void StopTunnel()
    {
        if (!Owned() && FindTunnelClient() == 0) return;
        int pid;
        try { pid = Owned() ? tunnel.Id : FindTunnelClient(); }
        catch (Exception e) { lastError = "연결 프로세스 확인 실패: " + e.Message; ShowStatus(Ready()); return; }
        if (pid == 0)
        {
            lastError = "이 PC의 Secure Tunnel 프로세스를 찾지 못했습니다.";
            ShowStatus(Ready());
            return;
        }
        var start = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "taskkill.exe"), "/PID " + pid + " /T /F");
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        try
        {
            using (var killer = Process.Start(start))
            {
                killer.StandardOutput.ReadToEnd();
                var error = killer.StandardError.ReadToEnd();
                if (!killer.WaitForExit(5000) || killer.ExitCode != 0) throw new InvalidOperationException(error.Length == 0 ? "터널 프로세스가 종료되지 않았습니다." : error);
            }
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
                using (var process = Process.Start(start))
                {
                    var output = process.StandardOutput.ReadToEnd().Trim();
                    process.StandardError.ReadToEnd();
                    if (!process.WaitForExit(5000) || process.ExitCode != 0) return "";
                    return output;
                }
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
