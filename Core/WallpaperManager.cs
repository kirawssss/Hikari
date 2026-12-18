using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Windows.Threading;

namespace Hikari.Core;

/// <summary>Owns the per-monitor wallpaper surfaces, game mode, audio/mouse streaming and playlist rotation.</summary>
public sealed class WallpaperManager : IDisposable
{
    public AppSettings Settings { get; private set; }
    public Library Library { get; }
    public bool ManualPause { get; private set; }
    public event Action? StateChanged;
    public WidgetService Widgets { get; }
    /// <summary>Live data for the library page: feed name, payload.</summary>
    public event Action<string, JsonNode>? DataForUi;
    /// <summary>Raw audio spectrum message for the library page (widget studio).</summary>
    public event Action<string>? AudioForUi;
    public event Action? OpenUiRequested;
    /// <summary>The WebView2 browser process is gone: the app must restart to show wallpapers again.</summary>
    public event Action? BrowserLost;
    public Updater Updater { get; }
    public SlowMotion Slow { get; }
    private HashSet<string> _uiFeeds = new();
    private bool _uiAudio;
    private readonly MouseHook _hook;
    private WallpaperWindow? _hoverWin;
    private volatile HitZone? _pressZone;
    private volatile bool _hoverOn;
    private long _hoverPos;
    private int _hoverQueued;

    private readonly Dictionary<string, WallpaperWindow> _windows = new();
    private readonly HashSet<string> _gamePaused = new();
    private bool _batteryPaused;
    private Hotkeys? _hotkeys;
    /// <summary>Something happened from a keyboard shortcut, to show briefly near the clock.</summary>
    public event Action<string>? Notice;
    /// <summary>Why the screens are still at the moment: manual pause, a game, or the laptop on battery.</summary>
    private bool Still(string monitorId) => ManualPause || _batteryPaused || _gamePaused.Contains(monitorId);
    private DesktopOcclusion? _occlusion;
    internal DesktopOcclusion? Occlusion => _occlusion;
    private readonly AudioAnalyzer _audio = new();
    private readonly DispatcherTimer _streamTimer;
    private readonly DispatcherTimer _gameTimer;
    private readonly DispatcherTimer _rotateTimer;
    private readonly Dictionary<string, DateTime> _lastRotate = new();
    private readonly Dictionary<string, (float x, float y)> _lastMouse = new();
    private readonly ShellWatcher _shell;
    private bool _rebuilding, _rebuildAgain, _rebuildAgainFull;
    private DispatcherOperation? _pendingRebuild;
    private readonly Dispatcher _dispatcher = Dispatcher.CurrentDispatcher;

    public WallpaperManager(Library library)
    {
        Library = library;
        Library.InUse = InUse;
        Settings = Json.Load(Paths.SettingsFile, () => new AppSettings());

        _streamTimer = new DispatcherTimer(DispatcherPriority.Normal) { Interval = TimeSpan.FromMilliseconds(33) };
        _streamTimer.Tick += (_, _) => StreamTick();
        _gameTimer = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromMilliseconds(1000) };
        _gameTimer.Tick += async (_, _) => { CheckWorkAreas(); await BatteryTick(); await GameTick(); };
        _rotateTimer = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(20) };
        _rotateTimer.Tick += (_, _) => RotateTick();

        Updater = new Updater(() => Settings);
        Widgets = new WidgetService(this);
        Slow = new SlowMotion(this);
        Slow.Ready += id => _dispatcher.InvokeAsync(() =>
        {
            foreach (var w in _windows.Values.Where(w => w.CurrentItemId == id).ToList()) LoadOn(w.MonitorId);
            var it = Library.Get(id);
            Notice?.Invoke($"Ralenti fluide prêt : {it?.Title ?? "ta vidéo"}");
        });
        Widgets.Data.Updated += OnData;
        Widgets.Data.HikariAction += a => HikariAction(null, a);
        Widgets.LayoutChanged += OnLayoutChanged;
        _hook = new MouseHook(OnMouse);

        _shell = new ShellWatcher(() => ScheduleRebuild(reattachOnly: true));
        Microsoft.Win32.SystemEvents.DisplaySettingsChanged += (_, _) => ScheduleRebuild(reattachOnly: false);
    }

    public async Task StartAsync()
    {
        if (!Settings.FirstRunDone)
        {
            foreach (var s in Screen.AllScreens)
                Settings.Monitors[s.DeviceName] = new MonitorAssignment { ItemId = s.Primary ? "shader-aurora" : "shader-sakura-night" };
            Settings.FirstRunDone = true;
            SaveSettings();
        }
        DesktopHost.Locate();
        await BuildWindowsAsync();
        _gameTimer.Start();
        _rotateTimer.Start();
        _hotkeys = new Hotkeys(OnHotkey);
        _hotkeys.Enable(Settings.Hotkeys);
        ScheduleTick();
        Updater.Start();
        _occlusion = new DesktopOcclusion();
        _occlusion.Changed += ApplyHidden;
        // a monitor showing again may also mean a fullscreen game just closed: re-check game mode at once instead of within a second
        _occlusion.Changed += () => _ = GameTick();
        _occlusion.Evaluate(allowHide: false);
    }

    // ---------------- surfaces ----------------

    private async Task BuildWindowsAsync()
    {
        var env = await WebSetup.Environment();
        var screens = Screen.AllScreens;
        foreach (var id in _windows.Keys.Where(k => screens.All(s => s.DeviceName != k)).ToList())
        {
            _windows[id].Close();
            _windows[id].Dispose();
            _windows.Remove(id);
        }
        foreach (var s in screens)
        {
            if (_windows.TryGetValue(s.DeviceName, out var existing))
            {
                existing.Reposition(s.Bounds);
                continue;
            }
            var w = new WallpaperWindow(s.DeviceName, s.Bounds);
            w.NeedsChanged += () => { UpdateStreaming(); PushFeeds(w); };
            w.HitsChanged += UpdateHook;
            w.EditEnded += () => { UpdateHook(); UpdateStreaming(); StateChanged?.Invoke(); _occlusion?.Evaluate(allowHide: false); };
            w.HostCommand = SurfaceCommand;
            w.PageReady += () => { LoadOn(w.MonitorId); PushFeeds(w); };
            w.BrowserLost += () => BrowserLost?.Invoke();
            _windows[s.DeviceName] = w;
            await w.InitAsync(env);
            LoadOn(s.DeviceName);
        }
        // a screen plugged in while paused (manually or by a game) or covered starts in the same state as the others
        if (_occlusion != null) { _occlusion.Evaluate(allowHide: false); ApplyHidden(); }
        await ApplyPauseAsync();
        UpdateHook(); // screen bounds may have moved: refresh the clickable zones the hook reads
        StateChanged?.Invoke();
    }

    private void ScheduleRebuild(bool reattachOnly)
    {
        _pendingRebuild?.Abort();
        _pendingRebuild = _dispatcher.InvokeAsync(async () =>
        {
            await Task.Delay(1500);
            // a change during a rebuild is not dropped: it runs again right after
            if (_rebuilding) { _rebuildAgain = true; _rebuildAgainFull |= !reattachOnly; return; }
            _rebuilding = true;
            try
            {
                DesktopHost.Locate();
                if (reattachOnly) foreach (var w in _windows.Values) w.Reattach();
                else await BuildWindowsAsync();
            }
            catch (Exception e) { Paths.Log("Rebuild: " + e); }
            finally
            {
                _rebuilding = false;
                if (_rebuildAgain) { bool full = _rebuildAgainFull; _rebuildAgain = _rebuildAgainFull = false; ScheduleRebuild(reattachOnly: !full); }
            }
        }, DispatcherPriority.Background);
    }

    private MonitorAssignment Assignment(string monitorId)
    {
        if (!Settings.Monitors.TryGetValue(monitorId, out var a))
            Settings.Monitors[monitorId] = a = new MonitorAssignment { ItemId = "shader-aurora" };
        return a;
    }

    private WallpaperItem? CurrentItem(string monitorId)
    {
        var a = Assignment(monitorId);
        if (a.PlaylistId != null)
        {
            var p = Library.Playlists.FirstOrDefault(x => x.Id == a.PlaylistId);
            var ids = p?.ItemIds.Where(i => Library.Get(i) != null).ToList();
            if (ids is { Count: > 0 })
                return Library.Get(ids[Math.Abs(a.PlaylistIndex) % ids.Count]);
        }
        return Library.Get(a.ItemId) ?? Library.Get("shader-aurora");
    }

    private void LoadOn(string monitorId)
    {
        if (!_windows.TryGetValue(monitorId, out var w)) return;
        var item = CurrentItem(monitorId);
        if (item == null) return;
        w.CurrentItemId = item.Id;
        item.LastUsed = DateTime.UtcNow;
        w.Post(LoadMessage(item));
        w.LastArea = AreaMessage(w);
        w.Post(w.LastArea);
        if (Settings.LockScreenSync && Screen.PrimaryScreen?.DeviceName == monitorId) _ = SyncLockScreenAsync();
    }

    /// <summary>The part of the monitor the taskbar leaves free, as fractions of the screen: widgets stay inside it.
    /// An auto-hidden taskbar takes no room, so the widgets then use the whole screen.</summary>
    private static string AreaMessage(WallpaperWindow w)
    {
        var b = w.Bounds2;
        var a = System.Windows.Forms.Screen.FromRectangle(b).WorkingArea;
        if (b.Width <= 0 || b.Height <= 0 || !a.IntersectsWith(b)) a = b;
        var inv = System.Globalization.CultureInfo.InvariantCulture;
        string F(double v) => Math.Clamp(v, 0, 0.4).ToString("0.####", inv);
        return $"{{\"t\":\"area\",\"left\":{F((a.Left - b.Left) / (double)b.Width)},\"top\":{F((a.Top - b.Top) / (double)b.Height)},\"right\":{F((b.Right - a.Right) / (double)b.Width)},\"bottom\":{F((b.Bottom - a.Bottom) / (double)b.Height)}}}";
    }

    /// <summary>Follows the taskbar: shown, auto-hidden, moved to another edge or resized.</summary>
    private void CheckWorkAreas()
    {
        foreach (var w in _windows.Values)
        {
            var msg = AreaMessage(w);
            if (msg == w.LastArea) continue;
            w.LastArea = msg;
            w.Post(msg);
        }
    }

    private string LoadMessage(WallpaperItem item)
    {
        var msg = new JsonObject
        {
            ["t"] = "load",
            ["item"] = new JsonObject
            {
                ["id"] = item.Id, ["type"] = item.Type, ["title"] = item.Title, ["shaderId"] = item.ShaderId,
                ["url"] = item.LocalPath != null ? Paths.MediaUrl(item.LocalPath) : null,
                ["smoothUrl"] = item.SmoothFile != null && System.IO.File.Exists(Paths.FullMediaPath(item.SmoothFile)) ? Paths.MediaUrl(item.SmoothFile) : null,
                ["smoothSpeed"] = item.SmoothSpeed,
            },
            ["blend"] = Settings.SlowBlend,
            ["settings"] = item.Settings.DeepClone(),
            ["widgets"] = Widgets.LayoutFor(item),
            ["fps"] = Settings.FpsLimit,
            ["renderScale"] = Settings.RenderScale,
            ["master"] = MasterVolume(),
        };
        return msg.ToJsonString();
    }

    private double MasterVolume() => Settings.MuteAll ? 0 : Math.Clamp(Settings.MasterVolume, 0, 1);

    /// <summary>Sends the general volume to every screen at once.</summary>
    public void PushMaster()
    {
        var msg = $"{{\"t\":\"master\",\"volume\":{MasterVolume().ToString(System.Globalization.CultureInfo.InvariantCulture)},\"blend\":{(Settings.SlowBlend ? "true" : "false")}}}";
        foreach (var w in _windows.Values) w.Post(msg);
    }

    public void SetMuteAll(bool mute)
    {
        Settings.MuteAll = mute;
        SaveSettings();
        PushMaster();
        StateChanged?.Invoke();
    }

    // ---------------- public API (used by the UI bridge and the tray) ----------------

    public IEnumerable<object> MonitorsState()
    {
        foreach (var s in Screen.AllScreens.OrderBy(s => s.Bounds.X))
        {
            var a = Assignment(s.DeviceName);
            var item = CurrentItem(s.DeviceName);
            yield return new
            {
                id = s.DeviceName,
                name = Lang.T("Écran ", "Screen ") + new string(s.DeviceName.Where(char.IsDigit).ToArray()),
                x = s.Bounds.X, y = s.Bounds.Y, w = s.Bounds.Width, h = s.Bounds.Height,
                primary = s.Primary,
                itemId = item?.Id,
                playlistId = a.PlaylistId,
                paused = Still(s.DeviceName),
                battery = _batteryPaused,
                editing = _windows.TryGetValue(s.DeviceName, out var win) && win.Editing,
            };
        }
    }

    private Dictionary<string, (string? Item, string? Playlist, int Index)>? _undo;
    public bool CanUndo => _undo != null;

    /// <summary>Remembers what the screens showed, so the next "Annuler" puts it back.</summary>
    private void KeepUndo(IEnumerable<string> monitors) =>
        _undo = monitors.ToDictionary(m => m, m => { var a = Assignment(m); return (a.ItemId, a.PlaylistId, a.PlaylistIndex); });

    /// <summary>Puts back the wallpapers shown before the last change made from the window.</summary>
    public bool Undo()
    {
        if (_undo == null) return false;
        foreach (var (m, was) in _undo)
        {
            var a = Assignment(m);
            a.ItemId = was.Item != null && Library.Get(was.Item) != null ? was.Item : a.ItemId;
            a.PlaylistId = was.Playlist; a.PlaylistIndex = was.Index;
            _lastRotate[m] = DateTime.UtcNow;
            if (_windows.ContainsKey(m)) LoadOn(m);
        }
        _undo = null;
        SaveSettings();
        StateChanged?.Invoke();
        return true;
    }

    public void Apply(string itemId, string monitorId)
    {
        var targets = monitorId == "all" ? Screen.AllScreens.Select(s => s.DeviceName).ToList() : new List<string> { monitorId };
        KeepUndo(targets);
        foreach (var m in targets)
        {
            var a = Assignment(m);
            a.ItemId = itemId;
            a.PlaylistId = null;
            LoadOn(m);
        }
        SaveSettings();
        Library.Save();
        StateChanged?.Invoke();
    }

    public void ApplyPlaylist(string playlistId, string monitorId)
    {
        var targets = monitorId == "all" ? Screen.AllScreens.Select(s => s.DeviceName).ToList() : new List<string> { monitorId };
        KeepUndo(targets);
        foreach (var m in targets)
        {
            var a = Assignment(m);
            a.PlaylistId = playlistId;
            a.PlaylistIndex = 0;
            _lastRotate[m] = DateTime.UtcNow;
            LoadOn(m);
        }
        SaveSettings();
        StateChanged?.Invoke();
    }

    public void Next(string? monitorId = null)
    {
        foreach (var m in monitorId == null ? _windows.Keys.ToList() : new List<string> { monitorId })
        {
            var a = Assignment(m);
            if (a.PlaylistId != null)
            {
                var p = Library.Playlists.FirstOrDefault(x => x.Id == a.PlaylistId);
                if (p == null || p.ItemIds.Count == 0) continue;
                a.PlaylistIndex = p.Shuffle && p.ItemIds.Count > 1
                    ? (a.PlaylistIndex + Random.Shared.Next(1, p.ItemIds.Count)) % p.ItemIds.Count
                    : (a.PlaylistIndex + 1) % p.ItemIds.Count;
            }
            else
            {
                // No playlist: cycle through favourites, or the whole library.
                var pool = Library.All.Where(i => i.Favorite).ToList();
                if (pool.Count < 2) pool = Library.All;
                var idx = pool.FindIndex(i => i.Id == a.ItemId);
                a.ItemId = pool[(idx + 1) % pool.Count].Id;
            }
            _lastRotate[m] = DateTime.UtcNow;
            LoadOn(m);
        }
        SaveSettings();
        StateChanged?.Invoke();
    }

    /// <summary>Shows this item again on every screen that has it (its file changed).</summary>
    public void ReloadItem(string itemId)
    {
        foreach (var w in _windows.Values.Where(w => w.CurrentItemId == itemId).ToList()) LoadOn(w.MonitorId);
    }

    /// <summary>Live customisation: pushes new settings to every surface showing this item.</summary>
    public void UpdateItemSettings(string itemId, JsonObject settings)
    {
        var item = Library.Get(itemId);
        if (item == null) return;
        item.Settings = settings;
        var msg = new JsonObject { ["t"] = "settings", ["settings"] = settings.DeepClone() }.ToJsonString();
        foreach (var w in _windows.Values.Where(w => w.CurrentItemId == itemId)) w.Post(msg);
        Library.Save();
    }

    public void OnItemRemoved(string itemId)
    {
        foreach (var (m, a) in Settings.Monitors)
            if (a.ItemId == itemId) { a.ItemId = "shader-aurora"; LoadOn(m); }
        SaveSettings();
        StateChanged?.Invoke();
    }

    public void SetManualPause(bool paused)
    {
        ManualPause = paused;
        _ = ApplyPauseAsync();
    }

    public void UpdateSettings(AppSettings s)
    {
        s.Monitors = Settings.Monitors;
        s.FirstRunDone = true;
        bool masterChanged = s.MuteAll != Settings.MuteAll || s.SlowBlend != Settings.SlowBlend || Math.Abs(s.MasterVolume - Settings.MasterVolume) > 0.0001;
        bool fpsChanged = s.FpsLimit != Settings.FpsLimit || Math.Abs(s.RenderScale - Settings.RenderScale) > 0.001;
        bool startupChanged = s.StartWithWindows != Settings.StartWithWindows;
        Lang.Setting = s.Language ?? "auto";
        Settings = s;
        SaveSettings();
        if (fpsChanged)
        {
            var msg = new JsonObject { ["t"] = "fps", ["fps"] = s.FpsLimit, ["renderScale"] = s.RenderScale }.ToJsonString();
            foreach (var w in _windows.Values) w.Post(msg);
        }
        if (startupChanged) Startup.Set(s.StartWithWindows);
        if (masterChanged) PushMaster();
        if (!s.GameMode && _gamePaused.Count > 0) { _gamePaused.Clear(); _ = ApplyPauseAsync(); }
        _hotkeys?.Enable(s.Hotkeys);
        if (!s.PauseOnBattery && _batteryPaused) { _batteryPaused = false; _ = ApplyPauseAsync(); }
        if (s.LockScreenSync) _ = SyncLockScreenAsync();
        _scheduleSlot = null; // a new schedule applies at once
        RotateTick();
        if (Library.EnforceCache(s.CacheLimitMB)) Library.Save();
        StateChanged?.Invoke();
    }

    public ISet<string> InUse()
    {
        var set = _windows.Values.Select(w => w.CurrentItemId).Where(i => i != null).Cast<string>().ToHashSet();
        foreach (var a in Settings.Monitors.Values)
        {
            if (a.ItemId != null) set.Add(a.ItemId);
            if (a.PlaylistId != null && Library.Playlists.FirstOrDefault(p => p.Id == a.PlaylistId) is { } pl) set.UnionWith(pl.ItemIds);
        }
        return set;
    }

    public void SaveSettings() => Json.Save(Paths.SettingsFile, Settings);

    // ---------------- timers ----------------

    private async Task BatteryTick()
    {
        // only a laptop actually unplugged: a desktop reports Online or Unknown
        bool on = Settings.PauseOnBattery && SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Offline;
        if (on == _batteryPaused) return;
        _batteryPaused = on;
        await ApplyPauseAsync();
    }

    private async Task GameTick()
    {
        if (!Settings.GameMode) return;
        var fs = GameModeWatcher.FullscreenMonitor();
        var newSet = new HashSet<string>();
        if (fs != null)
        {
            if (Settings.PauseAllMonitors) foreach (var k in _windows.Keys) newSet.Add(k);
            else newSet.Add(fs);
        }
        if (newSet.SetEquals(_gamePaused)) return;
        _gamePaused.Clear();
        foreach (var k in newSet) _gamePaused.Add(k);
        await ApplyPauseAsync();
    }

    /// <summary>Stops drawing on monitors that windows cover completely; resumes them as soon as any part shows.</summary>
    private void ApplyHidden()
    {
        if (_occlusion == null) return;
        foreach (var (id, w) in _windows) w.SetHidden(_occlusion.Hidden.Contains(id));
        UpdateStreaming();
    }

    private async Task ApplyPauseAsync()
    {
        foreach (var (id, w) in _windows)
            await w.SetPausedAsync(Still(id));
        UpdateStreaming();
        StateChanged?.Invoke();
    }

    private string? _scheduleSlot;
    private DateTime _lockSynced;
    public string? LockScreenError { get; private set; }

    /// <summary>Puts a picture of the main screen on the Windows lock screen, a few seconds after the wallpaper changed.</summary>
    public async Task SyncLockScreenAsync()
    {
        if (!Settings.LockScreenSync) return;
        var stamp = _lockSynced = DateTime.UtcNow;
        await Task.Delay(4000); // let the new wallpaper fade in
        if (stamp != _lockSynced || !Settings.LockScreenSync) return;
        var main = Screen.PrimaryScreen?.DeviceName;
        if (main == null || !_windows.TryGetValue(main, out var w) || w.IsPausedSurface) return;
        // the lock screen keeps the file it was given: alternate between two names so Windows sees a new picture
        var file = System.IO.Path.Combine(Paths.Local, $"lockscreen-{(DateTime.UtcNow.Ticks / 10_000_000) % 2}.jpg");
        if (!await w.CaptureAsync(file)) return;
        try
        {
            var sf = await Windows.Storage.StorageFile.GetFileFromPathAsync(file);
            await Windows.System.UserProfile.LockScreen.SetImageFileAsync(sf);
            LockScreenError = null;
        }
        catch (Exception e)
        {
            LockScreenError = e.Message;
            Paths.Log("Lock screen: " + e.Message);
        }
    }

    /// <summary>The wallpaper the schedule wants now, and which part of the day it is.</summary>
    private (string Slot, string? Item) ScheduleNow()
    {
        var s = Settings.Schedule; int h = DateTime.Now.Hour;
        var order = new (string Slot, string? Item, int From)[] { ("morning", s.Morning, 6), ("day", s.Day, 10), ("evening", s.Evening, 18), ("night", s.Night, 22) };
        int cur = h >= 22 || h < 6 ? 3 : h >= 18 ? 2 : h >= 10 ? 1 : 0;
        // an empty slot keeps the wallpaper of the slot before it
        for (int k = 0; k < 4; k++)
        {
            var o = order[(cur - k + 4) % 4];
            if (!string.IsNullOrEmpty(o.Item) && Library.Get(o.Item) != null) return (order[cur].Slot, o.Item);
        }
        return (order[cur].Slot, null);
    }

    private void ScheduleTick()
    {
        if (!Settings.Schedule.Enabled) { _scheduleSlot = null; return; }
        var (slot, item) = ScheduleNow();
        if (slot == _scheduleSlot || item == null) return;
        _scheduleSlot = slot;
        bool changed = false;
        foreach (var s in Screen.AllScreens)
        {
            var a = Assignment(s.DeviceName);
            if (a.ItemId == item && a.PlaylistId == null) continue;
            a.ItemId = item; a.PlaylistId = null; changed = true;
            LoadOn(s.DeviceName);
        }
        if (!changed) return;
        SaveSettings();
        StateChanged?.Invoke();
    }

    private void RotateTick()
    {
        ScheduleTick();
        var now = DateTime.UtcNow;
        foreach (var (m, a) in Settings.Monitors.ToList())
        {
            if (a.PlaylistId == null || !_windows.ContainsKey(m)) continue;
            if (Still(m)) continue;
            var p = Library.Playlists.FirstOrDefault(x => x.Id == a.PlaylistId);
            if (p == null || p.ItemIds.Count < 2 || p.IntervalMinutes <= 0) continue;
            if (!_lastRotate.TryGetValue(m, out var last)) { _lastRotate[m] = now; continue; }
            if ((now - last).TotalMinutes >= p.IntervalMinutes) Next(m);
        }
    }

    private void UpdateStreaming()
    {
        var active = _windows.Values.Where(w => !w.IsPausedSurface).ToList();
        bool audio = active.Any(w => w.NeedsAudio && !w.IsHidden) || _uiAudio;
        bool mouse = active.Any(w => w.NeedsMouse && !w.IsHidden);
        Widgets.Data.SetWanted(active.SelectMany(w => w.Feeds).Concat(_uiFeeds));
        UpdateHook();
        _audioWanted = audio;
        if (audio) _audio.Start(); else _audio.Stop();
        if (audio || mouse) { if (!_streamTimer.IsEnabled) _streamTimer.Start(); }
        else _streamTimer.Stop();
    }

    private bool _audioWanted;
    private int _streamTicks;

    private void StreamTick()
    {
        // no output device at the moment (all unplugged): try again every few seconds
        if (_audioWanted && !_audio.Running && ++_streamTicks % 90 == 0) _audio.Start();
        string? audioMsg = null;
        if (_audio.Running)
        {
            var (bands, bass, mid, high) = _audio.Sample();
            audioMsg = new JsonObject
            {
                ["t"] = "audio",
                ["b"] = new JsonArray(bands.Select(b => (JsonNode)b).ToArray()),
                ["bass"] = bass, ["mid"] = mid, ["high"] = high,
            }.ToJsonString();
            if (_uiAudio) AudioForUi?.Invoke(audioMsg);
        }
        Native.GetCursorPos(out var p);
        foreach (var w in _windows.Values)
        {
            if (w.IsPausedSurface) continue;
            if (audioMsg != null && w.NeedsAudio) w.Post(audioMsg);
            if (w.NeedsMouse)
            {
                var b = w.Bounds2;
                float x = (p.X - b.X) / (float)b.Width, y = (p.Y - b.Y) / (float)b.Height;
                x = MathF.Round(Math.Clamp(x, -0.5f, 1.5f), 4); y = MathF.Round(Math.Clamp(y, -0.5f, 1.5f), 4);
                if (_lastMouse.TryGetValue(w.MonitorId, out var lm) && lm.x == x && lm.y == y) continue;
                _lastMouse[w.MonitorId] = (x, y);
                w.Post($"{{\"t\":\"mouse\",\"x\":{x.ToString(System.Globalization.CultureInfo.InvariantCulture)},\"y\":{y.ToString(System.Globalization.CultureInfo.InvariantCulture)}}}");
            }
        }
    }

    // ---------------- widgets ----------------

    public void SetUiFeeds(IEnumerable<string> feeds, bool audio)
    {
        _uiFeeds = feeds.ToHashSet();
        _uiAudio = audio;
        UpdateStreaming();
        foreach (var f in _uiFeeds)
            if (Widgets.Data.Last(f) is { } d) DataForUi?.Invoke(f, d);
    }

    private void OnData(string name, JsonNode data)
    {
        string? msg = null;
        foreach (var w in _windows.Values)
        {
            if (w.IsPausedSurface || !w.Feeds.Contains(name)) continue;
            msg ??= new JsonObject { ["t"] = "data", ["name"] = name, ["data"] = data.DeepClone() }.ToJsonString();
            w.Post(msg);
        }
        if (_uiFeeds.Contains(name)) DataForUi?.Invoke(name, data);
    }

    /// <summary>Gives a surface the latest value of each feed it listens to.</summary>
    private void PushFeeds(WallpaperWindow w)
    {
        foreach (var f in w.Feeds)
            if (Widgets.Data.Last(f) is { } d)
                w.Post(new JsonObject { ["t"] = "data", ["name"] = f, ["data"] = d.DeepClone() }.ToJsonString());
    }

    private void OnLayoutChanged(string itemId, JsonArray widgets, object? origin)
    {
        var msg = new JsonObject { ["t"] = "widgets", ["itemId"] = itemId, ["widgets"] = widgets }.ToJsonString();
        foreach (var w in _windows.Values)
            if (w.CurrentItemId == itemId && !ReferenceEquals(w, origin)) w.Post(msg);
    }

    private async Task<object?> SurfaceCommand(string cmd, System.Text.Json.JsonElement args, WallpaperWindow w)
    {
        if (cmd == "wAction" && args.TryGetProperty("action", out var act) && act.TryGetProperty("kind", out var k) && k.GetString() == "hikari")
        {
            HikariAction(w.MonitorId, act.TryGetProperty("arg", out var arg) ? arg.GetString() ?? "" : "");
            return null;
        }
        return await Widgets.HandleAsync(cmd, args, w, w, null);
    }

    private void OnHotkey(string what)
    {
        var under = Screen.FromPoint(Cursor.Position).DeviceName;
        switch (what)
        {
            case "next": KeepUndo(_windows.Keys); Next(); break;
            case "pause":
                SetManualPause(!ManualPause);
                StateChanged?.Invoke();
                Notice?.Invoke(ManualPause ? Lang.T("Fonds en pause", "Wallpapers paused") : Lang.T("Fonds relancés", "Wallpapers resumed"));
                break;
            case "fav":
            {
                var item = _windows.TryGetValue(under, out var w) && w.CurrentItemId != null ? Library.Get(w.CurrentItemId) : null;
                if (item == null) return;
                HikariAction(under, "fav");
                StateChanged?.Invoke();
                Notice?.Invoke(item.Favorite ? Lang.T($"« {item.Title} » ajouté aux favoris", $"\"{item.Title}\" added to favourites") : Lang.T($"« {item.Title} » retiré des favoris", $"\"{item.Title}\" removed from favourites"));
                break;
            }
        }
    }

    /// <summary>Buttons of the "Hikari" widget.</summary>
    public void HikariAction(string? monitorId, string what)
    {
        switch (what)
        {
            case "next": Next(monitorId); break;
            case "random":
            {
                foreach (var m in monitorId == null ? _windows.Keys.ToList() : new List<string> { monitorId })
                {
                    var pool = Library.All.Where(i => i.Id != Assignment(m).ItemId).ToList();
                    if (pool.Count == 0) continue;
                    var a = Assignment(m);
                    a.ItemId = pool[Random.Shared.Next(pool.Count)].Id;
                    a.PlaylistId = null;
                    LoadOn(m);
                }
                SaveSettings();
                StateChanged?.Invoke();
                break;
            }
            case "fav":
            {
                var id = monitorId != null && _windows.TryGetValue(monitorId, out var w) ? w.CurrentItemId : null;
                var item = id != null ? Library.Get(id) : null;
                if (item != null) { item.Favorite = !item.Favorite; Library.Save(); }
                break;
            }
            case "edit": _ = BeginDesktopEditAsync(monitorId); break;
            case "open": OpenUiRequested?.Invoke(); break;
        }
    }

    /// <summary>Lifts one screen's wallpaper above everything so its widgets can be edited in place.</summary>
    public async Task BeginDesktopEditAsync(string? monitorId, string? itemId = null, bool cut = false)
    {
        monitorId ??= Screen.FromPoint(Cursor.Position).DeviceName;
        if (!_windows.TryGetValue(monitorId, out var w)) return;
        foreach (var other in _windows.Values.Where(x => x.Editing && x != w)) other.EndEdit();
        if (itemId != null && itemId != w.CurrentItemId) Apply(itemId, monitorId);
        var item = w.CurrentItemId != null ? Library.Get(w.CurrentItemId) : null;
        if (item == null) return;
        var init = new JsonObject
        {
            ["itemId"] = item.Id, ["title"] = item.Title, ["own"] = item.Widgets != null,
            ["widgets"] = Widgets.LayoutFor(item), ["cut"] = cut,
        };
        await w.BeginEditAsync(init);
        UpdateHook();
        StateChanged?.Invoke();
    }

    public void EndDesktopEdit()
    {
        foreach (var w in _windows.Values.Where(x => x.Editing)) w.EndEdit();
    }

    /// <summary>Clickable areas of one surface, frozen so the hook thread can read them without touching UI objects.</summary>
    private sealed record HitZone(WallpaperWindow W, System.Drawing.Rectangle Bounds, System.Drawing.Rectangle[] Rects);
    private volatile HitZone[] _zones = Array.Empty<HitZone>();

    private void UpdateHook()
    {
        _zones = _windows.Values.Where(w => !w.Editing && !w.IsPausedSurface && w.Hits.Count > 0)
            .Select(w => new HitZone(w, w.Bounds2, w.Hits.ToArray())).ToArray();
        _hook.Enable(_zones.Length > 0);
    }

    /// <summary>Safe on any thread: reads only the frozen zones.</summary>
    private (WallpaperWindow w, int x, int y)? HitTest(int x, int y)
    {
        foreach (var z in _zones)
        {
            if (!z.Bounds.Contains(x, y)) continue;
            int rx = x - z.Bounds.X, ry = y - z.Bounds.Y;
            foreach (var r in z.Rects) if (r.Contains(rx, ry)) return (z.W, rx, ry);
        }
        return null;
    }

    /// <summary>Hands a message to a surface from the hook thread without waiting for the UI thread.</summary>
    private void PostLater(WallpaperWindow w, string json) => _dispatcher.BeginInvoke(DispatcherPriority.Input, () => w.Post(json));

    private static string Pt(string t, int x, int y, int d = 0) => $"{{\"t\":\"{t}\",\"x\":{x},\"y\":{y},\"d\":{d}}}";

    // Called on the hook thread, while Windows holds the mouse of the whole PC: only quick checks here,
    // everything else is handed to the UI thread.
    private bool OnMouse(MouseHook.Kind kind, int x, int y, int wheel)
    {
        if (kind == MouseHook.Kind.Up)
        {
            var pz = _pressZone;
            _pressZone = null;
            if (pz != null) PostLater(pz.W, Pt("click", x - pz.Bounds.X, y - pz.Bounds.Y));
            return true;
        }
        if (kind == MouseHook.Kind.Move)
        {
            // hover only matters over a widget (or when leaving one): the rest of the screen costs a few rectangle checks
            if (HitTest(x, y) == null && !_hoverOn) return false;
            System.Threading.Interlocked.Exchange(ref _hoverPos, ((long)x << 32) | (uint)y);
            // one pending update at a time, it reads the latest position: a fast mouse never queues work
            if (System.Threading.Interlocked.Exchange(ref _hoverQueued, 1) == 0) _dispatcher.BeginInvoke(DispatcherPriority.Input, Hover);
            return false;
        }
        if (HitTest(x, y) is not { } h || !MouseHook.IsDesktopAt(x, y)) return false;
        if (kind == MouseHook.Kind.Down)
        {
            _pressZone = _zones.FirstOrDefault(z => z.W == h.w);
            PostLater(h.w, Pt("press", h.x, h.y));
            return true;
        }
        if (kind == MouseHook.Kind.Wheel) { PostLater(h.w, Pt("wheel", h.x, h.y, wheel)); return true; }
        return false;
    }

    /// <summary>UI thread: hover state from the latest cursor position.</summary>
    private void Hover()
    {
        System.Threading.Interlocked.Exchange(ref _hoverQueued, 0);
        long pos = System.Threading.Interlocked.Read(ref _hoverPos);
        int x = (int)(pos >> 32), y = (int)pos;
        if (HitTest(x, y) is { } hv && MouseHook.IsDesktopAt(x, y))
        {
            if (_hoverWin != null && _hoverWin != hv.w) _hoverWin.Post(Pt("hover", -1, -1));
            _hoverWin = hv.w; _hoverOn = true;
            hv.w.Post(Pt("hover", hv.x, hv.y));
        }
        else if (_hoverWin != null) { _hoverWin.Post(Pt("hover", -1, -1)); _hoverWin = null; _hoverOn = false; }
        else _hoverOn = false;
    }

    public void Dispose()
    {
        Slow.CancelAll();
        _streamTimer.Stop(); _gameTimer.Stop(); _rotateTimer.Stop();
        _hotkeys?.Dispose();
        _audio.Dispose();
        _hook.Dispose();
        Widgets.Data.Dispose();
        _shell.Dispose();
        _occlusion?.Dispose();
        foreach (var w in _windows.Values) { try { w.Close(); w.Dispose(); } catch { } }
        _windows.Clear();
        DesktopHost.RefreshSystemWallpaper();
    }
}

/// <summary>Hidden top-level window that hears "TaskbarCreated" (Explorer restarted) so surfaces get re-attached.</summary>
internal sealed class ShellWatcher : NativeWindow, IDisposable
{
    private readonly uint _taskbarCreated = Native.RegisterWindowMessage("TaskbarCreated");
    private readonly Action _onRestart;
    public ShellWatcher(Action onRestart)
    {
        _onRestart = onRestart;
        CreateHandle(new CreateParams { Caption = "HikariShellWatcher", Style = 0, ExStyle = (int)Native.WS_EX_TOOLWINDOW });
    }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == (int)_taskbarCreated) _onRestart();
        base.WndProc(ref m);
    }
    public void Dispose() => DestroyHandle();
}
