using System;
using System.Diagnostics;
using System.IO;
using System.Web.Script.Serialization;

internal sealed class StartupState
{
    public bool supported { get; set; }
    public bool enabled { get; set; }
}

internal static class StartupSettings
{
    internal static StartupState Run(string mode)
    {
        var appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
        var script = Path.Combine(appDir, "secure-tunnel", "startup-settings.ps1");
        var powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell", "v1.0", "powershell.exe");
        var start = new ProcessStartInfo(powershell, "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\" -Mode " + mode + " -AppDir \"" + appDir + "\"")
        {
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        using (var process = Process.Start(start))
        {
            var outputTask = process.StandardOutput.ReadToEndAsync();
            var errorTask = process.StandardError.ReadToEndAsync();
            if (!process.WaitForExit(10000))
            {
                process.Kill();
                throw new InvalidOperationException("Windows 자동 실행 설정에 시간이 너무 오래 걸립니다. 다시 시도하세요.");
            }
            if (process.ExitCode != 0)
                throw new InvalidOperationException("Windows 자동 실행 설정을 저장하지 못했습니다. 설치 폴더와 Windows 사용자 권한을 확인하세요.");
            return new JavaScriptSerializer().Deserialize<StartupState>(outputTask.Result.Trim());
        }
    }
}
