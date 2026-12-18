using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Threading;
using NAudio.CoreAudioApi;
using Windows.Media.Control;

namespace Hikari.Core;

/// <summary>
/// Live data for widgets. Each feed only runs while something on screen needs it:
/// media (now playing), lyrics, audioOut (device + volume + peak meter), sys (CPU/GPU/RAM/net/disk), weather:&lt;city&gt;.
/// </summary>
public sealed class DataHub : IDisposable
{
    public event Action<string, JsonNode>? Updated;

    private readonly Dispatcher _ui = Dispatcher.CurrentDispatcher;
    private readonly ConcurrentDictionary<string, JsonNode> _last = new();
    private HashSet<string> _wanted = new();
    private readonly DispatcherTimer _fast, _slow;
    private static readonly HttpClient Http = CreateHttp();
    private static HttpClient CreateHttp()
    {
        var h = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Hikari/1.0 (Windows wallpaper app; widgets)");
        return h;
    }

    public DataHub()
    {
        _fast = new DispatcherTimer(DispatcherPriority.Normal) { Interval = TimeSpan.FromMilliseconds(40) };
        _fast.Tick += (_, _) => AudioOutTick(fast: true);
        _slow = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(1) };
        _slow.Tick += (_, _) => SlowTick();
    }

    public JsonNode? Last(string name) => _last.TryGetValue(name, out var n) ? n : null;

    /// <summary>Union of the feeds needed by visible wallpapers and open editors.</summary>
    public void SetWanted(IEnumerable<string> feeds)
    {
        var next = feeds.Where(f => !string.IsNullOrWhiteSpace(f)).ToHashSet();
        bool mediaNow = next.Contains("media") || next.Contains("lyrics");
        bool mediaBefore = _wanted.Contains("media") || _wanted.Contains("lyrics");
        var added = next.Except(_wanted).ToList();
        _wanted = next;

        if (mediaNow && !mediaBefore) _ = StartMediaAsync();
        if (!mediaNow && mediaBefore) StopMedia();
        if (next.Contains("audioOut")) { if (!_fast.IsEnabled) _fast.Start(); } else { _fast.Stop(); ReleaseDevice(); }
        if (next.Count > 0) { if (!_slow.IsEnabled) _slow.Start(); } else _slow.Stop();

        foreach (var f in added)
        {
            if (f == "sys") _ = SysTickAsync();
            if (f.StartsWith("weather:")) _ = WeatherAsync(f[8..], force: false);
            if (f == "lyrics" && _last.TryGetValue("media", out var m)) _ = LyricsAsync(m);
            if (f == "audioOut") AudioOutTick(fast: false);
        }
    }

    private void Publish(string name, JsonNode data)
    {
        _last[name] = data;
        if (_ui.CheckAccess()) Updated?.Invoke(name, data);
        else _ui.InvokeAsync(() => Updated?.Invoke(name, data));
    }

    private int _slowCount;
    private void SlowTick()
    {
        _slowCount++;
        if (_wanted.Contains("audioOut") && _slowCount % 2 == 0) AudioOutTick(fast: false);
        if (_wanted.Contains("sys") && _slowCount % 2 == 0) _ = SysTickAsync();
        if (_slowCount % 900 == 0)
            foreach (var w in _wanted.Where(w => w.StartsWith("weather:"))) _ = WeatherAsync(w[8..], force: true);
        if (_wanted.Contains("media") || _wanted.Contains("lyrics")) _ = RefreshMediaAsync(); // cheap: only publishes real changes
        // lyrics that failed (offline for a moment) are fetched again every 30 s instead of waiting for the next song
        if (_slowCount % 30 == 0 && _wanted.Contains("lyrics") && _last.TryGetValue("lyrics", out var ly) && ly["status"]?.GetValue<string>() == "error"
            && _last.TryGetValue("media", out var md))
            _ = LyricsAsync(md);
    }

    // =====================================================================
    // Media (Windows "now playing": Spotify, YouTube in a browser, Deezer…)
    // =====================================================================
    private GlobalSystemMediaTransportControlsSessionManager? _mgr;
    private GlobalSystemMediaTransportControlsSession? _session;
    private string _mediaKey = "";
    private int _mediaBusy, _mediaAgain, _coverTries;
    // Last position sent to the widgets, used to drop timeline noise and to confirm big jumps.
    private double _pubPos, _jumpPos;
    private DateTime _pubAt, _jumpAt;
    private bool _pubPlaying;
    private string? _pubSig;

    private async Task StartMediaAsync()
    {
        try
        {
            _mgr ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            _mgr.CurrentSessionChanged -= OnSessionChanged;
            _mgr.CurrentSessionChanged += OnSessionChanged;
            _mgr.SessionsChanged -= OnSessionChanged;
            _mgr.SessionsChanged += OnSessionChanged;
            await RefreshMediaAsync();
        }
        catch (Exception e) { Paths.Log("Media: " + e.Message); }
    }

    private void StopMedia()
    {
        if (_mgr != null) { _mgr.CurrentSessionChanged -= OnSessionChanged; _mgr.SessionsChanged -= OnSessionChanged; }
        Attach(null);
    }

    private void OnSessionChanged(GlobalSystemMediaTransportControlsSessionManager s, object e) => _ = RefreshMediaAsync();

    private void Attach(GlobalSystemMediaTransportControlsSession? s)
    {
        if (_session == s) return;
        if (_session != null)
        {
            _session.MediaPropertiesChanged -= OnMediaEvt;
            _session.PlaybackInfoChanged -= OnMediaEvt;
            _session.TimelinePropertiesChanged -= OnMediaEvt;
        }
        _session = s;
        if (s != null)
        {
            s.MediaPropertiesChanged += OnMediaEvt;
            s.PlaybackInfoChanged += OnMediaEvt;
            s.TimelinePropertiesChanged += OnMediaEvt;
        }
    }

    private void OnMediaEvt(GlobalSystemMediaTransportControlsSession s, object e) => _ = RefreshMediaAsync();

    private GlobalSystemMediaTransportControlsSession? PickSession()
    {
        if (_mgr == null) return null;
        var all = _mgr.GetSessions().ToList();
        bool Playing(GlobalSystemMediaTransportControlsSession x)
        {
            try { return x.GetPlaybackInfo()?.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing; } catch { return false; }
        }
        return all.FirstOrDefault(x => Playing(x) && x.SourceAppUserModelId.Contains("Spotify", StringComparison.OrdinalIgnoreCase))
               ?? all.FirstOrDefault(Playing)
               ?? _mgr.GetCurrentSession()
               ?? all.FirstOrDefault();
    }

    private async Task RefreshMediaAsync()
    {
        if (Interlocked.Exchange(ref _mediaBusy, 1) == 1) { Interlocked.Exchange(ref _mediaAgain, 1); return; }
        try
        {
            if (_mgr == null) return;
            var s = PickSession();
            Attach(s);
            if (s == null)
            {
                if (_pubSig == "none") return;
                _pubSig = "none"; _mediaKey = "";
                Publish("media", new JsonObject { ["active"] = false });
                return;
            }
            var props = await s.TryGetMediaPropertiesAsync();
            var tl = s.GetTimelineProperties();
            var pb = s.GetPlaybackInfo();
            bool playing = pb?.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            var title = props?.Title ?? "";
            var artist = props?.Artist ?? "";
            if (string.IsNullOrEmpty(artist) && !string.IsNullOrEmpty(props?.AlbumArtist)) artist = props!.AlbumArtist;
            var key = title + "\u0001" + artist;

            double pos = tl?.Position.TotalSeconds ?? 0, dur = (tl?.EndTime - tl?.StartTime)?.TotalSeconds ?? 0;
            var updated = tl?.LastUpdatedTime ?? DateTimeOffset.Now;
            // Some players only refresh the timeline on seek: extrapolate to "now".
            if (playing && updated.Year > 2000) { pos += (DateTimeOffset.Now - updated).TotalSeconds; }
            if (dur > 0) pos = Math.Clamp(pos, 0, dur);

            string? cover = null, accent = null;
            if (key != _mediaKey) _coverTries = 0;
            if (key == _mediaKey && _last.TryGetValue("media", out var prev))
            {
                cover = prev["cover"]?.GetValue<string>();
                accent = prev["accent"]?.GetValue<string>();
            }
            // players often send the title first and the artwork a moment later: keep asking for a few seconds
            if (cover == null && props?.Thumbnail != null && _coverTries++ < 8)
                (cover, accent) = await SaveCoverAsync(props.Thumbnail, key);

            var app = s.SourceAppUserModelId ?? "";
            var data = new JsonObject
            {
                ["active"] = !string.IsNullOrEmpty(title),
                ["title"] = title, ["artist"] = artist, ["album"] = props?.AlbumTitle ?? "",
                ["app"] = app.Contains("Spotify", StringComparison.OrdinalIgnoreCase) ? "Spotify" : Path.GetFileNameWithoutExtension(app.Split('!')[0]),
                ["playing"] = playing,
                ["position"] = Math.Round(pos, 2), ["duration"] = Math.Round(dur, 2),
                ["at"] = DateTimeOffset.Now.ToUnixTimeMilliseconds(),
                ["cover"] = cover, ["accent"] = accent,
            };
            bool changed = key != _mediaKey;
            _mediaKey = key;
            // Players report the timeline irregularly and sometimes wrongly for a moment (Spotify can be
            // a few seconds off right after an event). Only publish what really changed, and only
            // accept a big jump once a second reading agrees with it.
            var now = DateTime.UtcNow;
            var sig = key + "|" + playing + "|" + cover + "|" + Math.Round(dur);
            if (!changed && sig == _pubSig)
            {
                double expected = _pubPos + (_pubPlaying ? (now - _pubAt).TotalSeconds : 0);
                double d = pos - expected;
                if (Math.Abs(d) < 0.6) return;
                if (Math.Abs(d) > 2.5 && playing)
                {
                    bool confirmed = _jumpAt != default && Math.Abs(pos - (_jumpPos + (now - _jumpAt).TotalSeconds)) < 1.0;
                    if (!confirmed) { _jumpPos = pos; _jumpAt = now; return; }
                }
            }
            _jumpAt = default;
            _pubPos = pos; _pubAt = now; _pubPlaying = playing; _pubSig = sig;
            Publish("media", data);
            if (changed && _wanted.Contains("lyrics")) _ = LyricsAsync(data);
        }
        catch (Exception e) { Paths.Log("Media refresh: " + e.Message); }
        finally
        {
            Interlocked.Exchange(ref _mediaBusy, 0);
            if (Interlocked.Exchange(ref _mediaAgain, 0) == 1) _ = RefreshMediaAsync();
        }
    }

    private static readonly string CoverDir = Directory.CreateDirectory(Path.Combine(Paths.Media, "cache")).FullName;

    private static async Task<(string? url, string? accent)> SaveCoverAsync(Windows.Storage.Streams.IRandomAccessStreamReference thumb, string key)
    {
        try
        {
            var name = "cover-" + Sources.StableId(key) + ".jpg";
            var path = Path.Combine(CoverDir, name);
            using (var ras = await thumb.OpenReadAsync())
            using (var src = ras.AsStreamForRead())
            using (var ms = new MemoryStream())
            {
                await src.CopyToAsync(ms);
                ms.Position = 0;
                using var bmp = new Bitmap(ms);
                // Spotify gives 300px squares with black bars on some players: crop to the square centre.
                int side = Math.Min(bmp.Width, bmp.Height);
                using var sq = new Bitmap(side, side);
                using (var g = Graphics.FromImage(sq))
                    g.DrawImage(bmp, new Rectangle(0, 0, side, side), new Rectangle((bmp.Width - side) / 2, (bmp.Height - side) / 2, side, side), GraphicsUnit.Pixel);
                sq.Save(path, System.Drawing.Imaging.ImageFormat.Jpeg);
                var accent = Accent(sq);
                // Keep the cache small.
                foreach (var old in new DirectoryInfo(CoverDir).GetFiles("cover-*.jpg").OrderByDescending(f => f.LastWriteTimeUtc).Skip(30))
                    try { old.Delete(); } catch { }
                return (Paths.MediaUrl("cache/" + name), accent);
            }
        }
        catch (Exception e) { Paths.Log("Cover: " + e.Message); return (null, null); }
    }

    /// <summary>Most vivid colour of the cover (saturation-weighted average), for widget theming.</summary>
    private static string Accent(Bitmap src)
    {
        using var small = new Bitmap(src, new Size(24, 24));
        double r = 0, g = 0, b = 0, wsum = 0;
        for (int y = 0; y < 24; y++)
            for (int x = 0; x < 24; x++)
            {
                var c = small.GetPixel(x, y);
                float sat = c.GetSaturation(), bri = c.GetBrightness();
                double w = Math.Pow(sat, 2.2) * (bri is > 0.18f and < 0.92f ? 1 : 0.05) + 0.001;
                r += c.R * w; g += c.G * w; b += c.B * w; wsum += w;
            }
        var col = Color.FromArgb((int)(r / wsum), (int)(g / wsum), (int)(b / wsum));
        // Lift dark accents so they stay readable on dark wallpapers.
        float hue = col.GetHue(), s2 = Math.Max(0.45f, col.GetSaturation()), l = Math.Clamp(col.GetBrightness(), 0.55f, 0.75f);
        var lifted = FromHsl(hue, s2, l);
        return $"#{lifted.R:x2}{lifted.G:x2}{lifted.B:x2}";
    }

    private static Color FromHsl(float h, float s, float l)
    {
        float c = (1 - Math.Abs(2 * l - 1)) * s, x = c * (1 - Math.Abs(h / 60 % 2 - 1)), m = l - c / 2;
        (float r, float g, float b) = h switch { < 60 => (c, x, 0f), < 120 => (x, c, 0f), < 180 => (0f, c, x), < 240 => (0f, x, c), < 300 => (x, 0f, c), _ => (c, 0f, x) };
        return Color.FromArgb((int)((r + m) * 255), (int)((g + m) * 255), (int)((b + m) * 255));
    }

    public async Task MediaActionAsync(string what)
    {
        try
        {
            if (_mgr == null) _mgr = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            var s = _session ?? PickSession();
            if (s == null) return;
            switch (what)
            {
                case "playPause": await s.TryTogglePlayPauseAsync(); break;
                case "next": await s.TrySkipNextAsync(); break;
                case "prev": await s.TrySkipPreviousAsync(); break;
            }
            await Task.Delay(250);
            await RefreshMediaAsync();
        }
        catch (Exception e) { Paths.Log("Media action: " + e.Message); }
    }

    // =====================================================================
    // Lyrics: local .lrc files first, then LRCLIB (free synced lyrics database)
    // =====================================================================
    public static readonly string LyricsDir = Directory.CreateDirectory(Path.Combine(Paths.Roaming, "paroles")).FullName;
    private readonly ConcurrentDictionary<string, JsonObject> _lyricsCache = new();

    private async Task LyricsAsync(JsonNode media)
    {
        var title = media["title"]?.GetValue<string>() ?? "";
        var artist = media["artist"]?.GetValue<string>() ?? "";
        var album = media["album"]?.GetValue<string>() ?? "";
        double dur = media["duration"]?.GetValue<double>() ?? 0;
        var key = title + "\u0001" + artist;
        if (string.IsNullOrWhiteSpace(title)) { Publish("lyrics", new JsonObject { ["key"] = key, ["status"] = "none" }); return; }
        if (_lyricsCache.TryGetValue(key, out var cached)) { Publish("lyrics", cached); return; }
        Publish("lyrics", new JsonObject { ["key"] = key, ["status"] = "loading" });

        JsonObject result;
        try
        {
            var local = FindLocalLrc(title, artist);
            if (local != null) result = Build(key, File.ReadAllText(local), null, "fichier .lrc");
            else
            {
                var cleanTitle = CleanTitle(title);
                string? synced = null, plain = null;
                var q = $"https://lrclib.net/api/get?track_name={Uri.EscapeDataString(cleanTitle)}&artist_name={Uri.EscapeDataString(artist)}" +
                        (album.Length > 0 ? $"&album_name={Uri.EscapeDataString(album)}" : "") + (dur > 0 ? $"&duration={(int)Math.Round(dur)}" : "");
                using (var resp = await Http.GetAsync(q))
                {
                    if (resp.IsSuccessStatusCode)
                    {
                        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
                        synced = doc.RootElement.TryGetProperty("syncedLyrics", out var s) ? s.GetString() : null;
                        plain = doc.RootElement.TryGetProperty("plainLyrics", out var p) ? p.GetString() : null;
                    }
                }
                if (synced == null)
                {
                    var sq = $"https://lrclib.net/api/search?track_name={Uri.EscapeDataString(cleanTitle)}&artist_name={Uri.EscapeDataString(artist)}";
                    using var doc = JsonDocument.Parse(await Http.GetStringAsync(sq));
                    var best = doc.RootElement.EnumerateArray()
                        .OrderBy(x => x.TryGetProperty("syncedLyrics", out var sl) && sl.ValueKind == JsonValueKind.String ? 0 : 1)
                        .ThenBy(x => dur > 0 && x.TryGetProperty("duration", out var d) && d.ValueKind == JsonValueKind.Number ? Math.Abs(d.GetDouble() - dur) : 999)
                        .FirstOrDefault();
                    if (best.ValueKind == JsonValueKind.Object)
                    {
                        synced = best.TryGetProperty("syncedLyrics", out var s) ? s.GetString() : null;
                        plain ??= best.TryGetProperty("plainLyrics", out var p) ? p.GetString() : null;
                    }
                }
                result = synced != null ? Build(key, synced, null, "LRCLIB")
                       : plain != null ? Build(key, null, plain, "LRCLIB")
                       : new JsonObject { ["key"] = key, ["status"] = "none" };
            }
        }
        catch (Exception e)
        {
            Paths.Log("Lyrics: " + e.Message);
            result = new JsonObject { ["key"] = key, ["status"] = "error" };
        }
        if (result["status"]?.GetValue<string>() != "error") _lyricsCache[key] = result;
        if (_mediaKey == key) Publish("lyrics", result);
    }

    private static string CleanTitle(string t)
    {
        t = Regex.Replace(t, @"\s*[\(\[](feat\.?|ft\.?|with|prod\.?)[^\)\]]*[\)\]]", "", RegexOptions.IgnoreCase);
        t = Regex.Replace(t, @"\s+-\s+(\d{4}\s+)?(Remaster(ed)?|Live|Radio Edit|Version).*$", "", RegexOptions.IgnoreCase);
        return t.Trim();
    }

    private static string? FindLocalLrc(string title, string artist)
    {
        string Norm(string s) => Regex.Replace(s.ToLowerInvariant(), @"[^\p{L}\p{N}]+", "");
        var t = Norm(CleanTitle(title)); var a = Norm(artist);
        foreach (var f in Directory.EnumerateFiles(LyricsDir, "*.lrc", SearchOption.AllDirectories))
        {
            var n = Norm(Path.GetFileNameWithoutExtension(f));
            if (n.Contains(t) && (a.Length == 0 || n.Contains(a) || n == t)) return f;
        }
        return null;
    }

    private static JsonObject Build(string key, string? lrc, string? plain, string source)
    {
        var lines = new JsonArray();
        bool synced = false;
        if (lrc != null)
        {
            var rx = new Regex(@"\[(\d+):(\d+(?:[.:]\d+)?)\]");
            foreach (var raw in lrc.Split('\n'))
            {
                var ms = rx.Matches(raw);
                if (ms.Count == 0) continue;
                var text = rx.Replace(raw, "").Trim();
                foreach (Match m in ms)
                {
                    double t = int.Parse(m.Groups[1].Value) * 60 + double.Parse(m.Groups[2].Value.Replace(':', '.'), CultureInfo.InvariantCulture);
                    lines.Add(new JsonObject { ["t"] = Math.Round(t, 2), ["x"] = text });
                    synced = true;
                }
            }
            var sorted = lines.OrderBy(l => l!["t"]!.GetValue<double>()).Select(l => l!.DeepClone()).ToArray();
            lines = new JsonArray(sorted);
        }
        else if (plain != null)
            foreach (var l in plain.Split('\n')) lines.Add(new JsonObject { ["t"] = -1, ["x"] = l.Trim() });
        return new JsonObject { ["key"] = key, ["status"] = lines.Count > 0 ? "ok" : "none", ["synced"] = synced, ["source"] = source, ["lines"] = lines };
    }

    // =====================================================================
    // Audio output (headset / speakers): name, volume, mute, peak meter
    // =====================================================================
    private MMDeviceEnumerator? _enum;
    private MMDevice? _dev;
    private string? _devId;
    private string _devKind = "other";
    private string _devName = "";
    private int _devCheck;

    private void ReleaseDevice() { try { _dev?.Dispose(); } catch { } _dev = null; _devId = null; }

    private void EnsureDevice()
    {
        try
        {
            _enum ??= new MMDeviceEnumerator();
            if (_dev != null && _devCheck++ % 25 != 0) return;
            var d = _enum.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            if (d.ID == _devId) { d.Dispose(); return; }
            ReleaseDevice();
            _dev = d; _devId = d.ID;
            _devKind = "other";
            try
            {
                var ff = d.Properties[new PropertyKey(new Guid("1da5d803-d492-4edd-8c23-e0c0ffee7f0e"), 0)];
                var v = Convert.ToUInt32(ff.Value);
                _devKind = v switch { 3 or 5 => "headphones", 1 => "speakers", 2 => "speakers", 9 => "hdmi", _ => "other" };
            }
            catch { }
            // Reading the name costs ~80 ms (property store round trip): once per device, never per tick.
            _devName = d.FriendlyName;
            var n = _devName.ToLowerInvariant();
            if (_devKind == "other" && Regex.IsMatch(n, "casque|headset|headphone|écouteur|earbud|arctis|hyperx|cloud|kraken|buds|airpods|wh-|g pro|blackshark")) _devKind = "headphones";
        }
        catch { ReleaseDevice(); }
    }

    private void AudioOutTick(bool fast)
    {
        EnsureDevice();
        if (_dev == null) return;
        try
        {
            var meter = _dev.AudioMeterInformation;
            float peak = meter.MasterPeakValue, l = peak, r = peak;
            try { var pv = meter.PeakValues; if (pv.Count >= 2) { l = pv[0]; r = pv[1]; } } catch { }
            var vol = _dev.AudioEndpointVolume;
            Publish("audioOut", new JsonObject
            {
                ["name"] = _devName, ["kind"] = _devKind,
                ["volume"] = Math.Round(vol.MasterVolumeLevelScalar, 3), ["muted"] = vol.Mute,
                ["peak"] = Math.Round(peak, 3), ["l"] = Math.Round(l, 3), ["r"] = Math.Round(r, 3),
            });
        }
        catch { ReleaseDevice(); }
    }

    public void VolumeAction(string what, double value = 0)
    {
        EnsureDevice();
        if (_dev == null) return;
        try
        {
            var v = _dev.AudioEndpointVolume;
            switch (what)
            {
                case "up": v.MasterVolumeLevelScalar = (float)Math.Min(1, v.MasterVolumeLevelScalar + 0.04); break;
                case "down": v.MasterVolumeLevelScalar = (float)Math.Max(0, v.MasterVolumeLevelScalar - 0.04); break;
                case "mute": v.Mute = !v.Mute; break;
                case "set": v.MasterVolumeLevelScalar = (float)Math.Clamp(value, 0, 1); break;
            }
            AudioOutTick(false);
        }
        catch { }
    }

    // =====================================================================
    // System: CPU, RAM, GPU (nvidia-smi), network, disk, uptime
    // =====================================================================
    [StructLayout(LayoutKind.Sequential)] private struct MEMSTAT { public uint dwLength, dwMemoryLoad; public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual; }
    [DllImport("kernel32.dll")] private static extern bool GlobalMemoryStatusEx(ref MEMSTAT m);
    [DllImport("kernel32.dll")] private static extern bool GetSystemTimes(out long idle, out long kernel, out long user);

    private long _pIdle, _pKernel, _pUser, _pNetRx, _pNetTx;
    private DateTime _pNetAt;
    private int _sysBusy;
    private static readonly string? NvidiaSmi = FindNvidiaSmi();
    private static string? _cpuName;

    private static string? FindNvidiaSmi()
    {
        var p = Path.Combine(Environment.SystemDirectory, "nvidia-smi.exe");
        if (File.Exists(p)) return p;
        var p2 = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "NVIDIA Corporation", "NVSMI", "nvidia-smi.exe");
        return File.Exists(p2) ? p2 : null;
    }

    private async Task SysTickAsync()
    {
        if (Interlocked.Exchange(ref _sysBusy, 1) == 1) return;
        try
        {
            var o = new JsonObject();
            if (GetSystemTimes(out var idle, out var kernel, out var user))
            {
                long di = idle - _pIdle, dk = kernel - _pKernel, du = user - _pUser;
                if (_pKernel != 0 && dk + du > 0) o["cpu"] = Math.Round(Math.Clamp(1.0 - di / (double)(dk + du), 0, 1) * 100, 1);
                _pIdle = idle; _pKernel = kernel; _pUser = user;
            }
            var m = new MEMSTAT { dwLength = (uint)Marshal.SizeOf<MEMSTAT>() };
            if (GlobalMemoryStatusEx(ref m))
            {
                o["ram"] = m.dwMemoryLoad;
                o["ramUsed"] = Math.Round((m.ullTotalPhys - m.ullAvailPhys) / 1073741824.0, 1);
                o["ramTotal"] = Math.Round(m.ullTotalPhys / 1073741824.0, 1);
            }
            try
            {
                long rx = 0, tx = 0;
                foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
                    var st = ni.GetIPStatistics(); rx += st.BytesReceived; tx += st.BytesSent;
                }
                var now = DateTime.UtcNow;
                if (_pNetAt != default)
                {
                    var secs = (now - _pNetAt).TotalSeconds;
                    o["netDown"] = Math.Max(0, Math.Round((rx - _pNetRx) / secs));
                    o["netUp"] = Math.Max(0, Math.Round((tx - _pNetTx) / secs));
                }
                _pNetRx = rx; _pNetTx = tx; _pNetAt = now;
            }
            catch { }
            try
            {
                var d = new DriveInfo(Path.GetPathRoot(Environment.SystemDirectory)!);
                o["diskFree"] = Math.Round(d.AvailableFreeSpace / 1073741824.0, 1);
                o["diskTotal"] = Math.Round(d.TotalSize / 1073741824.0, 1);
            }
            catch { }
            o["uptime"] = Environment.TickCount64 / 1000;
            o["cpuName"] = _cpuName ??= CpuName();

            if (NvidiaSmi != null)
            {
                try
                {
                    var psi = new ProcessStartInfo(NvidiaSmi, "--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,name,power.draw,fan.speed --format=csv,noheader,nounits")
                    { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
                    using var p = Process.Start(psi)!;
                    // a driver update can make nvidia-smi hang: never wait for it more than 5 s
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                    string line;
                    try
                    {
                        line = (await p.StandardOutput.ReadToEndAsync(cts.Token)).Split('\n')[0];
                        await p.WaitForExitAsync(cts.Token);
                    }
                    catch (OperationCanceledException) { try { p.Kill(true); } catch { } throw; }
                    var parts = line.Split(',').Select(x => x.Trim()).ToArray();
                    double D(int i) => i < parts.Length && double.TryParse(parts[i], NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : -1;
                    o["gpu"] = D(0); o["gpuTemp"] = D(1);
                    o["vramUsed"] = Math.Round(D(2) / 1024, 1); o["vramTotal"] = Math.Round(D(3) / 1024, 1);
                    o["gpuName"] = parts.Length > 4 ? parts[4].Replace("NVIDIA ", "") : "";
                    o["gpuPower"] = D(5); o["gpuFan"] = D(6);
                }
                catch { }
            }
            Publish("sys", o);
        }
        finally { Interlocked.Exchange(ref _sysBusy, 0); }
    }

    private static string CpuName()
    {
        try
        {
            using var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            var n = (k?.GetValue("ProcessorNameString") as string ?? "").Trim();
            n = Regex.Replace(n, @"\(R\)|\(TM\)|CPU|Processor|\d+-Core", "", RegexOptions.IgnoreCase);
            n = Regex.Replace(n, @"\s+@.*$", "");
            return Regex.Replace(n, @"\s+", " ").Trim();
        }
        catch { return ""; }
    }

    // =====================================================================
    // Weather (Open-Meteo, free, no key)
    // =====================================================================
    private readonly ConcurrentDictionary<string, DateTime> _weatherAt = new();

    private async Task WeatherAsync(string city, bool force)
    {
        var name = "weather:" + city;
        if (!force && _weatherAt.TryGetValue(city, out var at) && (DateTime.UtcNow - at).TotalMinutes < 15 && _last.ContainsKey(name))
        {
            Publish(name, _last[name]);
            return;
        }
        _weatherAt[city] = DateTime.UtcNow;
        try
        {
            using var geo = JsonDocument.Parse(await Http.GetStringAsync($"https://geocoding-api.open-meteo.com/v1/search?name={Uri.EscapeDataString(city)}&count=1&language=fr&format=json"));
            if (!geo.RootElement.TryGetProperty("results", out var res) || res.GetArrayLength() == 0)
            {
                Publish(name, new JsonObject { ["error"] = "Ville introuvable : " + city });
                return;
            }
            var g = res[0];
            double lat = g.GetProperty("latitude").GetDouble(), lon = g.GetProperty("longitude").GetDouble();
            var inv = CultureInfo.InvariantCulture;
            var url = $"https://api.open-meteo.com/v1/forecast?latitude={lat.ToString(inv)}&longitude={lon.ToString(inv)}" +
                      "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m" +
                      "&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max" +
                      "&hourly=temperature_2m,weather_code&forecast_hours=12&timezone=auto&forecast_days=7";
            using var w = JsonDocument.Parse(await Http.GetStringAsync(url));
            var cur = w.RootElement.GetProperty("current");
            var daily = w.RootElement.GetProperty("daily");
            var days = new JsonArray();
            for (int i = 0; i < daily.GetProperty("time").GetArrayLength(); i++)
                days.Add(new JsonObject
                {
                    ["date"] = daily.GetProperty("time")[i].GetString(),
                    ["code"] = daily.GetProperty("weather_code")[i].GetInt32(),
                    ["max"] = Math.Round(daily.GetProperty("temperature_2m_max")[i].GetDouble()),
                    ["min"] = Math.Round(daily.GetProperty("temperature_2m_min")[i].GetDouble()),
                    ["rain"] = daily.GetProperty("precipitation_probability_max")[i].ValueKind == JsonValueKind.Number ? daily.GetProperty("precipitation_probability_max")[i].GetInt32() : 0,
                });
            var hours = new JsonArray();
            var hourly = w.RootElement.GetProperty("hourly");
            for (int i = 0; i < hourly.GetProperty("time").GetArrayLength(); i++)
                hours.Add(new JsonObject { ["time"] = hourly.GetProperty("time")[i].GetString(), ["t"] = Math.Round(hourly.GetProperty("temperature_2m")[i].GetDouble()), ["code"] = hourly.GetProperty("weather_code")[i].GetInt32() });
            Publish(name, new JsonObject
            {
                ["city"] = g.GetProperty("name").GetString(),
                ["temp"] = Math.Round(cur.GetProperty("temperature_2m").GetDouble()),
                ["feels"] = Math.Round(cur.GetProperty("apparent_temperature").GetDouble()),
                ["humidity"] = cur.GetProperty("relative_humidity_2m").GetInt32(),
                ["wind"] = Math.Round(cur.GetProperty("wind_speed_10m").GetDouble()),
                ["code"] = cur.GetProperty("weather_code").GetInt32(),
                ["isDay"] = cur.GetProperty("is_day").GetInt32() == 1,
                ["sunrise"] = daily.GetProperty("sunrise")[0].GetString(),
                ["sunset"] = daily.GetProperty("sunset")[0].GetString(),
                ["days"] = days, ["hours"] = hours,
            });
        }
        catch (Exception e)
        {
            Paths.Log("Weather: " + e.Message);
            _weatherAt.TryRemove(city, out _);
            Publish(name, new JsonObject { ["error"] = "Météo indisponible" });
        }
    }

    // =====================================================================
    // Click actions coming from interactive widgets
    // =====================================================================
    public event Action<string>? HikariAction;

    public async Task ExecuteAsync(JsonNode? action)
    {
        if (action == null) return;
        var kind = action["kind"]?.GetValue<string>() ?? "";
        var arg = action["arg"]?.ToString() ?? "";
        switch (kind)
        {
            case "media": await MediaActionAsync(arg); break;
            case "volume":
                double.TryParse(action["value"]?.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var v);
                VolumeAction(arg, v); break;
            case "open":
                if (!string.IsNullOrWhiteSpace(arg))
                    try { Process.Start(new ProcessStartInfo(Environment.ExpandEnvironmentVariables(arg)) { UseShellExecute = true }); }
                    catch (Exception e) { Paths.Log("Open: " + e.Message); }
                break;
            case "hikari": HikariAction?.Invoke(arg); break;
        }
    }

    public void Dispose()
    {
        _fast.Stop(); _slow.Stop();
        StopMedia();
        ReleaseDevice();
        try { _enum?.Dispose(); } catch { }
    }
}
