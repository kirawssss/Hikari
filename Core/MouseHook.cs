using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace Hikari.Core;

/// <summary>
/// Low-level mouse hook used only while a visible wallpaper has clickable widgets.
/// The wallpaper sits behind the desktop icons, so Windows never sends it clicks:
/// we watch the mouse, and when it is over the bare desktop and over a clickable widget,
/// we forward the event to the renderer and keep it from the icon view.
/// </summary>
internal sealed class MouseHook : IDisposable
{
    public enum Kind { Move, Down, Up, Wheel }

    /// <summary>Return true to swallow the event.</summary>
    public delegate bool Handler(Kind kind, int x, int y, int wheel);

    private const int WH_MOUSE_LL = 14;
    private const int WM_MOUSEMOVE = 0x0200, WM_LBUTTONDOWN = 0x0201, WM_LBUTTONUP = 0x0202, WM_MOUSEWHEEL = 0x020A;
    private const int WM_LBUTTONDBLCLK = 0x0203;

    [StructLayout(LayoutKind.Sequential)]
    private struct MSLLHOOKSTRUCT { public Native.POINT pt; public uint mouseData, flags, time; public IntPtr extra; }

    private delegate IntPtr Proc(int code, IntPtr w, IntPtr l);
    [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr SetWindowsHookEx(int id, Proc fn, IntPtr mod, uint thread);
    [DllImport("user32.dll")] private static extern bool UnhookWindowsHookEx(IntPtr h);
    [DllImport("user32.dll")] private static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr GetModuleHandle(string? name);

    private readonly Proc _proc;
    private readonly Handler _handler;
    private IntPtr _hook;
    private bool _swallowingPress;

    public MouseHook(Handler handler)
    {
        _handler = handler;
        _proc = Callback;
    }

    public bool Active => _hook != IntPtr.Zero;

    public void Enable(bool on)
    {
        if (on && _hook == IntPtr.Zero)
        {
            using var p = Process.GetCurrentProcess();
            _hook = SetWindowsHookEx(WH_MOUSE_LL, _proc, GetModuleHandle(p.MainModule?.ModuleName), 0);
            if (_hook == IntPtr.Zero) Paths.Log("Mouse hook failed: " + Marshal.GetLastWin32Error());
        }
        else if (!on && _hook != IntPtr.Zero)
        {
            UnhookWindowsHookEx(_hook);
            _hook = IntPtr.Zero;
            _swallowingPress = false;
        }
    }

    private IntPtr Callback(int code, IntPtr w, IntPtr l)
    {
        if (code >= 0)
        {
            try
            {
                var msg = w.ToInt32();
                var s = Marshal.PtrToStructure<MSLLHOOKSTRUCT>(l);
                bool swallow = false;
                switch (msg)
                {
                    case WM_MOUSEMOVE:
                        _handler(Kind.Move, s.pt.X, s.pt.Y, 0);
                        break;
                    case WM_LBUTTONDOWN:
                    case WM_LBUTTONDBLCLK:
                        swallow = _swallowingPress = _handler(Kind.Down, s.pt.X, s.pt.Y, 0);
                        break;
                    case WM_LBUTTONUP:
                        if (_swallowingPress) { _handler(Kind.Up, s.pt.X, s.pt.Y, 0); swallow = true; }
                        _swallowingPress = false;
                        break;
                    case WM_MOUSEWHEEL:
                        swallow = _handler(Kind.Wheel, s.pt.X, s.pt.Y, (short)((s.mouseData >> 16) & 0xffff));
                        break;
                }
                if (swallow) return new IntPtr(1);
            }
            catch { }
        }
        return CallNextHookEx(_hook, code, w, l);
    }

    /// <summary>True when the point is over the desktop itself (icons view, or our own surfaces), not over a window.</summary>
    public static bool IsDesktopAt(int x, int y)
    {
        var h = WindowFromPoint(new Native.POINT { X = x, Y = y });
        if (h == IntPtr.Zero) return false;
        var cls = Native.ClassName(h);
        if (cls is "SysListView32" or "SHELLDLL_DefView" or "WorkerW" or "Progman") return true;
        Native.GetWindowThreadProcessId(h, out var pid);
        if (pid == (uint)Environment.ProcessId)
        {
            // Our wallpaper surface (or its WebView child), never the library window.
            var root = Native.GetAncestor(h, 2 /*GA_ROOT*/);
            var rc = Native.ClassName(root);
            return rc is "Progman" or "WorkerW";
        }
        return false;
    }

    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Native.POINT p);

    public void Dispose() => Enable(false);
}
