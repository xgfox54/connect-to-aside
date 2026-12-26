using System;
using System.Diagnostics;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

internal static class TrayStatusTests
{
    private static object Field(ConnectionWindow window, string name)
    {
        return typeof(ConnectionWindow).GetField(name, BindingFlags.Instance | BindingFlags.NonPublic).GetValue(window);
    }

    private static int Fixture(string mode)
    {
        if (mode == "hang" || mode == "hold") { Thread.Sleep(2500); return 0; }
        if (mode == "fill")
        {
            Console.Error.Write(new string('e', 256 * 1024));
            Console.Out.Write(new string('o', 256 * 1024));
            return 0;
        }
        if (mode == "inherit")
        {
            using (var child = Process.Start(new ProcessStartInfo(Assembly.GetExecutingAssembly().Location, "--fixture hold") { UseShellExecute = false, CreateNoWindow = true })) { }
            return 0;
        }
        Console.Write("fixture output");
        Console.Error.Write("fixture error");
        return 7;
    }

    private static CapturedProcessResult Capture(string mode, int timeout)
    {
        return CapturedProcess.Run(new ProcessStartInfo(Assembly.GetExecutingAssembly().Location, "--fixture " + mode)
        {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true
        }, timeout);
    }

    private static int CheckCapturedProcesses()
    {
        var elapsed = Stopwatch.StartNew();
        var hanging = Capture("hang", 300);
        if (!hanging.TimedOut || elapsed.ElapsedMilliseconds > 1500)
        {
            Console.WriteLine("FAIL: hanging fixture exceeded 300 ms deadline; elapsed=" + elapsed.ElapsedMilliseconds + "; timedOut=" + hanging.TimedOut);
            return 20;
        }
        Console.WriteLine("PASS: hanging fixture returned within deadline allowance");
        elapsed.Restart();
        var inherited = Capture("inherit", 300);
        if (!inherited.TimedOut || elapsed.ElapsedMilliseconds > 1500) return 21;
        Console.WriteLine("PASS: inherited output streams did not extend deadline");
        var filled = Capture("fill", 3000);
        if (filled.TimedOut || filled.ExitCode != 0 || filled.Output.Length != 256 * 1024 || filled.Error.Length != 256 * 1024) return 22;
        Console.WriteLine("PASS: stdout and stderr were drained concurrently");
        var success = Capture("success", 3000);
        if (success.TimedOut || success.ExitCode != 7 || success.Output != "fixture output" || success.Error != "fixture error") return 23;
        Console.WriteLine("PASS: completed fixture preserved exit code and output");
        return 0;
    }

    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length == 2 && args[0] == "--fixture") return Fixture(args[1]);
        var processResult = CheckCapturedProcesses();
        if (processResult != 0) return processResult;
        if (ConnectionWindow.ClassifyLocalState(true, true) != LocalTunnelState.Running) return 1;
        if (ConnectionWindow.ClassifyLocalState(false, true) != LocalTunnelState.Starting) return 2;
        if (ConnectionWindow.ClassifyLocalState(true, false) != LocalTunnelState.Stopped) return 3;
        if (ConnectionWindow.ClassifyLocalState(false, false) != LocalTunnelState.Stopped) return 4;
        if (!ConnectionWindow.KeepTunnelError(true, false) || !ConnectionWindow.KeepTunnelError(false, false) || ConnectionWindow.KeepTunnelError(false, true)) return 10;
        if (ConnectionWindow.TunnelErrorText("Connect to Aside stdio 모드 실행 중") != null) return 11;
        var lease = ConnectionWindow.TunnelErrorText("오류: Another bridge process or update owns this data directory, or its lock is unavailable.");
        if (lease == null || !lease.StartsWith("이전 연결 프로세스")) return 12;
        if (ConnectionWindow.TunnelErrorText("오류: 인증 실패") != "인증 실패") return 13;
        var startInfo = ConnectionWindow.TunnelStartInfo("powershell.exe", "run.ps1", ".");
        if (startInfo.StandardErrorEncoding.WebName != "utf-8" || startInfo.StandardOutputEncoding.WebName != "utf-8") return 14;
        Console.WriteLine("PASS: stale external-tunnel error cleared; start notice ignored; lease error explained; UTF-8 tunnel output");
        if (ConnectionWindow.RestartDelaySeconds(0) != 5 || ConnectionWindow.RestartDelaySeconds(1) != 15 || ConnectionWindow.RestartDelaySeconds(2) != 30 ||
            ConnectionWindow.RestartDelaySeconds(3) != 60 || ConnectionWindow.RestartDelaySeconds(4) != 300 || ConnectionWindow.RestartDelaySeconds(40) != 300 || ConnectionWindow.RestartDelaySeconds(-1) != 5) return 30;
        if (ConnectionWindow.RanLongEnough(TimeSpan.FromSeconds(299)) || !ConnectionWindow.RanLongEnough(TimeSpan.FromMinutes(5))) return 31;
        if (!ConnectionWindow.ShouldRestart(false, false, false) || ConnectionWindow.ShouldRestart(true, false, false) ||
            ConnectionWindow.ShouldRestart(false, true, false) || ConnectionWindow.ShouldRestart(false, false, true)) return 32;
        var redacted = TunnelLog.Redact("level=INFO api_key=abc123secret token: \"tok-value\" Authorization: Bearer eyJhbGciOi.payload key sk-proj-ABCDEFGHIJKLMNOPQRST tunnel_id=tunnel_1");
        if (redacted.Contains("abc123secret") || redacted.Contains("tok-value") || redacted.Contains("eyJhbGciOi") || redacted.Contains("ABCDEFGHIJKLMNOPQRST") || !redacted.Contains("tunnel_id=tunnel_1") || !redacted.Contains("level=INFO")) { Console.WriteLine("FAIL: " + redacted); return 33; }
        Console.WriteLine("PASS: automatic restart delays 5/15/30/60/300 s; user stop, closing and update suppress restart; tunnel log hides keys, tokens and bearer values");
        using (var window = new ConnectionWindow())
        using (var currentProcess = Process.GetCurrentProcess())
        {
            typeof(ConnectionWindow).GetField("tunnel", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(window, currentProcess);
            var show = typeof(ConnectionWindow).GetMethod("ShowStatus", BindingFlags.Instance | BindingFlags.NonPublic);
            try
            {
                show.Invoke(window, new object[] { true });
                if (!((Label)Field(window, "status")).Text.StartsWith("로컬 터널")) return 5;
                if (!((Label)Field(window, "detail")).Text.Contains("확인되지 않았습니다")) return 6;
                if (((Button)Field(window, "connect")).Enabled || !((Button)Field(window, "disconnect")).Enabled) return 7;
                show.Invoke(window, new object[] { false });
                if (!((Label)Field(window, "status")).Text.StartsWith("로컬 상태")) return 8;
                typeof(ConnectionWindow).GetField("lastError", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(window, "fixture authentication error");
                show.Invoke(window, new object[] { true });
                if (!((Label)Field(window, "detail")).Text.Contains("fixture authentication error")) return 9;
            }
            finally { ((NotifyIcon)Field(window, "tray")).Dispose(); }
        }
        Console.WriteLine("PASS: four local classifications; ready, starting, error UI; connection controls remain available");
        return 0;
    }
}
