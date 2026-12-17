using System;
using System.Diagnostics;

namespace Hikari.Core;

/// <summary>Detects a fullscreen app/game in the foreground. Returns the monitor it occupies, or null.</summary>
internal static class GameModeWatcher
{
    private static readonly uint OwnPid = (uint)Environment.ProcessId;

    public static string? FullscreenMonitor()
    {
        // QUNS_BUSY (2), QUNS_RUNNING_D3D_FULL_SCREEN (3), QUNS_PRESENTATION_MODE (4)
        bool shellSaysFullscreen = Native.SHQueryUserNotificationState(out int state) == 0 && state is 2 or 3 or 4;

        var fg = Native.GetForegroundWindow();
        if (fg == IntPtr.Zero) return null;
        Native.GetWindowThreadProcessId(fg, out var pid);
        if (pid == OwnPid) return null;

        var cls = Native.ClassName(fg);
        if (cls is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd" or "XamlExplorerHostIslandWindow"
            or "Windows.UI.Core.CoreWindow" or "TopLevelWindowForOverflowXamlIsland")
            return null;
        if (fg == Native.GetShellWindow()) return null;

        var mon = Native.MonitorFromWindow(fg, 2 /*MONITOR_DEFAULTTONEAREST*/);
        var info = new Native.MONITORINFO { cbSize = System.Runtime.InteropServices.Marshal.SizeOf<Native.MONITORINFO>() };
        if (!Native.GetMonitorInfo(mon, ref info)) return null;
        if (!Native.GetWindowRect(fg, out var r)) return null;

        var m = info.rcMonitor;
        bool exclusive = shellSaysFullscreen && state == 3;
        bool covers = r.Left <= m.Left && r.Top <= m.Top && r.Right >= m.Right && r.Bottom >= m.Bottom;
        // A maximised window (browser, Discord…) overhangs the screen by its border: that is not a game.
        // Borderless fullscreen games are plain popups sized exactly to the monitor, and never "zoomed" with a caption.
        long style = Native.GetWindowLong(fg, Native.GWL_STYLE);
        bool maximizedWindow = Native.IsZoomed(fg) || (style & Native.WS_CAPTION) == Native.WS_CAPTION;
        if (!exclusive && (!covers || maximizedWindow)) return null;

        foreach (var s in System.Windows.Forms.Screen.AllScreens)
            if (s.Bounds.Left == m.Left && s.Bounds.Top == m.Top) return s.DeviceName;
        return System.Windows.Forms.Screen.PrimaryScreen?.DeviceName;
    }
}
