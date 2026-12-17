using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Threading;

namespace Hikari.Core;

/// <summary>
/// Knows, per monitor, whether the wallpaper can be seen at all. A monitor counts as hidden only when an opaque,
/// maximized or fullscreen window covers it completely (and the taskbar, if it is see-through, is covered too).
/// Anything that may reveal the desktop (minimize, move, close, Win+D, task view…) is caught by a WinEvent hook
/// and answered at once, so a wallpaper starts moving again before it becomes visible.
/// </summary>
internal sealed class DesktopOcclusion : IDisposable
{
    private delegate void WinEventProc(IntPtr hook, uint evt, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);
    [DllImport("user32.dll")] private static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc proc, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] private static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr h);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int value, int size);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr h, int attr, out Native.RECT value, int size);
    [DllImport("user32.dll")] private static extern bool GetLayeredWindowAttributes(IntPtr h, out uint key, out byte alpha, out uint flags);

    private const uint WINEVENT_OUTOFCONTEXT = 0, WINEVENT_SKIPOWNPROCESS = 2;
    private const uint EVENT_SYSTEM_FOREGROUND = 0x0003, EVENT_SYSTEM_MINIMIZEEND = 0x0017;
    private const uint EVENT_OBJECT_DESTROY = 0x8001, EVENT_OBJECT_UNCLOAKED = 0x8018;
    private const uint EVENT_SYSTEM_MOVESIZESTART = 0x000A, EVENT_SYSTEM_MINIMIZESTART = 0x0016;
    private const uint EVENT_OBJECT_HIDE = 0x8003, EVENT_OBJECT_CLOAKED = 0x8017;
    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9, DWMWA_CLOAKED = 14, DWMWA_SYSTEMBACKDROP_TYPE = 38;
    private const long WS_EX_LAYERED = 0x80000, WS_EX_TRANSPARENT = 0x20, WS_EX_TOOLWINDOW = 0x80, WS_EX_NOACTIVATE = 0x08000000;
    private const int GWL_EXSTYLE = -20;

    /// <summary>Monitors stay "hidden" only after this long, so quick window switching never pauses anything.</summary>
    private static readonly TimeSpan HideDelay = TimeSpan.FromSeconds(2);

    private static readonly HashSet<string> ShellOverlays = new(StringComparer.Ordinal)
    {
        "XamlExplorerHostIslandWindow", "Windows.UI.Core.CoreWindow", "TopLevelWindowForOverflowXamlIsland",
        "MultitaskingViewFrame", "ForegroundStaging", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "NotifyIconOverflowWindow",
    };
    private static readonly HashSet<string> Ignore = new(StringComparer.Ordinal) { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd" };

    private readonly Dispatcher _ui = Dispatcher.CurrentDispatcher;
    private readonly WinEventProc _proc;
    private readonly List<IntPtr> _hooks = new();
    private readonly DispatcherTimer _settle;
    private readonly uint _ownPid = (uint)Environment.ProcessId;
    private bool _queued;

    /// <summary>Monitors (device names) whose wallpaper cannot be seen right now.</summary>
    public HashSet<string> Hidden { get; } = new();
    public event Action? Changed;
    /// <summary>Raised for every window change of another app (on the UI thread), so our own window can re-check itself.</summary>
    public event Action? Probe;
    public bool Enabled { get; set; } = true;

    public DesktopOcclusion()
    {
        _proc = OnEvent;
        // foreground … minimize end (includes move/size start/end), and destroy … uncloaked (show, hide, location, cloak)
        _hooks.Add(SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, IntPtr.Zero, _proc, 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS));
        _hooks.Add(SetWinEventHook(EVENT_OBJECT_DESTROY, EVENT_OBJECT_UNCLOAKED, IntPtr.Zero, _proc, 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS));
        _settle = new DispatcherTimer(DispatcherPriority.Background) { Interval = HideDelay };
        _settle.Tick += (_, _) => { _settle.Stop(); Evaluate(allowHide: true); };
        // safety net: re-check now and then even without events
        var slow = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(3) };
        slow.Tick += (_, _) => Evaluate(allowHide: true);
        slow.Start();
    }

    private void OnEvent(IntPtr hook, uint evt, IntPtr hwnd, int idObject, int idChild, uint thread, uint time)
    {
        if (idObject != 0 || idChild != 0 || hwnd == IntPtr.Zero) return; // windows only, not their parts
        Probe?.Invoke();
        bool leaving = evt is EVENT_SYSTEM_MINIMIZESTART or EVENT_SYSTEM_MOVESIZESTART or EVENT_OBJECT_HIDE or EVENT_OBJECT_CLOAKED or EVENT_OBJECT_DESTROY;
        if ((leaving || evt == EVENT_SYSTEM_FOREGROUND) && Hidden.Count > 0)
        {
            // something may be uncovering the desktop: answer now, synchronously. A window that starts to
            // minimize, move or close no longer counts as a cover, even if Windows still reports it in place.
            Evaluate(allowHide: false, leaving ? hwnd : IntPtr.Zero);
            return;
        }
        if (_queued) return;
        _queued = true;
        _ui.BeginInvoke(DispatcherPriority.Send, () => { _queued = false; Evaluate(allowHide: false); });
    }

    /// <summary>Recomputes coverage. Revealed monitors are released immediately; newly covered ones only after <see cref="HideDelay"/>.</summary>
    public void Evaluate(bool allowHide, IntPtr except = default)
    {
        HashSet<string> covered;
        try { covered = Enabled ? Covered(except) : new(); }
        catch (Exception e) { Paths.Log("Occlusion: " + e.Message); covered = new(); }

        bool changed = Hidden.RemoveWhere(m => !covered.Contains(m)) > 0;
        var pending = covered.Where(m => !Hidden.Contains(m)).ToList();
        if (pending.Count > 0)
        {
            if (allowHide && _settle.IsEnabled == false) { foreach (var m in pending) Hidden.Add(m); changed = true; }
            else if (!_settle.IsEnabled) _settle.Start();
        }
        else _settle.Stop();
        if (changed) Changed?.Invoke();
    }

    private HashSet<string> Covered(IntPtr except)
    {
        var result = new HashSet<string>();
        var fg = Native.GetForegroundWindow();
        if (fg != IntPtr.Zero && ShellOverlays.Contains(Native.ClassName(fg))) return result; // start menu, task view, search…

        var screens = System.Windows.Forms.Screen.AllScreens;
        var windows = new List<(Native.RECT r, bool fullOnly)>();
        Native.EnumWindows((h, _) =>
        {
            if (h == except) return true;
            var kind = Opacity(h);
            if (kind == Cover.No) return true;
            // a window drawn with per-pixel alpha (Electron, Chrome, Discord…) is trusted when maximized; otherwise
            // only when it is the app in use and fills a whole monitor (fullscreen). Transparent overlays are neither.
            if (kind == Cover.Layered && !Native.IsZoomed(h) && h != fg) return true;
            if (DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, out Native.RECT r, Marshal.SizeOf<Native.RECT>()) == 0)
                windows.Add((r, kind == Cover.Layered && !Native.IsZoomed(h)));
            return true;
        }, IntPtr.Zero);

        foreach (var s in screens)
        {
            var b = s.Bounds; var w = s.WorkingArea;
            foreach (var (r, fullOnly) in windows)
            {
                bool full = r.Left <= b.Left && r.Top <= b.Top && r.Right >= b.Right && r.Bottom >= b.Bottom;
                bool work = r.Left <= w.Left && r.Top <= w.Top && r.Right >= w.Right && r.Bottom >= w.Bottom;
                // the taskbar strip may show a blurred bit of the wallpaper: a covered work area is enough anyway,
                // the app in front is what matters (CapCut, a game…) and it should get the resources
                if (full || (work && !fullOnly)) { result.Add(s.DeviceName); break; }
            }
        }
        return result;
    }

    /// <summary>True when one of our own windows is minimized, on another virtual desktop, or entirely covered by an
    /// opaque window of another app placed above it.</summary>
    public bool IsWindowHidden(IntPtr own)
    {
        if (own == IntPtr.Zero) return false;
        if (IsIconic(own)) return true;
        if (!Native.IsWindowVisible(own)) return true;
        if (DwmGetWindowAttribute(own, DWMWA_CLOAKED, out int cloaked, 4) == 0 && cloaked != 0) return true;
        if (DwmGetWindowAttribute(own, DWMWA_EXTENDED_FRAME_BOUNDS, out Native.RECT me, Marshal.SizeOf<Native.RECT>()) != 0) return false;
        var fg = Native.GetForegroundWindow();
        if (fg == own) return false;
        if (fg != IntPtr.Zero && ShellOverlays.Contains(Native.ClassName(fg))) return false;
        bool hidden = false;
        Native.EnumWindows((h, _) =>
        {
            if (h == own) return false; // only windows above ours can hide it
            var kind = Opacity(h);
            if (kind == Cover.No) return true;
            if (kind == Cover.Layered && !Native.IsZoomed(h) && h != fg) return true;
            if (DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, out Native.RECT r, Marshal.SizeOf<Native.RECT>()) == 0
                && r.Left <= me.Left && r.Top <= me.Top && r.Right >= me.Right && r.Bottom >= me.Bottom) { hidden = true; return false; }
            return true;
        }, IntPtr.Zero);
        return hidden;
    }

    private enum Cover { No, Opaque, Layered }

    /// <summary>Whether a top-level window of another app can hide what is behind it.</summary>
    private Cover Opacity(IntPtr h)
    {
        if (!Native.IsWindowVisible(h) || IsIconic(h)) return Cover.No;
        if (DwmGetWindowAttribute(h, DWMWA_CLOAKED, out int cloaked, 4) == 0 && cloaked != 0) return Cover.No; // other virtual desktop, suspended UWP…
        Native.GetWindowThreadProcessId(h, out var pid);
        if (pid == _ownPid) return Cover.No;
        if (Ignore.Contains(Native.ClassName(h))) return Cover.No;
        long ex = Native.GetWindowLong(h, GWL_EXSTYLE);
        if ((ex & WS_EX_TRANSPARENT) != 0 || (ex & WS_EX_TOOLWINDOW) != 0) return Cover.No;
        // acrylic / transient backdrops show what is behind them
        if (DwmGetWindowAttribute(h, DWMWA_SYSTEMBACKDROP_TYPE, out int backdrop, 4) == 0 && backdrop == 3) return Cover.No;
        if ((ex & WS_EX_LAYERED) != 0)
        {
            if (GetLayeredWindowAttributes(h, out _, out byte alpha, out uint flags) && flags != 0)
                return (flags & 1) != 0 || ((flags & 2) != 0 && alpha < 255) ? Cover.No : Cover.Opaque; // color key or global transparency
            return Cover.Layered; // per-pixel alpha: opaque for normal apps, see-through for overlays
        }
        return Cover.Opaque;
    }

    private static bool _translucent;
    private static long _translucentAt;
    private static bool TaskbarIsTranslucent()
    {
        if (Environment.TickCount64 - _translucentAt < 30000) return _translucent;
        _translucentAt = Environment.TickCount64;
        return _translucent = ReadTranslucent();
    }

    private static bool ReadTranslucent()
    {
        try
        {
            using var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            return k?.GetValue("EnableTransparency") is not int v || v != 0;
        }
        catch { return true; }
    }

    public void Dispose()
    {
        foreach (var h in _hooks) if (h != IntPtr.Zero) UnhookWinEvent(h);
        _hooks.Clear();
    }
}
