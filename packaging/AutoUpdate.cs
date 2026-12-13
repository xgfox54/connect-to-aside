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

/// <summary>Automatic update setting and runner. The bundled Node runtime does the network work (GitLab and GitHub need modern TLS).</summary>
internal static class AutoUpdate
{
    private static string DataDir()
    {
        var custom = Environment.GetEnvironmentVariable("CTA_DATA_DIR");
        return String.IsNullOrEmpty(custom) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".connect-to-aside") : custom;
    }

    internal static Dictionary<string, object> ReadState()
    {
        var file = Path.Combine(DataDir(), "auto-update.json");
        try
        {
            var state = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8));
            if (state != null) return state;
            return Problem("설정 파일이 비어 있습니다.");
        }
        catch (FileNotFoundException) { return new Dictionary<string, object>(); } // iron-laws: ignore[IL-301] no file yet means automatic updates were never turned on
        catch (DirectoryNotFoundException) { return new Dictionary<string, object>(); } // iron-laws: ignore[IL-301] no data folder yet means the default (off)
        catch (IOException e) { return Problem(e.Message); } // iron-laws: ignore[IL-305] shown only to the local Windows user in the program window
        catch (UnauthorizedAccessException e) { return Problem(e.Message); } // iron-laws: ignore[IL-305] shown only to the local Windows user in the program window
        catch (ArgumentException e) { return Problem(e.Message); } // iron-laws: ignore[IL-305] shown only to the local Windows user in the program window
        catch (InvalidOperationException e) { return Problem(e.Message); } // iron-laws: ignore[IL-305] shown only to the local Windows user in the program window
    }

    /// <summary>A damaged or unreadable settings file is shown to the user instead of looking like "off".</summary>
    private static Dictionary<string, object> Problem(string message)
    {
        var state = new Dictionary<string, object>();
        state["problem"] = message;
        return state;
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
        if (command == "install")
        {
            var runtimeDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ConnectToAsideUpdateRuntime");
            Directory.CreateDirectory(runtimeDir);
            var updateNode = Path.Combine(runtimeDir, "node.exe");
            File.Copy(node, updateNode, true);
            node = updateNode;
        }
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
                if (command == "install") throw new InvalidOperationException("업데이트가 아직 진행 중입니다. 완료될 때까지 새 작업 접수를 기다립니다.");
                try { process.Kill(); }
                catch (InvalidOperationException) { } // iron-laws: ignore[IL-301] the process already exited between the timeout and Kill
                throw new InvalidOperationException("자동 업데이트 작업이 너무 오래 걸려 중단했습니다.");
            }
            if (process.ExitCode != 0)
                throw new InvalidOperationException("자동 업데이트 설정을 처리하지 못했습니다. " + error.Result.Trim());
            return output.Result.Trim();
        }
    }
}
