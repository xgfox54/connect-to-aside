using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

internal sealed class UpdateOutcome
{
    public string result { get; set; }
    public string latestVersion { get; set; }
    public string detail { get; set; }
}

/// <summary>Automatic update setting and runner. The bundled Node runtime does the network work (GitLab needs TLS 1.3).</summary>
internal static class AutoUpdate
{
    private static string DataDir()
    {
        var custom = Environment.GetEnvironmentVariable("CTA_DATA_DIR");
        return String.IsNullOrEmpty(custom) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".connect-to-aside") : custom;
    }

    internal static Dictionary<string, object> ReadState()
    {
        try
        {
            var file = Path.Combine(DataDir(), "auto-update.json");
            if (File.Exists(file))
            {
                var state = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8));
                if (state != null) return state;
            }
        }
        catch (Exception) { }
        return new Dictionary<string, object>();
    }

    internal static bool Enabled(Dictionary<string, object> state)
    {
        object value;
        return state.TryGetValue("enabled", out value) && value is bool && (bool)value;
    }

    internal static string Text(Dictionary<string, object> state, string key)
    {
        object value;
        return state.TryGetValue(key, out value) && value != null ? value.ToString() : "";
    }

    internal static void SetEnabled(bool enabled)
    {
        Run(enabled ? "on" : "off", 15000);
    }

    internal static UpdateOutcome Install()
    {
        return new JavaScriptSerializer().Deserialize<UpdateOutcome>(Run("install", 20 * 60 * 1000));
    }

    private static string Run(string command, int timeoutMs)
    {
        var appDir = AppDomain.CurrentDomain.BaseDirectory;
        var node = Path.Combine(appDir, "runtime", "node.exe");
        var cli = Path.Combine(appDir, "app", "dist", "cli.js");
        var start = new ProcessStartInfo(node, "\"" + cli + "\" update " + command)
        {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = appDir,
            RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        using (var process = Process.Start(start))
        {
            var output = process.StandardOutput.ReadToEndAsync();
            var error = process.StandardError.ReadToEndAsync();
            if (!process.WaitForExit(timeoutMs))
            {
                try { process.Kill(); } catch (Exception) { }
                throw new InvalidOperationException("자동 업데이트 작업이 너무 오래 걸려 중단했습니다.");
            }
            if (process.ExitCode != 0)
                throw new InvalidOperationException("자동 업데이트 설정을 처리하지 못했습니다. " + error.Result.Trim());
            return output.Result.Trim();
        }
    }
}
