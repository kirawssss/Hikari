using System;
using Microsoft.Win32;

namespace Hikari.Core;

internal static class Startup
{
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    public static void Set(bool enabled)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKey, writable: true) ?? Registry.CurrentUser.CreateSubKey(RunKey);
            if (enabled) key.SetValue("Hikari", $"\"{Environment.ProcessPath}\" --background");
            else key.DeleteValue("Hikari", false);
        }
        catch (Exception e) { Paths.Log("Startup: " + e.Message); }
    }

    /// <summary>
    /// Puts a "Hikari" shortcut in the Start menu so Windows search finds the app (not just its folder).
    /// Created once; if the user deletes it, it stays deleted. If it points to an exe that no longer exists
    /// (folder moved), it is repointed here. A shortcut to another existing copy is left alone.
    /// </summary>
    public static void EnsureShortcut() => EnsureShortcut(
        Environment.ProcessPath,
        System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Hikari.lnk"),
        System.IO.Path.Combine(Paths.Local, "shortcut.done"));

    internal static void EnsureShortcut(string? exe, string lnk, string done)
    {
        try
        {
            if (string.IsNullOrEmpty(exe)) return;
            var type = Type.GetTypeFromProgID("WScript.Shell");
            if (type == null) return;
            dynamic shell = Activator.CreateInstance(type)!;
            try
            {
                if (System.IO.File.Exists(lnk))
                {
                    dynamic cur = shell.CreateShortcut(lnk);
                    string target = cur.TargetPath;
                    if (string.Equals(target, exe, StringComparison.OrdinalIgnoreCase) || System.IO.File.Exists(target)) return;
                }
                else if (System.IO.File.Exists(done)) return; // the user removed it on purpose
                dynamic s = shell.CreateShortcut(lnk);
                s.TargetPath = exe;
                s.WorkingDirectory = System.IO.Path.GetDirectoryName(exe);
                s.IconLocation = exe + ",0";
                s.Description = "Hikari - fonds d'écran animés";
                s.Save();
                System.IO.File.WriteAllText(done, exe);
            }
            finally { System.Runtime.InteropServices.Marshal.FinalReleaseComObject(shell); }
        }
        catch (Exception e) { Paths.Log("Shortcut: " + e.Message); }
    }
}
