using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace Hikari.Core;

public sealed class Library
{
    private readonly object _lock = new();
    private List<WallpaperItem> _items;
    public List<Playlist> Playlists { get; }
    public event Action? Changed;
    /// <summary>Items that must never be evicted from the cache: shown on a screen or in a playlist that is playing.</summary>
    public Func<ISet<string>>? InUse { get; set; }

    public static readonly (string id, string title, JsonObject defaults)[] BuiltinShaders =
    {
        ("aurora", "Aurore violette", new JsonObject { ["hue"] = 0, ["intensity"] = 1.0 }),
        ("sakura-night", "Nuit de sakura", new JsonObject { ["effect"] = "sakura", ["effectDensity"] = 0.6 }),
        ("synthwave", "Synthwave infini", new JsonObject { ["audioReact"] = 0.5 }),
        ("nebula", "Nébuleuse", new JsonObject { ["effect"] = "stars", ["effectDensity"] = 0.4 }),
        ("plasma", "Plasma néon", new JsonObject()),
        ("lavalamp", "Lampe à lave", new JsonObject()),
        ("kaleido", "Kaléidoscope", new JsonObject { ["audioReact"] = 0.4 }),
        ("audio-rings", "Ondes sonores", new JsonObject { ["audioReact"] = 1.0 }),
        ("hyperspace", "Hyperespace", new JsonObject { ["audioReact"] = 0.6 }),
        ("rain-city", "Néons sous la pluie", new JsonObject { ["effect"] = "rain", ["effectDensity"] = 0.7 }),
    };

    public Library()
    {
        _items = Json.Load(Paths.LibraryFile, () => new List<WallpaperItem>());
        Playlists = Json.Load(Paths.PlaylistsFile, () => new List<Playlist>());
        EnsureBuiltins();
        // Drop entries whose file vanished.
        _items.RemoveAll(i => i.LocalPath != null && i.Type != "shader" && !File.Exists(Paths.FullMediaPath(i.LocalPath)));
    }

    private void EnsureBuiltins()
    {
        foreach (var (id, title, defaults) in BuiltinShaders)
        {
            var bid = "shader-" + id;
            if (_items.Any(i => i.Id == bid)) continue;
            _items.Add(new WallpaperItem
            {
                Id = bid, Title = title, Type = "shader", Source = "builtin", ShaderId = id,
                Settings = (JsonObject)defaults.DeepClone(), Added = DateTime.UtcNow.AddYears(-1),
            });
        }
    }

    public List<WallpaperItem> All { get { lock (_lock) return _items.ToList(); } }
    public WallpaperItem? Get(string? id) { if (id == null) return null; lock (_lock) return _items.FirstOrDefault(i => i.Id == id); }
    public WallpaperItem? FindRemote(string source, string remoteId) { lock (_lock) return _items.FirstOrDefault(i => i.Source == source && i.RemoteId == remoteId); }

    public void Save()
    {
        lock (_lock) Json.Save(Paths.LibraryFile, _items);
        Json.Save(Paths.PlaylistsFile, Playlists);
        Changed?.Invoke();
    }

    public void Add(WallpaperItem item) { lock (_lock) _items.Add(item); Save(); }

    public bool Remove(string id)
    {
        WallpaperItem? item;
        lock (_lock)
        {
            item = _items.FirstOrDefault(i => i.Id == id);
            if (item == null || item.Source == "builtin") return false;
            _items.Remove(item);
        }
        DeleteFiles(item);
        foreach (var p in Playlists) p.ItemIds.Remove(id);
        Save();
        return true;
    }

    private static void DeleteFiles(WallpaperItem item)
    {
        try
        {
            if (item.LocalPath != null)
            {
                var full = Paths.FullMediaPath(item.LocalPath);
                var dir = Path.Combine(Paths.Items, item.Id);
                if (Directory.Exists(dir)) Directory.Delete(dir, true);
                else if (File.Exists(full)) File.Delete(full);
            }
            SlowMotion.DeleteFile(item);
            if (item.Thumb != null && item.Thumb.StartsWith("thumbs/"))
            {
                var t = Paths.FullMediaPath(item.Thumb);
                if (File.Exists(t)) File.Delete(t);
            }
        }
        catch (Exception e) { Paths.Log("Delete: " + e.Message); }
    }

    // ---------- Import ----------

    private static readonly string[] VideoExt = { ".mp4", ".webm", ".mov", ".m4v", ".mkv", ".ogv" };
    private static readonly string[] ImageExt = { ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif" };

    public List<WallpaperItem> Import(IEnumerable<string> paths)
    {
        var added = new List<WallpaperItem>();
        foreach (var path in paths)
        {
            try
            {
                if (Directory.Exists(path))
                {
                    var index = Path.Combine(path, "index.html");
                    if (!File.Exists(index)) continue;
                    var item = new WallpaperItem { Title = new DirectoryInfo(path).Name, Type = "html", Source = "local" };
                    var dest = Path.Combine(Paths.Items, item.Id);
                    CopyDirectory(path, dest);
                    item.LocalPath = $"items/{item.Id}/index.html";
                    item.SizeBytes = DirSize(dest);
                    added.Add(item);
                    continue;
                }
                if (!File.Exists(path)) continue;
                var ext = Path.GetExtension(path).ToLowerInvariant();
                string type = VideoExt.Contains(ext) ? "video" : ImageExt.Contains(ext) ? "image" : ext is ".html" or ".htm" ? "html" : "";
                if (type == "") continue;

                var it = new WallpaperItem { Title = Path.GetFileNameWithoutExtension(path), Type = type, Source = "local" };
                if (type == "html")
                {
                    // Single HTML file: copy its folder so relative assets keep working.
                    var dest = Path.Combine(Paths.Items, it.Id);
                    CopyDirectory(Path.GetDirectoryName(path)!, dest, maxBytes: 300L * 1024 * 1024);
                    it.LocalPath = $"items/{it.Id}/{Path.GetFileName(path)}";
                    it.SizeBytes = DirSize(dest);
                }
                else
                {
                    var name = it.Id + ext;
                    File.Copy(path, Path.Combine(Paths.Items, name), true);
                    it.LocalPath = "items/" + name;
                    it.SizeBytes = new FileInfo(path).Length;
                    if (type == "image") it.Thumb = it.LocalPath;
                    // photos and videos come alive the same way: slow camera drift + follows the mouse
                    if (type is "image" or "video") PhotoMotion(it);
                }
                added.Add(it);
            }
            catch (Exception e) { Paths.Log($"Import {path}: {e.Message}"); }
        }
        if (added.Count > 0) { lock (_lock) _items.AddRange(added); Save(); }
        return added;
    }

    /// <summary>The motion every new photo and video gets: a slow camera drift and a depth that follows the mouse.
    /// Both can be turned off in the wallpaper's settings.</summary>
    private static void PhotoMotion(WallpaperItem it)
    {
        it.Settings["kenburns"] = true;
        it.Settings["parallax"] = 0.3;
    }

    private static void CopyDirectory(string src, string dest, long maxBytes = long.MaxValue)
    {
        Directory.CreateDirectory(dest);
        long total = 0;
        foreach (var file in Directory.EnumerateFiles(src, "*", SearchOption.AllDirectories))
        {
            total += new FileInfo(file).Length;
            if (total > maxBytes) throw new IOException("Dossier trop volumineux");
            var target = Path.Combine(dest, Path.GetRelativePath(src, file));
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            File.Copy(file, target, true);
        }
    }

    private static long DirSize(string dir) =>
        Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories).Sum(f => new FileInfo(f).Length);

    // ---------- Download ----------

    private static readonly HttpClient Http = CreateHttp();
    private static HttpClient CreateHttp()
    {
        var h = new HttpClient(new SocketsHttpHandler { AutomaticDecompression = System.Net.DecompressionMethods.All, PooledConnectionLifetime = TimeSpan.FromMinutes(5) })
        { Timeout = TimeSpan.FromMinutes(30) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Hikari/1.0 (Windows; wallpaper app)");
        return h;
    }

    public async Task<WallpaperItem> DownloadAsync(RemoteItem r, string url, int cacheLimitMB, Action<double> progress, CancellationToken ct)
    {
        var existing = FindRemote(r.Source, r.RemoteId);
        if (existing != null) return existing;

        var item = new WallpaperItem
        {
            Title = string.IsNullOrWhiteSpace(r.Title) ? r.Source : r.Title,
            Type = r.Type, Source = r.Source, RemoteId = r.RemoteId, RemoteUrl = r.Page ?? url,
            Author = r.Author, Width = r.Width, Height = r.Height,
        };
        var (fileUrl, referer) = await Sources.ResolveDownloadAsync(r, url, ct);
        var ext = GuessExt(fileUrl, r.Type);
        var name = item.Id + ext;
        var dest = Path.Combine(Paths.Items, name);

        try
        {
        using (var req = new HttpRequestMessage(HttpMethod.Get, fileUrl))
        {
            if (referer != null) req.Headers.Referrer = new Uri(referer);
            using var resp = await Http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
            resp.EnsureSuccessStatusCode();
            var total = resp.Content.Headers.ContentLength ?? 0;
            await using var src = await resp.Content.ReadAsStreamAsync(ct);
            await using var fs = File.Create(dest);
            var buf = new byte[1 << 16];
            long read = 0; int n; var last = DateTime.MinValue;
            while ((n = await src.ReadAsync(buf, ct)) > 0)
            {
                await fs.WriteAsync(buf.AsMemory(0, n), ct);
                read += n;
                if (total > 0 && (DateTime.UtcNow - last).TotalMilliseconds > 120)
                {
                    last = DateTime.UtcNow;
                    progress(read / (double)total);
                }
            }
            item.SizeBytes = read;
        }
        }
        catch
        {
            // cancelled or failed: do not leave a half-written file behind
            try { File.Delete(dest); } catch { }
            throw;
        }
        item.LocalPath = "items/" + name;

        if (r.Type is "image" or "video") PhotoMotion(item);
        if (r.Type == "image")
        {
            item.Thumb = item.LocalPath;
            if (r.Source == "wallhaven") { item.Settings["effect"] = "sakura"; item.Settings["effectDensity"] = 0.45; }
        }
        else if (!string.IsNullOrEmpty(r.Thumb))
        {
            try
            {
                var bytes = await Http.GetByteArrayAsync(r.Thumb, ct);
                var tname = item.Id + ".jpg";
                await File.WriteAllBytesAsync(Path.Combine(Paths.Thumbs, tname), bytes, ct);
                item.Thumb = "thumbs/" + tname;
            }
            catch { item.Thumb = r.Thumb; }
        }
        progress(1);
        lock (_lock) _items.Add(item);
        EnforceCache(cacheLimitMB, item.Id);
        Save();
        return item;
    }

    /// <summary>Downloads a section of a YouTube video into the library.</summary>
    public async Task<WallpaperItem> DownloadYouTubeAsync(string url, YouTube.Info info, double start, double end, int maxHeight, bool audio,
        int cacheLimitMB, Action<double> progress, CancellationToken ct)
    {
        var remoteId = $"{info.Id}@{start:0.#}-{end:0.#}".Replace(',', '.');
        var existing = FindRemote("youtube", remoteId);
        if (existing != null) return existing;

        var item = new WallpaperItem
        {
            Title = info.Title, Type = "video", Source = "youtube", RemoteId = remoteId,
            RemoteUrl = $"https://www.youtube.com/watch?v={info.Id}&t={(int)start}s", Author = info.Uploader,
        };
        var file = await YouTube.DownloadSectionAsync(url, item.Id, start, end, maxHeight, audio, progress, ct);
        item.LocalPath = "items/" + Path.GetFileName(file);
        item.SizeBytes = new FileInfo(file).Length;
        item.Settings["volume"] = 0;
        PhotoMotion(item);
        if (!string.IsNullOrEmpty(info.Thumbnail))
        {
            try
            {
                var bytes = await Http.GetByteArrayAsync(info.Thumbnail, ct);
                var ext = Path.GetExtension(new Uri(info.Thumbnail).AbsolutePath);
                var tname = item.Id + (ext.Length is > 1 and <= 5 ? ext : ".jpg");
                await File.WriteAllBytesAsync(Path.Combine(Paths.Thumbs, tname), bytes, ct);
                item.Thumb = "thumbs/" + tname;
            }
            catch { item.Thumb = info.Thumbnail; }
        }
        lock (_lock) _items.Add(item);
        EnforceCache(cacheLimitMB, item.Id);
        Save();
        return item;
    }

    private static string GuessExt(string url, string type)
    {
        try
        {
            var e = Path.GetExtension(new Uri(url).AbsolutePath).ToLowerInvariant();
            if (e is ".mp4" or ".webm" or ".mkv" or ".mov" or ".gif" or ".jpg" or ".jpeg" or ".png" or ".webp" or ".bmp") return e;
        }
        catch { }
        return type == "image" ? ".jpg" : ".mp4";
    }

    /// <summary>Evicts least-recently-used downloaded items (never favourites, imports or the one just added).</summary>
    public bool EnforceCache(int limitMB, string? keepId = null, ISet<string>? inUse = null)
    {
        if (limitMB <= 0) return false;
        inUse ??= InUse?.Invoke();
        long limit = limitMB * 1024L * 1024L;
        List<WallpaperItem> victims;
        lock (_lock)
        {
            long total = _items.Where(i => i.Source is not "local" and not "builtin").Sum(i => i.SizeBytes);
            if (total <= limit) return false;
            victims = new();
            foreach (var i in _items.Where(i => i.Source is not "local" and not "builtin" && !i.Favorite && i.Id != keepId && (inUse == null || !inUse.Contains(i.Id)))
                                   .OrderBy(i => i.LastUsed))
            {
                if (total <= limit) break;
                victims.Add(i); total -= i.SizeBytes;
            }
            foreach (var v in victims) _items.Remove(v);
        }
        foreach (var v in victims) { DeleteFiles(v); foreach (var p in Playlists) p.ItemIds.Remove(v.Id); }
        return victims.Count > 0;
    }

    public long CacheBytes { get { lock (_lock) return _items.Where(i => i.Source is not "builtin").Sum(i => i.SizeBytes); } }
}
