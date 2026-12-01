using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

class KubikLauncher
{
    [STAThread]
    static void Main(string[] args)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string exe = Path.Combine(dir, "Kubik3D-app.exe");
        if (!File.Exists(exe))
        {
            MessageBox.Show(
                "Не найден файл Kubik3D-app.exe.\nРаспакуйте архив целиком, не перемещая отдельные файлы.",
                "Кубик3D",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            return;
        }

        StringBuilder arguments = new StringBuilder("--no-sandbox");
        foreach (string arg in args)
        {
            arguments.Append(' ');
            arguments.Append('"').Append(arg.Replace("\"", "\\\"")).Append('"');
        }

        ProcessStartInfo info = new ProcessStartInfo(exe, arguments.ToString());
        info.WorkingDirectory = dir;
        info.UseShellExecute = false;
        Process.Start(info);
    }
}
