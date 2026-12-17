using System;

namespace Hikari.Core;

/// <summary>
/// Places windows behind the desktop icons.
/// Classic layout (Win10 / Win11 &lt; 24H2): a WorkerW sibling sits behind the WorkerW that holds SHELLDLL_DefView.
/// New layout (Win11 24H2+): Progman holds SHELLDLL_DefView and a WorkerW; the wallpaper goes into Progman,
/// right below SHELLDLL_DefView in z-order.
/// </summary>
internal static class DesktopHost
{
    public static IntPtr Parent { get; private set; }
    public static IntPtr DefView { get; private set; }
    public static bool RaisedDesktop { get; private set; }

    public static bool Locate()
    {
        var progman = Native.FindWindow("Progman", null);
        if (progman == IntPtr.Zero) return false;

        // Ask Progman to spawn the WorkerW that lives behind the icons.
        Native.SendMessageTimeout(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, Native.SMTO_NORMAL, 1000, out _);
        Native.SendMessageTimeout(progman, 0x052C, new IntPtr(0xD), new IntPtr(0x1), Native.SMTO_NORMAL, 1000, out _);

        var defView = Native.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        var childWorker = Native.FindWindowEx(progman, IntPtr.Zero, "WorkerW", null);
        if (defView != IntPtr.Zero && childWorker != IntPtr.Zero)
        {
            RaisedDesktop = true;
            Parent = progman;
            DefView = defView;
            return true;
        }

        IntPtr workerW = IntPtr.Zero;
        IntPtr foundDefView = IntPtr.Zero;
        Native.EnumWindows((top, _) =>
        {
            var dv = Native.FindWindowEx(top, IntPtr.Zero, "SHELLDLL_DefView", null);
            if (dv != IntPtr.Zero)
            {
                foundDefView = dv;
                workerW = Native.FindWindowEx(IntPtr.Zero, top, "WorkerW", null);
            }
            return true;
        }, IntPtr.Zero);

        RaisedDesktop = false;
        DefView = foundDefView;
        Parent = workerW != IntPtr.Zero ? workerW : progman;
        return Parent != IntPtr.Zero;
    }

    /// <summary>Attach a top-level window under the desktop and position it (physical pixels, screen coordinates).</summary>
    public static void Attach(IntPtr hwnd, int x, int y, int w, int h)
    {
        if (Parent == IntPtr.Zero || !Native.IsWindow(Parent)) Locate();

        long style = Native.GetWindowLong(hwnd, Native.GWL_STYLE);
        style &= ~(Native.WS_POPUP | Native.WS_CAPTION | Native.WS_THICKFRAME);
        style |= Native.WS_CHILD | Native.WS_VISIBLE;
        Native.SetWindowLong(hwnd, Native.GWL_STYLE, style);

        long ex = Native.GetWindowLong(hwnd, Native.GWL_EXSTYLE);
        ex = (ex | Native.WS_EX_TOOLWINDOW | Native.WS_EX_NOACTIVATE) & ~Native.WS_EX_APPWINDOW;
        Native.SetWindowLong(hwnd, Native.GWL_EXSTYLE, ex);

        Native.SetParent(hwnd, Parent);
        Position(hwnd, x, y, w, h);
    }

    public static void Position(IntPtr hwnd, int x, int y, int w, int h)
    {
        // Child coordinates are relative to the parent, which spans the whole virtual screen.
        Native.GetWindowRect(Parent, out var pr);
        int cx = x - pr.Left, cy = y - pr.Top;
        if (RaisedDesktop && DefView != IntPtr.Zero)
            Native.SetWindowPos(hwnd, DefView, cx, cy, w, h, Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW | Native.SWP_FRAMECHANGED);
        else
            Native.SetWindowPos(hwnd, IntPtr.Zero, cx, cy, w, h, Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW | Native.SWP_NOZORDER | Native.SWP_FRAMECHANGED);
    }

    /// <summary>Re-applies the current Windows wallpaper so no stale frame stays on the desktop after we leave.</summary>
    public static void RefreshSystemWallpaper()
    {
        try
        {
            var sb = new System.Text.StringBuilder(520);
            if (Native.SystemParametersInfo(Native.SPI_GETDESKWALLPAPER, (uint)sb.Capacity, sb, 0))
                Native.SystemParametersInfoStr(Native.SPI_SETDESKWALLPAPER, 0, sb.ToString(), Native.SPIF_SENDCHANGE);
        }
        catch { }
    }
}
