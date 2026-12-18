using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Hikari.Core;
using Microsoft.Web.WebView2.Core;

namespace Hikari.UI;

/// <summary>JSON-RPC between the library page and the engine. Page → {id, cmd, args}; host → {t:"reply"|"event", ...}.</summary>
internal sealed class UiBridge : IDisposable
{
    private readonly CoreWebView2 _core;
    private readonly WallpaperManager _mgr;
    private readonly Sources _sources;
    private readonly MainWindow _window;
    private static readonly ConcurrentDictionary<string, CancellationTokenSource> Downloads = new();
    private CancellationTokenSource? _searchCts;

    public UiBridge(CoreWebView2 core, WallpaperManager mgr, MainWindow window)
    {
        _core = core;
        _mgr = mgr;
        _window = window;
        _sources = new Sources(() => _mgr.Settings);
        Taste.Shared.Enabled = _mgr.Settings.Personalize;
        _core.WebMessageReceived += OnMessage;
        _mgr.StateChanged += OnStateChanged;
        _mgr.Slow.Changed += OnSmooth;
        _mgr.Library.Changed += OnLibraryChanged;
        _mgr.DataForUi += OnData;
        _mgr.AudioForUi += OnAudio;
        _mgr.Widgets.LayoutChanged += OnLayout;
        _mgr.Widgets.PresetsChanged += OnPresets;
        _mgr.Updater.Changed += OnUpdate;
        if (_mgr.Occlusion != null) _mgr.Occlusion.Probe += CheckHidden;
        _window.StateChanged += OnWindowEvent;
        _window.Activated += OnWindowEvent;
        _window.LocationChanged += OnWindowEvent;
        _hideTimer = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromSeconds(1.5) };
        _hideTimer.Tick += (_, _) => { _hideTimer.Stop(); if (IsHiddenNow()) SetUiHidden(true); };
        _pollTimer = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
        _pollTimer.Tick += (_, _) => CheckHidden();
        _pollTimer.Start();
    }

    // ---- the window stops animating while nobody can see it (minimized or covered), and resumes at once ----
    private readonly System.Windows.Threading.DispatcherTimer _hideTimer, _pollTimer;
    private bool _uiHidden;
    private void OnWindowEvent(object? s, EventArgs e) => CheckHidden();
    private bool IsHiddenNow() =>
        _mgr.Occlusion?.IsWindowHidden(new System.Windows.Interop.WindowInteropHelper(_window).Handle) ?? _window.WindowState == System.Windows.WindowState.Minimized;
    private void CheckHidden()
    {
        bool hidden;
        try { hidden = IsHiddenNow(); } catch { hidden = false; }
        if (!hidden) { _hideTimer.Stop(); SetUiHidden(false); }
        else if (!_uiHidden && !_hideTimer.IsEnabled) _hideTimer.Start();
    }
    private void SetUiHidden(bool v)
    {
        if (v == _uiHidden) return;
        _uiHidden = v;
        Emit("uiHidden", v);
    }

    private void OnUpdate() => Emit("update", _mgr.Updater.Snapshot());

    private void OnData(string name, JsonNode data) => Emit("data", new { name, data });
    private void OnAudio(string raw)
    {
        try { _core.PostWebMessageAsJson("{\"t\":\"event\",\"name\":\"audio\",\"data\":" + raw + "}"); } catch { }
    }
    private void OnLayout(string itemId, JsonArray widgets, object? origin)
    {
        if (origin != null) Emit("widgets", new { itemId, widgets });
    }
    private void OnPresets() => Emit("presets", _mgr.Widgets.PresetsJson());

    private sealed class Owner : System.Windows.Forms.IWin32Window { public IntPtr Handle { get; init; } }

    public void Dispose()
    {
        Taste.Shared.SaveNow();
        _mgr.StateChanged -= OnStateChanged;
        _mgr.Slow.Changed -= OnSmooth;
        _mgr.Library.Changed -= OnLibraryChanged;
        _mgr.DataForUi -= OnData;
        _mgr.AudioForUi -= OnAudio;
        _mgr.Widgets.LayoutChanged -= OnLayout;
        _mgr.Widgets.PresetsChanged -= OnPresets;
        _mgr.Updater.Changed -= OnUpdate;
        if (_mgr.Occlusion != null) _mgr.Occlusion.Probe -= CheckHidden;
        _window.StateChanged -= OnWindowEvent;
        _window.Activated -= OnWindowEvent;
        _window.LocationChanged -= OnWindowEvent;
        _hideTimer.Stop(); _pollTimer.Stop();
        _mgr.SetUiFeeds(Array.Empty<string>(), false);
        _searchCts?.Cancel();
    }

    private void OnStateChanged() => Emit("state", new { monitors = _mgr.MonitorsState().ToList(), paused = _mgr.ManualPause });
    // progress comes a few times a second from ffmpeg: at most 4 updates a second reach the page
    private long _smoothAt;
    private void OnSmooth()
    {
        var now = Environment.TickCount64;
        bool busy = _mgr.Slow.Busy;
        if (busy && now - _smoothAt < 250) return;
        _smoothAt = now;
        _window.Dispatcher.InvokeAsync(() => Emit("smooth", _mgr.Slow.Snapshot()));
    }

    private void OnLibraryChanged() => _window.Dispatcher.InvokeAsync(() => Emit("library", LibraryJson()));

    private void Emit(string name, object data)
    {
        try { _core.PostWebMessageAsJson(Json.Serialize(new { t = "event", name, data })); } catch { }
    }

    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string? id = null;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            id = root.TryGetProperty("id", out var idEl) ? idEl.ToString() : null;
            var cmd = root.GetProperty("cmd").GetString()!;
            var args = root.TryGetProperty("args", out var a) ? a.Clone() : default;
            var files = e.AdditionalObjects?.OfType<CoreWebView2File>().Select(f => f.Path).ToList();
            var result = await Handle(cmd, args, files);
            if (id != null) Reply(id, true, result, null);
        }
        catch (Exception ex)
        {
            Paths.Log("UI cmd: " + ex);
            if (id != null) Reply(id, false, null, ex.Message);
        }
    }

    private void Reply(string id, bool ok, object? data, string? error)
    {
        try { _core.PostWebMessageAsJson(Json.Serialize(new { t = "reply", id, ok, data, error })); } catch { }
    }

    /// <summary>Discover with « Sans IA »: wallpapers that say they were made with AI are left out.</summary>
    private IEnumerable<RemoteItem> NoAi(IEnumerable<RemoteItem> items) => _mgr.Settings.HideAi ? items.Where(r => !Sources.LooksAi(r)) : items;

    private List<object> Shape(IEnumerable<RemoteItem> items) => items.Select(r => (object)new
    {
        r.Source, r.RemoteId, r.Title, r.Type, r.Thumb, r.Preview, r.Url, r.Width, r.Height, r.Author, r.Page, r.Via,
        libraryId = _mgr.Library.FindRemote(r.Source, r.RemoteId)?.Id,
    }).ToList();

    private static Taste.Thing ThingOf(WallpaperItem i) => new(i.Source, i.RemoteId ?? i.Id, i.Title, i.Type, i.Width, i.Height);

    private static string Str(JsonElement a, string name, string def = "") =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : def;
    private static int Int(JsonElement a, string name, int def = 0) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt32() : def;
    private static bool Bool(JsonElement a, string name) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;

    private async Task<object?> Handle(string cmd, JsonElement a, List<string>? files)
    {
        var lib = _mgr.Library;
        switch (cmd)
        {
            case "getState":
                _mgr.Updater.CheckIfStale(TimeSpan.FromMinutes(5));
                return new
                {
                    settings = _mgr.Settings,
                    monitors = _mgr.MonitorsState().ToList(),
                    library = LibraryJson(),
                    playlists = lib.Playlists,
                    presets = _mgr.Widgets.PresetsJson(),
                    paused = _mgr.ManualPause,
                    cacheBytes = lib.CacheBytes,
                    version = Updater.CurrentVersion,
                    update = _mgr.Updater.Snapshot(),
                    canUndo = _mgr.CanUndo,
                    lockScreenError = _mgr.LockScreenError,
                    tasteSignals = Taste.Shared.Signals,
                    smoothJobs = _mgr.Slow.Snapshot(),
                };

            // ---- smooth slow motion ----
            case "smoothStart":
            {
                if (YouTube.Find("ffmpeg.exe") == null) return new { needTools = true };
                var job = _mgr.Slow.Start(Str(a, "id"), a.TryGetProperty("speed", out var sp) ? sp.GetDouble() : 0.5);
                return new { started = job != null, already = job == null };
            }
            case "smoothInstall":
                await YouTube.InstallToolsAsync(CancellationToken.None, ffmpegOnly: true);
                return new { ok = YouTube.Find("ffmpeg.exe") != null };
            case "smoothCancel": _mgr.Slow.Cancel(Str(a, "job")); return true;
            case "smoothClear": _mgr.Slow.ClearFinished(); return true;
            case "smoothJobs": return _mgr.Slow.Snapshot();
            case "smoothRemove":
            {
                var it = lib.Get(Str(a, "id"));
                if (it == null) return false;
                SlowMotion.DeleteFile(it);
                lib.Save();
                _mgr.ReloadItem(it.Id);
                return true;
            }

            case "updCheck":
                await _mgr.Updater.CheckAsync();
                return _mgr.Updater.Snapshot();

            case "updInstall":
                await _mgr.Updater.InstallAsync();
                return null;

            case "updSeen":
                _mgr.Updater.JustUpdated = null;
                return null;

            case "search":
            {
                _searchCts?.Cancel();
                _searchCts = new CancellationTokenSource();
                var source = Str(a, "source");
                var query = Str(a, "query");
                int page = Math.Max(1, Int(a, "page", 1));
                var orientation = Str(a, "orientation", "landscape");
                var token = _searchCts.Token;
                if (page == 1 && query.Trim().Length > 0) Taste.Shared.RecordSearch(query);
                SearchResult res;
                if (source == "foryou")
                {
                    // "Pour toi": themes chosen from the user's taste, searched on every site of this kind, then ranked
                    var kind = Str(a, "kind", "video") == "image" ? "image" : "video";
                    Taste.Shared.SeedFrom(lib.All);
                    var down = new System.Collections.Concurrent.ConcurrentDictionary<string, byte>();
                    var (picks, more) = await Taste.Shared.RecommendAsync(kind, orientation, page, query,
                        async (q, p) =>
                        {
                            var r = await _sources.SearchEverySiteAsync(kind, q, p, orientation, TimeSpan.FromSeconds(5), token);
                            foreach (var d in r.Down) down[d] = 0;
                            return r.Items;
                        },
                        r => lib.FindRemote(r.Source, r.RemoteId) != null);
                    foreach (var p in picks) p.Item.Via = p.Via;
                    res = new SearchResult { Items = picks.Select(p => p.Item).ToList(), HasMore = more, Down = down.Keys.ToList() };
                }
                else
                {
                    // the page fills in site by site: each answer is shown at once, the slowest site no longer holds the others back
                    var stream = Int(a, "stream", 0);
                    Action<SearchResult>? part = stream == 0 ? null : r =>
                    {
                        var items = Shape(NoAi(r.Items));
                        _window.Dispatcher.InvokeAsync(() => { if (!token.IsCancellationRequested) Emit("searchPart", new { stream, items }); });
                    };
                    res = await _sources.SearchAsync(source, query, page, orientation, Str(a, "sort", "top"), token, part);
                }
                return new
                {
                    items = Shape(NoAi(res.Items)),
                    res.HasMore, res.Error, res.Down,
                };
            }

            case "download":
            {
                var r = a.GetProperty("item").Deserialize<RemoteItem>(Json.Options)!;
                var key = r.Source + ":" + r.RemoteId;
                var cts = new CancellationTokenSource();
                if (!Downloads.TryAdd(key, cts)) throw new InvalidOperationException("Déjà en cours de téléchargement");
                try
                {
                    var item = await lib.DownloadAsync(r, r.Url, _mgr.Settings.CacheLimitMB,
                        p => _window.Dispatcher.InvokeAsync(() => Emit("download", new { key, progress = p })), cts.Token);
                    var monitor = Str(a, "apply");
                    if (monitor != "") _mgr.Apply(item.Id, monitor);
                    var thing = new Taste.Thing(r.Source, r.RemoteId, r.Title, r.Type, r.Width, r.Height, Str(a, "query"), r.Via);
                    Taste.Shared.Record("download", thing);
                    if (monitor != "") Taste.Shared.Record("apply", thing);
                    return ItemJson(item);
                }
                finally { Downloads.TryRemove(key, out _); }
            }

            case "ytTools":
                return YouTube.ToolsState();

            case "ytInstallTools":
                await YouTube.InstallToolsAsync(CancellationToken.None);
                return YouTube.ToolsState();

            case "ytInfo":
            {
                var url = Str(a, "url").Trim();
                if (!YouTube.IsYouTubeUrl(url)) throw new InvalidOperationException("Ce n'est pas un lien YouTube.");
                try
                {
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(45));
                    return await YouTube.GetInfoAsync(url, cts.Token);
                }
                catch (YouTube.ToolsMissingException) { return new { needTools = true, tools = YouTube.ToolsState() }; }
            }

            case "ytDownload":
            {
                var url = Str(a, "url").Trim();
                var info = a.GetProperty("info").Deserialize<YouTube.Info>(Json.Options)!;
                double start = a.GetProperty("start").GetDouble(), end = a.GetProperty("end").GetDouble();
                if (end - start < 1) throw new InvalidOperationException("Choisis un passage d'au moins une seconde.");
                var key = "youtube:" + info.Id;
                var cts = new CancellationTokenSource();
                if (!Downloads.TryAdd(key, cts)) throw new InvalidOperationException("Un téléchargement de cette vidéo est déjà en cours");
                try
                {
                    var item = await lib.DownloadYouTubeAsync(url, info, start, end, Int(a, "height", 1080), Bool(a, "audio"), _mgr.Settings.CacheLimitMB,
                        p => _window.Dispatcher.InvokeAsync(() => Emit("download", new { key, progress = p })), cts.Token);
                    var monitor = Str(a, "apply");
                    if (monitor != "") _mgr.Apply(item.Id, monitor);
                    return ItemJson(item);
                }
                catch (YouTube.ToolsMissingException) { throw new InvalidOperationException("yt-dlp ou ffmpeg est introuvable."); }
                finally { Downloads.TryRemove(key, out _); }
            }

            case "cancelDownload":
                if (Downloads.TryGetValue(Str(a, "key"), out var c)) c.Cancel();
                return null;

            case "apply":
                _mgr.Apply(Str(a, "itemId"), Str(a, "monitor", "all"));
                if (lib.Get(Str(a, "itemId")) is { } applied) Taste.Shared.Record("apply", ThingOf(applied));
                return null;

            case "taste":
            {
                // what the user looked at in Discover: shown cards, hovers they stayed on, previews opened
                if (a.TryGetProperty("events", out var evs) && evs.ValueKind == JsonValueKind.Array)
                    foreach (var ev in evs.EnumerateArray().Take(400))
                    {
                        var it = ev.GetProperty("item");
                        var w = it.TryGetProperty("width", out var wv) && wv.ValueKind == JsonValueKind.Number ? wv.GetInt32() : 0;
                        var h = it.TryGetProperty("height", out var hv) && hv.ValueKind == JsonValueKind.Number ? hv.GetInt32() : 0;
                        var thing = new Taste.Thing(Str(it, "source"), Str(it, "remoteId"), Str(it, "title"), Str(it, "type", "video"), w, h,
                            Str(ev, "query") is { Length: > 0 } q ? q : null, Str(it, "via") is { Length: > 0 } via ? via : null);
                        double ms = ev.TryGetProperty("ms", out var mv) && mv.ValueKind == JsonValueKind.Number ? mv.GetDouble() : 0;
                        var kind = Str(ev, "kind");
                        if (kind is "impression" or "dwell" or "open" or "look" or "dislike") Taste.Shared.Record(kind, thing, ms);
                    }
                return null;
            }

            case "themeCovers":
            {
                // one picture per mood card, fetched together
                var themes = a.TryGetProperty("themes", out var tl) && tl.ValueKind == JsonValueKind.Array
                    ? tl.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).Take(24).ToList() : new List<string>();
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(12));
                var found = await Task.WhenAll(themes.Select(t => _sources.ThemeCoversAsync(t, cts.Token)));
                // the same picture can top two moods: each card gets its best one not already shown on another card
                var used = new HashSet<string>();
                var covers = new Dictionary<string, string>();
                for (int i = 0; i < themes.Count; i++)
                    if (found[i].FirstOrDefault(u => !used.Contains(u)) is { } pick) { used.Add(pick); covers[themes[i]] = pick; }
                return covers;
            }

            case "tasteSeed":
                // first launch: the themes the user picked
                if (a.TryGetProperty("themes", out var th) && th.ValueKind == JsonValueKind.Array)
                    Taste.Shared.SeedThemes(th.EnumerateArray().Select(x => x.GetString() ?? "").Take(12));
                return null;

            case "tasteMoreLike":
            {
                // "Plus comme ça": a strong like, and the words to search for its like
                var it = a.GetProperty("item");
                var thing = new Taste.Thing(Str(it, "source"), Str(it, "remoteId"), Str(it, "title"), Str(it, "type", "video"),
                    it.TryGetProperty("width", out var mw) && mw.ValueKind == JsonValueKind.Number ? mw.GetInt32() : 0,
                    it.TryGetProperty("height", out var mh) && mh.ValueKind == JsonValueKind.Number ? mh.GetInt32() : 0,
                    null, Str(it, "via") is { Length: > 0 } v ? v : null);
                Taste.Shared.Record("more", thing);
                return new { query = Taste.Shared.MoreLike(thing) };
            }

            case "uiError":
                Paths.Log($"UI error ({Str(a, "where")}): {Str(a, "message")}");
                return null;

            case "undo":
                return _mgr.Undo();

            case "diskUsage":
            {
                var used = _mgr.InUse();
                return lib.All.Where(i => i.Source != "builtin" && i.SizeBytes > 0).OrderByDescending(i => i.SizeBytes).Select(i => new
                {
                    id = i.Id, title = i.Title, size = i.SizeBytes, i.Favorite, i.LastUsed, i.Type,
                    inUse = used.Contains(i.Id),
                    // what "Libérer de l'espace" would remove: not a favourite, not shown, unused for a month
                    stale = !i.Favorite && !used.Contains(i.Id) && DateTime.UtcNow - i.LastUsed > TimeSpan.FromDays(30),
                }).ToList();
            }

            case "freeSpace":
            {
                var used = _mgr.InUse();
                long freed = 0; int n = 0;
                foreach (var i in lib.All.Where(i => i.Source != "builtin" && !i.Favorite && !used.Contains(i.Id) && DateTime.UtcNow - i.LastUsed > TimeSpan.FromDays(30)).ToList())
                {
                    freed += i.SizeBytes;
                    if (lib.Remove(i.Id)) { _mgr.OnItemRemoved(i.Id); n++; }
                }
                return new { count = n, bytes = freed };
            }

            case "lockScreenNow":
                await _mgr.SyncLockScreenAsync();
                return new { error = _mgr.LockScreenError };

            case "tasteForget":
                Taste.Shared.Forget();
                return null;

            case "tasteTop":
                return Taste.Shared.TopTastes(10).Select(t => new { feature = t.Feature.TrimStart('#'), t.Pref }).ToList();

            case "applyPlaylist":
                _mgr.ApplyPlaylist(Str(a, "playlistId"), Str(a, "monitor", "all"));
                return null;

            case "next":
                _mgr.Next(Str(a, "monitor") is { Length: > 0 } m ? m : null);
                return null;

            case "setPaused":
                _mgr.SetManualPause(Bool(a, "paused"));
                return null;

            case "updateItem":
            {
                var itemId = Str(a, "itemId");
                var item = lib.Get(itemId) ?? throw new InvalidOperationException("Introuvable");
                if (Str(a, "title") is { Length: > 0 } title) item.Title = title;
                if (a.TryGetProperty("settings", out var s))
                    _mgr.UpdateItemSettings(itemId, JsonNode.Parse(s.GetRawText())!.AsObject());
                else lib.Save();
                return ItemJson(item);
            }

            case "favorite":
            {
                var item = lib.Get(Str(a, "itemId")) ?? throw new InvalidOperationException("Introuvable");
                item.Favorite = Bool(a, "value");
                lib.Save();
                Taste.Shared.Record(item.Favorite ? "favorite" : "unfavorite", ThingOf(item));
                return null;
            }

            case "remove":
            {
                var itemId = Str(a, "itemId");
                if (lib.Get(itemId) is { } gone) Taste.Shared.Record("remove", ThingOf(gone));
                if (lib.Remove(itemId)) _mgr.OnItemRemoved(itemId);
                return null;
            }

            case "import":
            {
                var paths = files is { Count: > 0 } ? files : (Bool(a, "folder") ? _window.PickFolder() : _window.PickFiles());
                if (paths == null || paths.Count == 0) return new List<object>();
                var added = await Task.Run(() => lib.Import(paths));
                return added.Select(ItemJson).ToList();
            }

            case "savePlaylist":
            {
                var p = a.GetProperty("playlist").Deserialize<Playlist>(Json.Options)!;
                var idx = lib.Playlists.FindIndex(x => x.Id == p.Id);
                if (idx >= 0) lib.Playlists[idx] = p; else lib.Playlists.Add(p);
                lib.Save();
                return p;
            }

            case "deletePlaylist":
            {
                var pid = Str(a, "id");
                lib.Playlists.RemoveAll(x => x.Id == pid);
                foreach (var asg in _mgr.Settings.Monitors.Values)
                    if (asg.PlaylistId == pid) asg.PlaylistId = null;
                lib.Save();
                _mgr.SaveSettings();
                return null;
            }

            case "saveSettings":
            {
                var s = a.GetProperty("settings").Deserialize<AppSettings>(Json.Options)!;
                _mgr.UpdateSettings(s);
                Taste.Shared.Enabled = _mgr.Settings.Personalize;
                return _mgr.Settings;
            }

            case "addCatalog":
                Sources.AddCatalogEntry(new CatalogEntry
                {
                    Title = Str(a, "title", "Sans titre"), Url = Str(a, "url"),
                    Thumb = Str(a, "thumb") is { Length: > 0 } t ? t : null,
                    Type = Str(a, "type", "video"),
                    Tags = Str(a, "tags").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList(),
                });
                return null;

            case "removeCatalog":
                Sources.RemoveCatalogEntry(Str(a, "url"));
                return null;

            case "openUrl":
            {
                var url = Str(a, "url");
                if (url.StartsWith("https://") || url.StartsWith("http://")) WebSetup.OpenExternal(url);
                return null;
            }

            case "openFolder":
                WebSetup.OpenExternal(Paths.Media);
                return null;

            case "win":
                _window.WindowAction(Str(a, "action"));
                return null;

            case "wFeeds":
            {
                var feeds = a.TryGetProperty("feeds", out var fl) && fl.ValueKind == JsonValueKind.Array
                    ? fl.EnumerateArray().Select(x => x.GetString() ?? "").Where(x => x.Length > 0).ToList() : new List<string>();
                _mgr.SetUiFeeds(feeds, Bool(a, "audio"));
                return null;
            }

            case "wEditDesktop":
                _mgr.EndDesktopEdit();
                await _mgr.BeginDesktopEditAsync(Str(a, "monitor") is { Length: > 0 } mon ? mon : null, Str(a, "itemId") is { Length: > 0 } iid ? iid : null, Bool(a, "cut"));
                return null;

            case "wEditEnd":
                _mgr.EndDesktopEdit();
                return null;

            case "aiState":
            {
                var url = Str(a, "url");
                return new { ready = AiCheck.Ready, sizeMB = (int)Math.Round(AiCheck.ModelSize / 1048576.0), score = url == "" ? null : AiCheck.Cached(url), threshold = AiCheck.Threshold };
            }

            case "aiCheck":
            {
                var url = Str(a, "url");
                var key = "ai:" + url;
                var cts = new CancellationTokenSource();
                if (!Downloads.TryAdd(key, cts)) throw new InvalidOperationException("Analyse déjà en cours");
                try
                {
                    var score = await AiCheck.CheckAsync(url,
                        (stage, p) => _window.Dispatcher.InvokeAsync(() => Emit("aiCheck", new { url, stage, progress = p })), cts.Token);
                    return new { score, threshold = AiCheck.Threshold };
                }
                finally { Downloads.TryRemove(key, out _); }
            }

            default:
                if (cmd.Length > 1 && cmd[0] == (char)119 && char.IsUpper(cmd[1]))
                    return await _mgr.Widgets.HandleAsync(cmd, a, null,
                        new Owner { Handle = new System.Windows.Interop.WindowInteropHelper(_window).Handle }, null);
                throw new InvalidOperationException("Commande inconnue : " + cmd);
        }
    }

    private List<JsonNode> LibraryJson() => _mgr.Library.All.OrderByDescending(i => i.Added).Select(ItemJson).ToList();

    private static JsonNode ItemJson(WallpaperItem i)
    {
        var node = JsonSerializer.SerializeToNode(i, Json.Options)!.AsObject();
        node["thumbUrl"] = i.Thumb == null ? null : i.Thumb.StartsWith("http") ? i.Thumb : Paths.MediaUrl(i.Thumb);
        node["mediaUrl"] = i.LocalPath == null ? null : Paths.MediaUrl(i.LocalPath);
        return node;
    }
}
