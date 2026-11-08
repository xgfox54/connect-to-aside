using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

internal static class RenderDesign
{
    [STAThread]
    private static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Directory.CreateDirectory(args[0]);
        foreach (var theme in new[] { "light", "dark" })
        foreach (var size in new[] { "default", "minimum", "scaled" })
        {
            using (var window = new ConnectionWindow(false, true))
            {
                var type = typeof(ConnectionWindow);
                var flags = BindingFlags.Instance | BindingFlags.NonPublic;
                var apply = type.GetMethod("ApplyTheme", flags);
                if (apply != null) apply.Invoke(window, new object[] { theme == "dark" });
                ((Label)type.GetField("status", flags).GetValue(window)).Text = "연결 꺼짐";
                ((Label)type.GetField("detail", flags).GetValue(window)).Text = "연결 켜기를 누르면 ChatGPT 연결을 준비합니다.";
                window.StartPosition = FormStartPosition.Manual;
                window.Location = new Point(-20000, -20000);
                window.ShowInTaskbar = false;
                window.Show();
                Application.DoEvents();
                window.PerformLayout();
                if (size == "minimum") window.Size = window.MinimumSize;
                if (size == "scaled") window.Scale(new SizeF(1.5f, 1.5f));
                Application.DoEvents();
                if (apply != null)
                {
                    var appearance = (Button)type.GetField("appearance", flags).GetValue(window);
                    var previous = window.BackColor;
                    appearance.PerformClick();
                    if (window.BackColor == previous) throw new Exception("Theme control did not change the palette.");
                    appearance.PerformClick();
                    if (!appearance.Focus()) throw new Exception("Theme control could not receive keyboard focus.");
                    var connect = (Button)type.GetField("connect", flags).GetValue(window);
                    if (Contrast(connect.ForeColor, connect.FlatAppearance.MouseOverBackColor) < 4.5 || Contrast(connect.ForeColor, connect.FlatAppearance.MouseDownBackColor) < 4.5)
                        throw new Exception("Primary button interaction contrast is too low.");
                }
                using (var bitmap = new Bitmap(window.Width, window.Height))
                {
                    window.DrawToBitmap(bitmap, new Rectangle(Point.Empty, bitmap.Size));
                    bitmap.Save(Path.Combine(args[0], "native-" + theme + "-" + args[1] + (size == "default" ? "" : "-" + size) + ".png"));
                }
                ((NotifyIcon)type.GetField("tray", flags).GetValue(window)).Dispose();
            }
        }
        Console.WriteLine("PASS: isolated native controls rendered without starting a tunnel");
    }

    private static double Luminance(Color color)
    {
        double result = 0;
        var channels = new[] { color.R, color.G, color.B };
        var weights = new[] { 0.2126, 0.7152, 0.0722 };
        for (int i = 0; i < 3; i++)
        {
            double value = channels[i] / 255.0;
            result += (value <= 0.04045 ? value / 12.92 : Math.Pow((value + 0.055) / 1.055, 2.4)) * weights[i];
        }
        return result;
    }

    private static double Contrast(Color a, Color b)
    {
        double first = Luminance(a), second = Luminance(b);
        return (Math.Max(first, second) + 0.05) / (Math.Min(first, second) + 0.05);
    }
}
