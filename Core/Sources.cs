using System;
using Rx = System.Text.RegularExpressions.Regex;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Hikari.Core;

/// <summary>Online wallpaper sources. All network calls happen here so API keys never reach the UI page.</summary>
public sealed partial class Sources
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

    public async Task<SearchResult> SearchAsync(string source, string query, int page, string orientation, string sort, CancellationToken ct,
        Action<SearchResult>? part = null)
    {
        try
        {
            return source switch
            {
                "allvideo" => await AllVideos(query, page, orientation, ct, part),
                "allimage" => await AllImages(query, page, orientation, sort, ct, part),
                "livewallpapers4free" => await LiveWallpapers4Free(query, page, orientation, ct),
                "wallpaperscom" => await WallpapersCom(query, page, orientation, ct),
                "uhdpaper" => await UhdPaper(query, page, orientation, ct),
                "wallpaperscraft" => await WallpapersCraft(query, page, orientation, ct),
                "wallpapercave" => await WallpaperCave(query, page, orientation, ct),
                "desktopnexus" => await DesktopNexus(query, page, orientation, ct),
                "wallhaven" => await Wallhaven(query, page, orientation, sort, "010", ct),
                "wallgeneral" => await Wallhaven(query, page, orientation, sort, "100", ct),
                "motionbgs" => await MotionBgs(query, page, orientation, ct),
                "moewalls" or "wallpaperwaifu" => await WpWalls(source, query, page, orientation, ct),
                "desktophut" => await DesktopHut(query, page, orientation, ct),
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

    // ---------------- Every video source at once ----------------
    // One search across all partner sites (and Pexels/Pixabay when the user has a key), mixed one by one so each
    // site shows up near the top. A site that fails or is slow does not stop the others.
    private async Task<SearchResult> AllVideos(string q, int page, string orientation, CancellationToken ct, Action<SearchResult>? part)
    {
        Task<SearchResult> Safe(string name, Func<Task<SearchResult>> run) => SafePart(name, run, part);
        var s = _settings();
        var jobs = new List<Task<SearchResult>>
        {
            Safe("motionbgs", () => MotionBgs(q, page, orientation, ct)),
            Safe("moewalls", () => WpWalls("moewalls", q, page, orientation, ct)),
            Safe("desktophut", () => DesktopHut(q, page, orientation, ct)),
            Safe("wallpaperwaifu", () => WpWalls("wallpaperwaifu", q, page, orientation, ct)),
            Safe("livewallpapers4free", () => LiveWallpapers4Free(q, page, orientation, ct)),
        };
        if (!string.IsNullOrWhiteSpace(s.PexelsKey)) jobs.Add(Safe("pexels", () => Pexels(q, page, orientation, ct)));
        if (!string.IsNullOrWhiteSpace(s.PixabayKey)) jobs.Add(Safe("pixabay", () => Pixabay(q, page, orientation, ct)));
        return Mix(await Task.WhenAll(jobs), "Connexion impossible aux sites de fonds animés.");
    }

    /// <summary>Several results mixed one by one, so every site shows up near the top.</summary>
    private static SearchResult Mix(SearchResult[] parts, string error)
    {
        var res = new SearchResult { HasMore = parts.Any(p => p.HasMore) };
        for (int i = 0; parts.Any(p => i < p.Items.Count); i++)
            foreach (var p in parts) if (i < p.Items.Count) res.Items.Add(p.Items[i]);
        if (res.Items.Count == 0 && parts.All(p => p.Error != null)) res.Error = error;
        res.Down = parts.SelectMany(p => p.Down).Distinct().ToList();
        return res;
    }

    /// <summary>Like Safe, and hands each site's answer over as soon as it arrives, so the page fills in while slower sites still load.</summary>
    private static async Task<SearchResult> SafePart(string name, Func<Task<SearchResult>> run, Action<SearchResult>? part)
    {
        var r = await Safe(name, run);
        if (part != null && r.Items.Count > 0) try { part(r); } catch { }
        return r;
    }

    private static async Task<SearchResult> Safe(string name, Func<Task<SearchResult>> run)
    {
        try { return await run(); }
        catch (OperationCanceledException) { throw; }
        catch (Exception e) { Paths.Log($"Search {name}: {e.Message}"); return new SearchResult { Error = e.Message, Down = { name } }; }
    }

    // Tags that must be on the picture: a loose word search mixes moods up (rain gave a racing car, minimalist a library).
    private static readonly Dictionary<string, string> CoverTags = new()
    {
        ["anime"] = "+anime girls", ["rain"] = "+rain", ["nature"] = "+nature +landscape", ["cyberpunk"] = "+cyberpunk",
        ["space"] = "+space +planet", ["night city"] = "+cityscape +night", ["ocean"] = "+sea +waves", ["fantasy"] = "+fantasy art +castle",
        ["games"] = "+pixel art", ["minimalist"] = "+minimalism", ["sakura"] = "+cherry blossom", ["mountains"] = "+mountains +snow",
        ["cars"] = "+car", ["lofi"] = "+lofi", ["sunset"] = "+sunset", ["dark"] = "+dark +forest",
    };

    /// <summary>Pictures for the mood cards of "Qu'est-ce qui te plaît ?": for each mood, the most-favourited wallpapers on
    /// Wallhaven carrying its tags, best first (anime-style moods search the anime pictures). Empty when Wallhaven cannot be reached.</summary>
    public async Task<List<string>> ThemeCoversAsync(string theme, CancellationToken ct)
    {
        var categories = theme is "anime" or "lofi" ? "010" : "110";
        var q = CoverTags.TryGetValue(theme, out var tags) ? tags : theme;
        var url = $"https://wallhaven.cc/api/v1/search?categories={categories}&purity=100&sorting=favorites&order=desc" +
                  $"&atleast=1920x1080&ratios=landscape&q={Uri.EscapeDataString(q)}";
        var list = new List<string>();
        try
        {
            using var doc = await GetJson(url, null, ct);
            foreach (var d in doc.RootElement.GetProperty("data").EnumerateArray().Take(6))
                if (d.GetProperty("thumbs").TryGetProperty("large", out var l) && l.GetString() is { Length: > 0 } s) list.Add(s);
        }
        catch (OperationCanceledException) { }
        catch (Exception e) { Paths.Log($"Theme cover {theme}: {e.Message}"); }
        return list;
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
        var keys = new Dictionary<string, string>();
        foreach (var d in doc.RootElement.GetProperty("data").EnumerateArray())
        {
            keys[d.GetProperty("id").GetString()!] = SortKey(d, sorting);
            var tags = d.TryGetProperty("tags", out var t) && t.ValueKind == JsonValueKind.Array
                ? string.Join(", ", t.EnumerateArray().Take(3).Select(x => x.GetProperty("name").GetString())) : "";
            res.Items.Add(new RemoteItem
            {
                // anime pictures get the anime treatment (sakura petals, label); everything else is a plain wallpaper
                Source = d.TryGetProperty("category", out var cat) && cat.GetString() != "anime" ? "wallgeneral" : "wallhaven", Type = "image",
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
        if (s.HideAi && res.Items.Count > 0 && !string.IsNullOrWhiteSpace(s.WallhavenKey))
        {
            // Without a key Wallhaven already leaves AI art out; with one it follows the account's own setting. Then the
            // pictures tagged « AI art » are listed in the same order as the results, as far as this page goes, and taken out.
            var aiUrl = Rx.Replace(url, "&q=[^&]*", "") + "&q=" + Uri.EscapeDataString("id:" + WallhavenAiTag);
            aiUrl = Rx.Replace(aiUrl, "&page=\\d+", "");
            if (sorting == "random") aiUrl = aiUrl.Replace("sorting=random", "sorting=favorites");
            var last = sorting == "random" ? null : keys[res.Items[^1].RemoteId];
            var ai = await WallhavenAiIds(aiUrl, sorting == "random" ? "favorites" : sorting, last, ct);
            res.Items.RemoveAll(i => ai.Contains(i.RemoteId));
        }
        return res;
    }

    private const int WallhavenAiTag = 133451; // « AI art »
    private sealed class AiList { public readonly HashSet<string> Ids = new(); public int Pages; public bool Done; public string? Last; public readonly SemaphoreSlim Lock = new(1, 1); }
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, AiList> AiLists = new();

    /// <summary>What the results are ordered by, comparable as text (numbers padded).</summary>
    private static string SortKey(JsonElement d, string sorting) => sorting switch
    {
        "date_added" => d.TryGetProperty("created_at", out var c) ? c.GetString() ?? "" : "",
        "views" => (d.TryGetProperty("views", out var v) ? v.GetInt64() : 0).ToString("D12"),
        _ => (d.TryGetProperty("favorites", out var f) ? f.GetInt64() : 0).ToString("D12"),
    };

    /// <summary>The AI pictures of a search, read page by page (and kept) until past the given sort key.
    /// Without a key (random order), the most favourited ones.</summary>
    private async Task<HashSet<string>> WallhavenAiIds(string baseUrl, string sorting, string? until, CancellationToken ct)
    {
        var list = AiLists.GetOrAdd(baseUrl, _ => new AiList());
        await list.Lock.WaitAsync(ct);
        try
        {
            for (int n = 0; n < 6 && !list.Done; n++)
            {
                if (list.Pages > 0 && (until == null ? list.Pages >= 3 : string.CompareOrdinal(list.Last, until) < 0)) break;
                using var doc = await GetJson(baseUrl + "&page=" + (list.Pages + 1), null, ct);
                foreach (var d in doc.RootElement.GetProperty("data").EnumerateArray())
                {
                    list.Ids.Add(d.GetProperty("id").GetString()!);
                    list.Last = SortKey(d, sorting);
                }
                list.Pages++;
                var meta = doc.RootElement.GetProperty("meta");
                list.Done = meta.GetProperty("current_page").GetInt32() >= meta.GetProperty("last_page").GetInt32();
            }
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception e) { Paths.Log("Wallhaven AI list: " + e.Message); }
        finally { list.Lock.Release(); }
        return list.Ids;
    }

    // Words the other sites put on AI pictures. Kept strict: « Ai » alone is also a name (Hoshino Ai, Enma Ai).
    private static readonly Rx AiWords = new(@"[(\[]\s*ai\s*[)\]]|\b(?:ai[\s_-]*(?:generated|art|artwork|image|illustration|wallpaper|made|created|render|girl|boy|woman|man|waifu|anime|portrait|character)|generated[\s_-]+(?:by|with)[\s_-]+ai|made[\s_-]+(?:by|with)[\s_-]+ai|midjourney|stable[\s_-]*diffusion|dall[\s_-]*e|novelai|niji[\s_-]*journey|leonardo[\s_-]*ai|firefly[\s_-]*ai)\b",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Compiled);
    /// <summary>True for a wallpaper that says it was made with AI (title or page address).</summary>
    public static bool LooksAi(RemoteItem r) => AiWords.IsMatch(r.Title ?? "") || AiWords.IsMatch((r.Page ?? "").Replace('-', ' ').Replace('/', ' '));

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
            // the 4K file only when the user's limit allows it, the HD one otherwise
            bool is4k = System.Text.RegularExpressions.Regex.IsMatch(body, "class=frm>\\s*4K") && QualityLimit() >= 2160;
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

    // ---------------- MoeWalls / Wallpaper Waifu (live wallpapers) ----------------
    // Both used with their permission (December 2026), credited under every wallpaper. Same site engine: a list page
    // per 16-22 wallpapers; the file itself is only looked up when the user downloads one (ResolveDownloadAsync).
    private static readonly Dictionary<string, (string Host, string Name)> WpSites = new()
    {
        ["moewalls"] = ("moewalls.com", "MoeWalls"),
        ["wallpaperwaifu"] = ("wallpaperwaifu.com", "Wallpaper Waifu"),
    };

    private async Task<SearchResult> WpWalls(string source, string q, int page, string orientation, CancellationToken ct)
    {
        var (host, name) = WpSites[source];
        q = (q ?? "").Trim();
        var path = (page > 1 ? $"/page/{page}/" : "/") + (q.Length > 0 ? "?s=" + Uri.EscapeDataString(q) : "");
        string? html = await GetPage($"https://{host}{path}", ct);
        if (html == null) return new SearchResult { HasMore = false };

        var res = new SearchResult { HasMore = html.Contains($"/page/{page + 1}/") };
        var all = new List<RemoteItem>();
        foreach (var chunk in html.Split("<article").Skip(1))
        {
            var id = Rx.Match(chunk, "post-(\\d+)").Groups[1].Value;
            var link = Rx.Match(chunk, $"<a [^>]*href=\"(https://{Rx.Escape(host)}/[^\"]+/)\"[^>]*>");
            var thumb = Rx.Match(chunk, $"(?:data-)?src=\"(https://{Rx.Escape(host)}/wp-content/uploads/(\\d{{4}})/\\d\\d/([^\"]+?)-thumb(?:-\\d+x\\d+)?\\.(?:jpg|jpeg|png|webp))\"");
            if (id.Length == 0 || !link.Success || !thumb.Success) continue;
            var title = Rx.Match(link.Value, "title=\"([^\"]+)\"").Groups[1].Value;
            if (title.Length == 0) title = Rx.Match(chunk, "class=\"(?:wall-caption|[^\"]*entry-title)\"[^>]*>\\s*(?:<a[^>]*>)?([^<]+)").Groups[1].Value;
            title = Rx.Replace(System.Net.WebUtility.HtmlDecode(title).Trim(), "\\s*Live Wallpaper$", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            var r = Rx.Match(chunk, "/resolution/(\\d+)x(\\d+)/");
            int w = r.Success ? int.Parse(r.Groups[1].Value) : 1920, h = r.Success ? int.Parse(r.Groups[2].Value) : 1080;
            var t = thumb.Groups[1].Value;
            // a sharper thumbnail when the site lists one
            var big = Rx.Match(chunk, $"https://{Rx.Escape(host)}/wp-content/uploads/[^\" ]+-thumb-728x410\\.(?:jpg|jpeg|png|webp)");
            if (big.Success) t = big.Value;
            all.Add(new RemoteItem
            {
                Source = source, Type = "video", RemoteId = id, Title = title, Author = name,
                Thumb = t, Page = link.Groups[1].Value, Url = link.Groups[1].Value, Width = w, Height = h,
                Preview = $"https://{host}/wp-content/uploads/preview/{thumb.Groups[2].Value}/{thumb.Groups[3].Value}-preview.webm",
            });
        }
        // these sites have few vertical wallpapers: a portrait search keeps them first, or shows the rest whole ("Auto")
        bool portrait = orientation == "portrait";
        var fit = all.Where(i => (i.Height > i.Width) == portrait).ToList();
        res.Items = fit.Count > 0 ? fit : all;
        return res;
    }

    // ---------------- DesktopHut (live wallpapers) ----------------
    // Used with their permission (December 2026), credited under every wallpaper. One list page of 30 per request.
    private async Task<SearchResult> DesktopHut(string q, int page, string orientation, CancellationToken ct)
    {
        q = (q ?? "").Trim();
        bool portrait = orientation == "portrait";
        string path = q.Length > 0 ? "/search?q=" + Uri.EscapeDataString(q) + (page > 1 ? "&page=" + page : "")
            : portrait ? "/category/phone-live-wallpapers" + (page > 1 ? "?page=" + page : "")
            : page > 1 ? "/?page=" + page : "/";
        string? html = await GetPage("https://www.desktophut.com" + path, ct);
        if (html == null) return new SearchResult { HasMore = false };

        var res = new SearchResult { HasMore = html.Contains("page=" + (page + 1)) };
        foreach (System.Text.RegularExpressions.Match m in Rx.Matches(html,
            "<a href=\"(/[^\"]+)\" class=\"[^\"]*wallpaper-card[^\"]*\"[^>]*>([\\s\\S]*?)</a>"))
        {
            var body = m.Groups[2].Value;
            var img = Rx.Match(body, "<img src=\"(https://www\\.desktophut\\.com/images/([^\"/]+)\\.(?:webp|jpg|jpeg|png))\"");
            var r = Rx.Match(body, "badge-res\">\\s*(\\d+)x(\\d+)");
            // only plain videos: "Scene"/"WEB" entries are Wallpaper Engine projects, not files Hikari can play
            if (!img.Success || !r.Success) continue;
            int w = int.Parse(r.Groups[1].Value), h = int.Parse(r.Groups[2].Value);
            if (!portrait && h > w) continue;
            var title = Rx.Match(body, "class=\"card-title\">([^<]+)").Groups[1].Value;
            res.Items.Add(new RemoteItem
            {
                Source = "desktophut", Type = "video", RemoteId = m.Groups[1].Value.TrimStart('/'),
                Title = Rx.Replace(System.Net.WebUtility.HtmlDecode(title).Trim(), "\\s*Live Wallpaper$", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
                Thumb = img.Groups[1].Value, Page = "https://www.desktophut.com" + m.Groups[1].Value, Author = "DesktopHut",
                Url = "https://www.desktophut.com" + m.Groups[1].Value, // the file link is read from this page at download time
                Preview = Rx.Match(body, "data-src=\"([^\"]+\\.mp4)\"").Groups[1].Value is { Length: > 0 } p ? p : null,
                Width = w, Height = h,
            });
        }
        return res;
    }

    private static async Task<string?> GetPage(string url, CancellationToken ct)
    {
        using var resp = await Http.GetAsync(url, ct);
        if (resp.StatusCode == System.Net.HttpStatusCode.NotFound) return null;
        resp.EnsureSuccessStatusCode();
        return await resp.Content.ReadAsStringAsync(ct);
    }

    /// <summary>For sources whose file link is only on the wallpaper's own page: one request, at download time.</summary>
    public static async Task<(string Url, string? Referer)> ResolveDownloadAsync(RemoteItem r, string url, CancellationToken ct)
    {
        if (await ResolvePartnerAsync(r, url, ct) is { } partner) return partner;
        if (r.Source == "desktophut" && !url.Contains("/files/"))
        {
            var page = await GetPage(url, ct) ?? throw new InvalidOperationException("Ce fond n'existe plus sur DesktopHut");
            var f = Rx.Match(page, "https://(?:www|media)\\.desktophut\\.com/files/[^\"'\\s<>]+\\.(?:mp4|webm)");
            if (!f.Success) throw new InvalidOperationException("Lien de téléchargement introuvable sur DesktopHut");
            return (f.Value, url);
        }
        if (!WpSites.TryGetValue(r.Source ?? "", out var site) || url.Contains("/download.php")) return (url, null);
        var html = await GetPage(url, ct) ?? throw new InvalidOperationException("Ce fond n'existe plus sur " + site.Name);
        var m = Rx.Match(html, "id=\"(?:moe|wf)-download\"[^>]*?data-url=\"([^\"]+)\"");
        if (!m.Success) throw new InvalidOperationException("Lien de téléchargement introuvable sur " + site.Name);
        return ($"https://go.{site.Host}/download.php?video={m.Groups[1].Value}", url);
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
            var pv = PickVariant(item.Variants);
            item.Url = pv.url;
            if (pv.w > 0) { item.Width = pv.w; item.Height = pv.h; }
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
            var pick = PickVariant(item.Variants);
            item.Url = pick.url;
            if (pick.w > 0) { item.Width = pick.w; item.Height = pick.h; }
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

    /// <summary>The largest short side the user wants for downloads (Réglages > Qualité des téléchargements).</summary>
    internal int QualityLimit()
    {
        var q = _settings().DownloadQuality;
        if (q < 0) return int.MaxValue;
        if (q == 0) return System.Windows.Forms.Screen.AllScreens.Select(s => Math.Min(s.Bounds.Width, s.Bounds.Height)).DefaultIfEmpty(1080).Max();
        return q;
    }

    /// <summary>The biggest file within the user's limit; when every file is bigger, the smallest one.</summary>
    private (int w, int h, string url) PickVariant(List<(int w, int h, string url)> v)
    {
        var withSize = v.Where(x => x.w > 0 && x.h > 0).ToList();
        if (withSize.Count == 0) return v[0];
        int limit = QualityLimit();
        var fit = withSize.Where(x => Math.Min(x.w, x.h) <= limit + 8).OrderByDescending(x => x.w * x.h).FirstOrDefault();
        return fit.url != null ? fit : withSize.OrderBy(x => x.w * x.h).First();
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
