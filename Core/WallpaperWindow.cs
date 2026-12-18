using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Hikari.Core;

/// <summary>One borderless surface per monitor, parented behind the desktop icons, hosting the renderer page.</summary>
internal sealed class WallpaperWindow : Form
{
    public string MonitorId { get; }
    public Rectangle Bounds2 { get; private set; }
    /// <summary>The last "area" message sent to the page (free part of the screen around the taskbar).</summary>
    public string? LastArea { get; set; }
    public bool NeedsAudio { get; private set; }
    public bool NeedsMouse { get; private set; }
    public HashSet<string> Feeds { get; private set; } = new();
    /// <summary>Clickable widget areas, in physical pixels relative to the surface.</summary>
    public List<Rectangle> Hits { get; private set; } = new();
    public bool IsPausedSurface { get; private set; }
    public bool Editing { get; private set; }
    public string? CurrentItemId { get; set; }

    public event Action? NeedsChanged;
    public event Action? EditEnded;
    public event Action? HitsChanged;
    /// <summary>The page (re)started and is ready: it needs its wallpaper and state again.</summary>
    public event Action? PageReady;
    /// <summary>The shared browser process died: only a restart of Hikari brings the surfaces back.</summary>
    public event Action? BrowserLost;
    /// <summary>Command from the page (presets, save…): cmd, args → result.</summary>
    public Func<string, JsonElement, WallpaperWindow, Task<object?>>? HostCommand;

    private readonly WebView2 _web;
    private TaskCompletionSource _ready = new();
    private long _lastReload;

    public WallpaperWindow(string monitorId, Rectangle bounds)
    {
        MonitorId = monitorId;
        Bounds2 = bounds;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.Black;
        Bounds = bounds;
        Text = "Hikari Wallpaper";

        _web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };
        Controls.Add(_web);
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= (int)(Native.WS_EX_TOOLWINDOW | Native.WS_EX_NOACTIVATE);
            return cp;
        }
    }

    protected override bool ShowWithoutActivation => !Editing;

    public Task Ready => _ready.Task;

    public async Task InitAsync(CoreWebView2Environment env)
    {
        Show();
        DesktopHost.Attach(Handle, Bounds2.X, Bounds2.Y, Bounds2.Width, Bounds2.Height);

        await _web.EnsureCoreWebView2Async(env);
        var core = _web.CoreWebView2;
        WebSetup.Configure(core, isUi: false);
        core.WebMessageReceived += (_, e) => OnMessage(e.WebMessageAsJson);
        core.ProcessFailed += OnProcessFailed;
        core.Navigate($"https://{Paths.AppHost}/renderer/renderer.html");
    }

    private async void OnMessage(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            var t = r.GetProperty("t").GetString();
            switch (t)
            {
                case "ready":
                    _ready.TrySetResult();
                    // a fresh page knows nothing: give it its pause state, then the wallpaper (sent by the manager)
                    if (_rendererPaused) Post("{\"t\":\"pause\"}");
                    PageReady?.Invoke();
                    break;

                case "perf":
                    // motion measurement sent by the renderer while the mouse moves (diagnostics)
                    Paths.Log($"Perf {MonitorId}: {(r.TryGetProperty("s", out var ps) ? ps.GetString() : "")}");
                    break;

                case "needs":
                    NeedsAudio = r.GetProperty("audio").GetBoolean();
                    NeedsMouse = r.GetProperty("mouse").GetBoolean();
                    Feeds = r.TryGetProperty("feeds", out var f) && f.ValueKind == JsonValueKind.Array
                        ? f.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).ToHashSet() : new HashSet<string>();
                    NeedsChanged?.Invoke();
                    break;

                case "hits":
                {
                    var list = new List<Rectangle>();
                    if (r.TryGetProperty("rects", out var rects))
                        foreach (var e in rects.EnumerateArray())
                        {
                            var v = e.EnumerateArray().Select(x => x.GetDouble()).ToArray();
                            if (v.Length == 4) list.Add(new Rectangle((int)v[0], (int)v[1], (int)Math.Ceiling(v[2]), (int)Math.Ceiling(v[3])));
                        }
                    Hits = list;
                    HitsChanged?.Invoke();
                    break;
                }

                case "host":
                {
                    var rid = r.GetProperty("rid").ToString();
                    var cmd = r.GetProperty("cmd").GetString() ?? "";
                    var args = r.TryGetProperty("args", out var a) ? a.Clone() : default;
                    try
                    {
                        var res = HostCommand != null ? await HostCommand(cmd, args, this) : null;
                        Post(Json.Serialize(new { t = "reply", rid, ok = true, data = res }));
                    }
                    catch (Exception ex)
                    {
                        Post(Json.Serialize(new { t = "reply", rid, ok = false, error = ex.Message }));
                    }
                    break;
                }

                case "editDone":
                    EndEdit();
                    break;
            }
        }
        catch (Exception e) { Paths.Log("Surface msg: " + e.Message); }
    }

    /// <summary>Sends a message to the page. Before the page is ready nothing is sent: on "ready" the manager sends
    /// the current wallpaper again, built from the state at that moment, so nothing set in between is lost.</summary>
    /// <summary>A picture of what this screen shows right now (wallpaper and widgets), as a JPEG file.</summary>
    public async Task<bool> CaptureAsync(string file)
    {
        if (_web.CoreWebView2 == null || !_ready.Task.IsCompleted) return false;
        try
        {
            using var fs = System.IO.File.Create(file);
            await _web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg, fs);
            return fs.Length > 0;
        }
        catch (Exception e) { Paths.Log("Capture: " + e.Message); return false; }
    }

    public void Post(string json)
    {
        if (_web.CoreWebView2 == null || !_ready.Task.IsCompleted) return;
        try { _web.CoreWebView2.PostWebMessageAsJson(json); } catch { }
    }

    /// <summary>A crashed or frozen page is reloaded (and gets its wallpaper back through "ready").</summary>
    private void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        Paths.Log($"Surface {MonitorId}: {e.ProcessFailedKind} ({e.Reason})");
        switch (e.ProcessFailedKind)
        {
            case CoreWebView2ProcessFailedKind.BrowserProcessExited:
                BrowserLost?.Invoke();
                return;
            case CoreWebView2ProcessFailedKind.RenderProcessExited:
            case CoreWebView2ProcessFailedKind.RenderProcessUnresponsive:
            case CoreWebView2ProcessFailedKind.GpuProcessExited:
                // GPU restarts lose the WebGL contexts of shaders and particles: a reload draws everything again
                if (Environment.TickCount64 - _lastReload < 5000) return; // several surfaces report the same GPU crash
                _lastReload = Environment.TickCount64;
                _ready = new TaskCompletionSource();
                BeginInvoke(new Action(() => { try { _web.CoreWebView2?.Reload(); } catch (Exception ex) { Paths.Log("Reload: " + ex.Message); } }));
                return;
        }
    }

    public void Reposition(Rectangle bounds)
    {
        Bounds2 = bounds;
        if (Editing) Native.SetWindowPos(Handle, HWND_TOPMOST, bounds.X, bounds.Y, bounds.Width, bounds.Height, Native.SWP_SHOWWINDOW);
        else DesktopHost.Attach(Handle, bounds.X, bounds.Y, bounds.Width, bounds.Height);
    }

    public void Reattach()
    {
        if (!Editing) DesktopHost.Attach(Handle, Bounds2.X, Bounds2.Y, Bounds2.Width, Bounds2.Height);
    }

    // ---------------- desktop edit mode ----------------
    private static readonly IntPtr HWND_TOPMOST = new(-1);
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr h);
    [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int pid);

    /// <summary>Lifts the surface above every window so the widgets can be moved directly on the real screen.</summary>
    public async Task BeginEditAsync(JsonObject init)
    {
        if (IsPausedSurface) await SetPausedAsync(false);
        if (IsHidden) SetHidden(false);
        Editing = true;
        var h = Handle;
        Native.SetParent(h, IntPtr.Zero);
        long style = Native.GetWindowLong(h, Native.GWL_STYLE);
        style = (style & ~Native.WS_CHILD) | Native.WS_POPUP | Native.WS_VISIBLE;
        Native.SetWindowLong(h, Native.GWL_STYLE, style);
        long ex = Native.GetWindowLong(h, Native.GWL_EXSTYLE);
        ex &= ~Native.WS_EX_NOACTIVATE;
        Native.SetWindowLong(h, Native.GWL_EXSTYLE, ex);
        Native.SetWindowPos(h, HWND_TOPMOST, Bounds2.X, Bounds2.Y, Bounds2.Width, Bounds2.Height, Native.SWP_SHOWWINDOW | Native.SWP_FRAMECHANGED);
        AllowSetForegroundWindow(Environment.ProcessId);
        SetForegroundWindow(h);
        Activate();
        _web.Focus();
        init["t"] = "edit";
        init["on"] = true;
        init["mode"] = "desk";
        Post(init.ToJsonString());
    }

    public void EndEdit()
    {
        if (!Editing) return;
        Editing = false;
        Post("{\"t\":\"edit\",\"on\":false}");
        Native.SetWindowPos(Handle, new IntPtr(-2) /*HWND_NOTOPMOST*/, 0, 0, 0, 0, 0x0001 | 0x0002 | Native.SWP_NOACTIVATE);
        DesktopHost.Attach(Handle, Bounds2.X, Bounds2.Y, Bounds2.Width, Bounds2.Height);
        EditEnded?.Invoke();
    }

    /// <summary>True while windows cover this monitor completely: the renderer stops drawing but keeps its last
    /// frame on screen and its data up to date, so it can continue instantly the moment the desktop shows.</summary>
    public bool IsHidden { get; private set; }
    private bool _rendererPaused;

    private void SyncRendererPause()
    {
        bool want = IsPausedSurface || IsHidden;
        if (want == _rendererPaused) return;
        _rendererPaused = want;
        Post(want ? "{\"t\":\"pause\"}" : "{\"t\":\"resume\"}");
    }

    public void SetHidden(bool hidden)
    {
        if (Editing) hidden = false;
        if (hidden == IsHidden) return;
        IsHidden = hidden;
        SyncRendererPause();
        NeedsChanged?.Invoke();
    }

    /// <summary>Full stop: hides the surface and freezes the renderer process (0 % GPU / CPU).</summary>
    public async Task SetPausedAsync(bool paused)
    {
        if (Editing && paused) return;
        if (paused == IsPausedSurface || _web.CoreWebView2 == null) return;
        IsPausedSurface = paused;
        var core = _web.CoreWebView2;
        if (paused)
        {
            SyncRendererPause();
            await Task.Delay(60);
            if (!IsPausedSurface) return;
            _web.Visible = false;
            try { core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low; await core.TrySuspendAsync(); } catch { }
        }
        else
        {
            try { if (core.IsSuspended) core.Resume(); core.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Normal; } catch { }
            _web.Visible = true;
            SyncRendererPause();
        }
        NeedsChanged?.Invoke();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _web.Dispose();
        base.Dispose(disposing);
    }
}
