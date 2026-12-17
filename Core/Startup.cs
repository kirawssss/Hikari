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
}
