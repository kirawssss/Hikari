using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Hikari.Core;

/// <summary>Online wallpaper sources. All network calls happen here so API keys never reach the UI page.</summary>
public sealed class Sources
{
    private static readonly HttpClient Http = Create();
    private static HttpClient Create()
    {
        var h = new HttpClient(new SocketsHttpHandler { AutomaticDecompression = System.Net.DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(20) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Hikari/1.0 (Windows; wallpaper app)");
        return h;
    }

    private readonly Func<AppSettings> _settings;
    public Sources(Func<AppSettings> settings) => _settings = settings;

    public async Task<SearchResult> SearchAsync(string source, string query, int page, string orientation, string sort, CancellationToken ct)
    {
        try
        {
            return source switch
            {
                "wallhaven" => await Wallhaven(query, page, orientation, sort, "010", ct),
                "wallgeneral" => await Wallhaven(query, page, orientation, sort, "100", ct),
                "motionbgs" => await MotionBgs(query, page, orientation, ct),
                "pexels" => await Pexels(query, page, orientation, ct),
                "pixabay" => await Pixabay(query, page, orientation, ct),
                "catalog" => await Catalog(query, ct),
                _ => new SearchResult { Error = "Source inconnue" },
            };
        }
        catch (OperationCanceledException) { throw; }
        catch (HttpRequestException e) when (e.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden)
        {
            return new SearchResult { Error = "Clé API refusée : vérifie-la dans les Réglages." };
        }
        catch (HttpRequestException e) when ((int?)e.StatusCode == 429)
        {
            return new SearchResult { Error = "Trop de requêtes, attends quelques secondes." };
        }
        catch (Exception e)
        {
            Paths.Log($"Search {source}: {e}");
            return new SearchResult { Error = "Connexion impossible : " + e.Message };
        }
    }

    // ---------------- Wallhaven (anime) ----------------
    private async Task<SearchResult> Wallhaven(string q, int page, string orientation, string sort, string categories, CancellationToken ct)
    {
        var s = _settings();
        var sorting = sort switch { "latest" => "date_added", "random" => "random", "views" => "views", _ => "toplist" };
        var url = $"https://wallhaven.cc/api/v1/search?categories={categories}&purity=100&sorting={sorting}&order=desc&page={page}" +
                  $"&atleast={(orientation == "portrait" ? "1080x1920" : "1920x1080")}&ratios={(orientation == "portrait" ? "portrait" : "landscape")}";
        if (sorting == "toplist") url += "&topRange=1y";
        if (!string.IsNullOrWhiteSpace(q)) url += "&q=" + Uri.EscapeDataString(q);
        if (!string.IsNullOrWhiteSpace(s.WallhavenKey)) url += "&apikey=" + Uri.EscapeDataString(s.WallhavenKey);

        using var doc = await GetJson(url, null, ct);
        var res = new SearchResult();
        foreach (var d in doc.RootElement.GetProperty("data").EnumerateArray())
        {
            var tags = d.TryGetProperty("tags", out var t) && t.ValueKind == JsonValueKind.Array
                ? string.Join(", ", t.EnumerateArray().Take(3).Select(x => x.GetProperty("name").GetString())) : "";
            res.Items.Add(new RemoteItem
            {
                Source = "wallhaven", Type = "image",
                RemoteId = d.GetProperty("id").GetString()!,
                Title = string.IsNullOrEmpty(tags) ? (categories == "010" ? "Illustration anime" : "Fond d'écran") : tags,
                // "original" keeps the picture's own shape; "large" is cut to 3:2 and hides most of a portrait
                Thumb = d.GetProperty("thumbs").TryGetProperty("original", out var orig) && orig.GetString() is { Length: > 0 } o
                    ? o : d.GetProperty("thumbs").GetProperty("large").GetString(),
                Url = d.GetProperty("path").GetString()!,
                Width = d.GetProperty("dimension_x").GetInt32(),
                Height = d.GetProperty("dimension_y").GetInt32(),
                Page = d.GetProperty("url").GetString(),
                Author = "wallhaven",
            });
        }
        var meta = doc.RootElement.GetProperty("meta");
        res.HasMore = meta.GetProperty("current_page").GetInt32() < meta.GetProperty("last_page").GetInt32();
        return res;
    }

    // ---------------- MotionBGs (live wallpapers) ----------------
    // Used with the permission of motionbgs.com (December 2026), on the condition that every wallpaper says it comes
    // from MotionBGs. One request per page of 36: the lists of the site, nothing else.
    private const string MotionBgsHost = "https://motionbgs.com";
    private static readonly System.Text.RegularExpressions.Regex MbItem = new(
        "<a title=\"([^\"]+?)(?: live wallpaper)?\" href=(/[^ >]+)>(.*?)</a>", System.Text.RegularExpressions.RegexOptions.Singleline);

    private async Task<SearchResult> MotionBgs(string q, int page, string orientation, CancellationToken ct)
    {
        bool portrait = orientation == "portrait";
        var tag = string.Join("-", (q ?? "").ToLowerInvariant().Split(new[] { ' ', '-', '_' }, StringSplitOptions.RemoveEmptyEntries)
            .Select(w => new string(w.Where(char.IsLetterOrDigit).ToArray())).Where(w => w.Length > 0));
        string basePath = tag.Length > 0 ? $"/tag:{tag}/" : portrait ? "/mobile/" : "/4k/";
        string? html = await MbGet(basePath + (page > 1 ? page + "/" : ""), ct);
        // not a known tag: the site's own search (one page)
        if (tag.Length > 0 && page == 1 && (html == null || !html.Contains("<span class=ttl>")))
            html = await MbGet("/search?q=" + Uri.EscapeDataString(q!.Trim()), ct);
        if (html == null) return new SearchResult { HasMore = false };

        var res = new SearchResult();
        var pag = html.IndexOf("<section class=pag>", StringComparison.Ordinal);
        res.HasMore = pag >= 0 && html.IndexOf("Next", pag, StringComparison.Ordinal) > 0;
        foreach (System.Text.RegularExpressions.Match m in MbItem.Matches(html))
        {
            var href = m.Groups[2].Value;
            var body = m.Groups[3].Value;
            if (!body.Contains("<span class=ttl>")) continue;
            bool mobile = href.StartsWith("/mobile/");
            // the site has no vertical pages per tag: a portrait search shows the landscape ones (framed whole by "Auto")
            if (mobile != portrait && !(portrait && tag.Length > 0)) continue;
            var img = System.Text.RegularExpressions.Regex.Match(body, "src=(/i/c/[^ >]+/media/(\\d+)/([^/ >]+?)(?:\\.\\d+x\\d+)?\\.(?:jpg|png|webp))");
            if (!img.Success) continue;
            string id = img.Groups[2].Value, name = img.Groups[3].Value;
            bool is4k = System.Text.RegularExpressions.Regex.IsMatch(body, "class=frm>\\s*4K");
            var thumb = MotionBgsHost + (mobile ? img.Groups[1].Value : System.Text.RegularExpressions.Regex.Replace(img.Groups[1].Value, "^/i/c/\\d+x\\d+/", "/i/c/546x308/"));
            res.Items.Add(new RemoteItem
            {
                Source = "motionbgs", Type = "video", RemoteId = id,
                Title = System.Net.WebUtility.HtmlDecode(m.Groups[1].Value).Trim(),
                Thumb = thumb, Page = MotionBgsHost + href, Author = "MotionBGs",
                Url = MotionBgsHost + (mobile ? $"/dl/mhd/{id}/" : is4k ? $"/dl/4k/{id}/" : $"/dl/hd/{id}/"),
                Preview = MotionBgsHost + $"/media/{id}/{name}." + (mobile ? "304x540.mp4" : "960x540.mp4"),
                Width = mobile ? 1080 : is4k ? 3840 : 1920, Height = mobile ? 1920 : is4k ? 2160 : 1080,
            });
        }
        return res;
    }

    private static async Task<string?> MbGet(string path, CancellationToken ct)
    {
        using var resp = await Http.GetAsync(MotionBgsHost + path, ct);
        if (resp.StatusCode == System.Net.HttpStatusCode.NotFound) return null;
        resp.EnsureSuccessStatusCode();
        return await resp.Content.ReadAsStringAsync(ct);
    }

    // ---------------- Pexels (video) ----------------
    private async Task<SearchResult> Pexels(string q, int page, string orientation, CancellationToken ct)
    {
        var key = _settings().PexelsKey;
        if (string.IsNullOrWhiteSpace(key)) return new SearchResult { Error = "NEEDKEY:pexels" };
        // "popular" knows no orientation: portrait screens get a search that does
        if (string.IsNullOrWhiteSpace(q) && orientation == "portrait") q = "aesthetic";
        var url = string.IsNullOrWhiteSpace(q)
            ? $"https://api.pexels.com/videos/popular?per_page=40&page={page}&min_duration=5"
            : $"https://api.pexels.com/videos/search?per_page=40&page={page}&query={Uri.EscapeDataString(q)}&orientation={(orientation == "portrait" ? "portrait" : "landscape")}";
        using var doc = await GetJson(url, ("Authorization", key), ct);
        var res = new SearchResult();
        foreach (var v in doc.RootElement.GetProperty("videos").EnumerateArray())
        {
            var item = new RemoteItem
            {
                Source = "pexels", Type = "video",
                RemoteId = v.GetProperty("id").GetInt64().ToString(),
                Width = v.GetProperty("width").GetInt32(), Height = v.GetProperty("height").GetInt32(),
                Thumb = v.GetProperty("image").GetString(),
                Page = v.GetProperty("url").GetString(),
                Author = v.TryGetProperty("user", out var u) ? u.GetProperty("name").GetString() : null,
            };
            item.Title = TitleFromSlug(item.Page) ?? "Vidéo Pexels";
            foreach (var f in v.GetProperty("video_files").EnumerateArray())
            {
                if (f.GetProperty("file_type").GetString() != "video/mp4") continue;
                int w = f.TryGetProperty("width", out var fw) && fw.ValueKind == JsonValueKind.Number ? fw.GetInt32() : 0;
                int h = f.TryGetProperty("height", out var fh) && fh.ValueKind == JsonValueKind.Number ? fh.GetInt32() : 0;
                item.Variants.Add((w, h, f.GetProperty("link").GetString()!));
            }
            if (item.Variants.Count == 0) continue;
            item.Preview = item.Variants.OrderBy(x => Math.Min(x.w, x.h)).First().url;
            item.Url = PickVariant(item.Variants);
            res.Items.Add(item);
        }
        res.HasMore = doc.RootElement.TryGetProperty("next_page", out var np) && np.ValueKind == JsonValueKind.String;
        return res;
    }

    // ---------------- Pixabay (video) ----------------
    private async Task<SearchResult> Pixabay(string q, int page, string orientation, CancellationToken ct)
    {
        var key = _settings().PixabayKey;
        if (string.IsNullOrWhiteSpace(key)) return new SearchResult { Error = "NEEDKEY:pixabay" };
        var url = $"https://pixabay.com/api/videos/?key={Uri.EscapeDataString(key)}&per_page=80&page={page}&safesearch=true&order=popular";
        if (!string.IsNullOrWhiteSpace(q)) url += "&q=" + Uri.EscapeDataString(q);
        using var doc = await GetJson(url, null, ct);
        var res = new SearchResult();
        foreach (var v in doc.RootElement.GetProperty("hits").EnumerateArray())
        {
            var vids = v.GetProperty("videos");
            var item = new RemoteItem
            {
                Source = "pixabay", Type = "video",
                RemoteId = v.GetProperty("id").GetInt64().ToString(),
                Title = Capitalize(v.GetProperty("tags").GetString() ?? "Vidéo Pixabay"),
                Page = v.GetProperty("pageURL").GetString(),
                Author = v.TryGetProperty("user", out var u) ? u.GetString() : null,
            };
            foreach (var size in new[] { "large", "medium", "small", "tiny" })
            {
                if (!vids.TryGetProperty(size, out var s)) continue;
                var link = s.GetProperty("url").GetString();
                if (string.IsNullOrEmpty(link)) continue;
                int w = s.GetProperty("width").GetInt32(), h = s.GetProperty("height").GetInt32();
                item.Variants.Add((w, h, link));
                if (item.Thumb == null && s.TryGetProperty("thumbnail", out var th) && th.GetString() is { Length: > 0 } ts) item.Thumb = ts;
            }
            if (item.Variants.Count == 0) continue;
            if (item.Thumb == null && v.TryGetProperty("picture_id", out var pid) && pid.GetString() is { Length: > 0 } p)
                item.Thumb = $"https://i.vimeocdn.com/video/{p}_640x360.jpg";
            var best = item.Variants.OrderByDescending(x => x.w * x.h).First();
            item.Width = best.w; item.Height = best.h;
            bool portrait = item.Height > item.Width;
            if (orientation == "portrait" && !portrait) continue;
            if (orientation != "portrait" && portrait) continue;
            item.Preview = item.Variants.OrderBy(x => x.w * x.h).First().url;
            item.Url = PickVariant(item.Variants);
            res.Items.Add(item);
        }
        int total = doc.RootElement.GetProperty("totalHits").GetInt32();
        res.HasMore = page * 80 < total;
        return res;
    }

    // ---------------- Catalogue (user links) ----------------
    private async Task<SearchResult> Catalog(string q, CancellationToken ct)
    {
        var entries = new List<CatalogEntry>(Json.Load(Paths.CatalogFile, () => new List<CatalogEntry>()));
        foreach (var url in _settings().CatalogUrls)
        {
            try
            {
                var txt = await Http.GetStringAsync(url, ct);
                var list = JsonSerializer.Deserialize<List<CatalogEntry>>(txt, Json.Options);
                if (list != null) entries.AddRange(list);
            }
            catch (Exception e) { Paths.Log($"Catalog {url}: {e.Message}"); }
        }
        var res = new SearchResult();
        foreach (var e in entries)
        {
            if (string.IsNullOrWhiteSpace(e.Url)) continue;
            if (!string.IsNullOrWhiteSpace(q) && !(e.Title.Contains(q, StringComparison.OrdinalIgnoreCase) || e.Tags.Any(t => t.Contains(q, StringComparison.OrdinalIgnoreCase))))
                continue;
            res.Items.Add(new RemoteItem
            {
                Source = "catalog", Type = e.Type is "image" ? "image" : "video",
                RemoteId = StableId(e.Url), Title = e.Title, Url = e.Url, Thumb = e.Thumb,
                Preview = e.Type == "image" ? null : e.Url, Page = e.Url,
            });
        }
        return res;
    }

    public static void AddCatalogEntry(CatalogEntry entry)
    {
        var list = Json.Load(Paths.CatalogFile, () => new List<CatalogEntry>());
        list.RemoveAll(e => e.Url == entry.Url);
        list.Insert(0, entry);
        Json.Save(Paths.CatalogFile, list);
    }

    public static void RemoveCatalogEntry(string url)
    {
        var list = Json.Load(Paths.CatalogFile, () => new List<CatalogEntry>());
        if (list.RemoveAll(e => e.Url == url || StableId(e.Url) == url) > 0) Json.Save(Paths.CatalogFile, list);
    }

    // ---------------- helpers ----------------
    private static async Task<JsonDocument> GetJson(string url, (string, string)? header, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        if (header is { } hd) req.Headers.TryAddWithoutValidation(hd.Item1, hd.Item2);
        using var resp = await Http.SendAsync(req, ct);
        resp.EnsureSuccessStatusCode();
        await using var s = await resp.Content.ReadAsStreamAsync(ct);
        return await JsonDocument.ParseAsync(s, cancellationToken: ct);
    }

    /// <summary>Best file for a desktop: closest to 1080p/1440p short side, capped at 4K to keep the cache sane.</summary>
    private static string PickVariant(List<(int w, int h, string url)> v)
    {
        var withSize = v.Where(x => x.w > 0 && x.h > 0).ToList();
        if (withSize.Count == 0) return v[0].url;
        var good = withSize.Where(x => Math.Min(x.w, x.h) >= 1080 && Math.Min(x.w, x.h) <= 1440).OrderBy(x => x.w * x.h).FirstOrDefault();
        if (good.url != null) return good.url;
        var upTo4k = withSize.Where(x => Math.Min(x.w, x.h) <= 2160).OrderByDescending(x => x.w * x.h).FirstOrDefault();
        return upTo4k.url ?? withSize.OrderBy(x => x.w * x.h).First().url;
    }

    private static string? TitleFromSlug(string? page)
    {
        if (page == null) return null;
        var seg = page.TrimEnd('/').Split('/').LastOrDefault() ?? "";
        var parts = seg.Split('-').Where(p => !p.All(char.IsDigit)).ToArray();
        return parts.Length == 0 ? null : Capitalize(string.Join(' ', parts));
    }

    private static string Capitalize(string s) => s.Length == 0 ? s : char.ToUpper(s[0]) + s[1..];

    public static string StableId(string s)
    {
        var hash = System.Security.Cryptography.SHA1.HashData(System.Text.Encoding.UTF8.GetBytes(s));
        return Convert.ToHexString(hash)[..16].ToLowerInvariant();
    }
}
