// TaskdeskSetup.exe: the Windows download. A small starter around Squirrel's Setup.exe (embedded as the resource
// SquirrelSetup.exe; scripts/build-desktop.mjs --installer builds and signs both). Squirrel's own Setup.exe, started
// while Taskdesk is installed, ends the running app, deletes %LOCALAPPDATA%\taskdesk and installs again ("burning it to
// the ground", Squirrel.Windows src/Update/Program.cs Install); two of them at once delete each other's files and end
// with "Installation has failed". This starter decides first:
//
//   - Another Taskdesk setup runs (a named mutex of this Windows sign-in): "Taskdesk is already being installed"
//     (with --silent: wait until it is done, then go on below).
//   - Taskdesk is installed (Update.exe and an app-<version>\Taskdesk.exe): no new install. The installed app starts
//     (or comes to the front) with --update-now: it looks for a newer version and installs it (electron/main.cjs).
//     The starter never ends without a word: it says Taskdesk is already installed and starts now, and when no
//     Taskdesk.exe of the install runs after a few seconds (a broken install), it offers to install it anew.
//     With --silent (winget, scripted installs): nothing to do when the installed version is this one or newer; an
//     older one is updated by Squirrel's setup as before.
//   - Else: Squirrel's setup installs Taskdesk, with the same arguments.
//
// Built with the .NET Framework's csc.exe (Squirrel needs .NET Framework 4.6.2 anyway). No third-party code.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

static class TaskdeskSetup
{
    const string AppFolder = "taskdesk"; // Squirrel's package id: %LOCALAPPDATA%\taskdesk
    const string Exe = "Taskdesk.exe";

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int MessageBoxW(IntPtr hWnd, string text, string caption, uint type);
    const uint MB_ICONINFORMATION = 0x40;
    const uint MB_SETFOREGROUND = 0x10000;
    const uint MB_YESNO = 0x4;
    const uint MB_ICONWARNING = 0x30;
    const int IDYES = 6;

    static bool German()
    {
        return CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "de";
    }

    static void Tell(string de, string en)
    {
        MessageBoxW(IntPtr.Zero, German() ? de : en, "Taskdesk", MB_ICONINFORMATION | MB_SETFOREGROUND);
    }

    static bool Ask(string de, string en)
    {
        return MessageBoxW(IntPtr.Zero, German() ? de : en, "Taskdesk", MB_YESNO | MB_ICONWARNING | MB_SETFOREGROUND) == IDYES;
    }

    /// <summary>A Taskdesk.exe out of this install folder runs (the app itself, or the one a second start went to).</summary>
    static bool AppRuns(string root)
    {
        string prefix = Path.GetFullPath(root).TrimEnd('\\') + "\\";
        foreach (Process p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Exe)))
        {
            try
            {
                string file = p.MainModule.FileName;
                if (file.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return true;
            }
            catch (Exception) { return true; } // path not readable: better "it runs" than a needless new install
            finally { p.Dispose(); }
        }
        return false;
    }

    /// <summary>Waits up to `seconds` for a Taskdesk.exe of the install to run.</summary>
    static bool WaitForApp(string root, int seconds)
    {
        for (int i = 0; i < seconds * 2; i++)
        {
            if (AppRuns(root)) return true;
            Thread.Sleep(500);
        }
        return false;
    }

    [STAThread]
    static int Main(string[] args)
    {
        bool silent = args.Any(a => a == "--silent" || a == "-s");
        bool owned;
        // Local\: one per Windows sign-in, like the install (per person, no admin).
        using (var mutex = new Mutex(true, @"Local\Taskdesk.Setup", out owned))
        {
            if (!owned)
            {
                if (!silent)
                {
                    Tell("Taskdesk wird gerade schon installiert. Warte kurz, das andere Setup-Fenster macht es fertig.",
                         "Taskdesk is already being installed. Give it a moment: the other setup finishes it.");
                    return 0;
                }
                try
                {
                    if (!mutex.WaitOne(TimeSpan.FromMinutes(15))) return 1;
                }
                catch (AbandonedMutexException) { } // the other setup ended without releasing it: ours now
            }
            try
            {
                return Run(args, silent);
            }
            finally
            {
                mutex.ReleaseMutex();
            }
        }
    }

    static int Run(string[] args, bool silent)
    {
        string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), AppFolder);
        string update = Path.Combine(root, "Update.exe");
        Version installed = InstalledVersion(root);
        Version ours = Version.Parse(SetupInfo.Version);

        if (installed != null && File.Exists(update))
        {
            if (silent)
            {
                if (installed >= ours) return 0;
                return RunSquirrel(args);
            }
            // The installed app (or the running one, which gets this start as its second instance) looks for a newer
            // version at once and shows it in its window.
            // Never end without a word: say what happens, and offer a new install when the installed app does not come up.
            bool started = false;
            try
            {
                var psi = new ProcessStartInfo(update, "--processStart \"" + Exe + "\" --process-start-args \"--update-now\"");
                psi.UseShellExecute = false;
                Process.Start(psi);
                started = WaitForApp(root, 20);
            }
            catch (Exception) { }
            if (started)
            {
                Tell("Taskdesk ist schon installiert (Version " + installed + ") und startet jetzt. Es sucht dabei selbst nach einer neueren Version.",
                     "Taskdesk is already installed (version " + installed + ") and starts now. It looks for a newer version by itself.");
                return 0;
            }
            if (Ask("Taskdesk ist installiert (Version " + installed + "), startet aber nicht. Neu installieren? Deine Einstellungen bleiben.",
                    "Taskdesk is installed (version " + installed + ") but does not start. Install it anew? Your settings stay."))
                return RunSquirrel(args);
            return 0;
        }
        return RunSquirrel(args);
    }

    /// <summary>The newest app-&lt;version&gt;\Taskdesk.exe under the install folder, else null.</summary>
    static Version InstalledVersion(string root)
    {
        if (!Directory.Exists(root)) return null;
        Version best = null;
        foreach (string dir in Directory.GetDirectories(root, "app-*"))
        {
            Version v;
            string name = Path.GetFileName(dir).Substring("app-".Length);
            int dash = name.IndexOf('-'); // a prerelease suffix: compare the numbers
            if (dash >= 0) name = name.Substring(0, dash);
            if (!Version.TryParse(name, out v)) continue;
            if (!File.Exists(Path.Combine(dir, Exe))) continue;
            if (best == null || v > best) best = v;
        }
        return best;
    }

    /// <summary>Squirrel's Setup.exe out of this file into a folder of its own, run with our arguments.</summary>
    static int RunSquirrel(string[] args)
    {
        string dir = Path.Combine(Path.GetTempPath(), "TaskdeskSetup-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        string setup = Path.Combine(dir, "TaskdeskSetup.exe");
        try
        {
            using (Stream src = Assembly.GetExecutingAssembly().GetManifestResourceStream("SquirrelSetup.exe"))
            using (FileStream dst = File.Create(setup))
            {
                src.CopyTo(dst);
            }
            var psi = new ProcessStartInfo(setup, string.Join(" ", args.Select(Quote)));
            psi.UseShellExecute = false;
            using (Process p = Process.Start(psi))
            {
                p.WaitForExit();
                return p.ExitCode;
            }
        }
        catch (Exception e)
        {
            Tell("Taskdesk konnte nicht installiert werden: " + e.Message, "Taskdesk could not be installed: " + e.Message);
            return 1;
        }
        finally
        {
            try { Directory.Delete(dir, true); } catch (Exception) { } // a setup that restarted itself still runs from it
        }
    }

    static string Quote(string a)
    {
        if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return a;
        return "\"" + a.Replace("\"", "\\\"") + "\"";
    }
}
