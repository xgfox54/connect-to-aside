using System;
using System.Diagnostics;
using System.Reflection;
using System.Windows.Forms;

internal static class TrayStatusTests
{
    private static object Field(ConnectionWindow window, string name)
    {
        return typeof(ConnectionWindow).GetField(name, BindingFlags.Instance | BindingFlags.NonPublic).GetValue(window);
    }

    [STAThread]
    private static int Main()
    {
        if (ConnectionWindow.ClassifyLocalState(true, true) != LocalTunnelState.Running) return 1;
        if (ConnectionWindow.ClassifyLocalState(false, true) != LocalTunnelState.Starting) return 2;
        if (ConnectionWindow.ClassifyLocalState(true, false) != LocalTunnelState.Stopped) return 3;
        if (ConnectionWindow.ClassifyLocalState(false, false) != LocalTunnelState.Stopped) return 4;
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
