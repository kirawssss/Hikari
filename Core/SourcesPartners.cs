using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Rx = System.Text.RegularExpressions.Regex;

namespace Hikari.Core;

// Partner sites that allowed Hikari to list their wallpapers (December 2026), on the condition that each wallpaper is
// credited below it (done by the UI from RemoteItem.Source). One request per page of results; when a site only gives
// the file on the wallpaper's own page, that page is read once, at download time (ResolvePartnerAsync).
public sealed partial class Sources
{
    private const int PageSize = 24;

    // ---------------- every image source at once ----------------
    private async Task<SearchResult> AllImages(string q, int page, string orientation, string sort, CancellationToken ct, Action<SearchResult>? part)
    {
        Task<SearchResult> Safe(string name, Func<Task<SearchResult>> run) => SafePart(name, run, part);
        var parts = await Task.WhenAll(
            Safe("wallhaven", () => Wallhaven(q, page, orientation, sort, "110", ct)),
            Safe("uhdpaper", () => UhdPaper(q, page, orientation, ct)),
            Safe("wallpaperscraft", () => WallpapersCraft(q, page, orientation, ct)),
            Safe("wallpapercave", () => WallpaperCave(q, page, orientation, ct)),
            Safe("desktopnexus", () => DesktopNexus(q, page, orientation, ct)),
            Safe("wallpaperscom", () => WallpapersCom(q, page, orientation, ct)));
        return Mix(parts, "Connexion impossible aux sites de fonds d'écran.");
    }

    /// <summary>
    /// "Pour toi": one theme on every site of a kind, each site given <paramref name="perSite"/> to answer. A slow site
    /// is left out of this page rather than holding it back.
    /// </summary>
    public async Task<SearchResult> SearchEverySiteAsync(string kind, string q, int page, string orientation, TimeSpan perSite, CancellationToken ct)
    {
        var s = _settings();
        var sites = new List<(string Name, Func<CancellationToken, Task<SearchResult>> Run)>();
        if (kind == "image")
        {
            sites.Add(("wallhaven", c => Wallhaven(q, page, orientation, "top", "110", c)));
            sites.Add(("uhdpaper", c => UhdPaper(q, page, orientation, c)));
            sites.Add(("wallpaperscraft", c => WallpapersCraft(q, page, orientation, c)));
            sites.Add(("wallpapercave", c => WallpaperCave(q, page, orientation, c)));
            sites.Add(("desktopnexus", c => DesktopNexus(q, page, orientation, c)));
            sites.Add(("wallpaperscom", c => WallpapersCom(q, page, orientation, c)));
        }
        else
        {
            sites.Add(("motionbgs", c => MotionBgs(q, page, orientation, c)));
            sites.Add(("moewalls", c => WpWalls("moewalls", q, page, orientation, c)));
            sites.Add(("desktophut", c => DesktopHut(q, page, orientation, c)));
            sites.Add(("wallpaperwaifu", c => WpWalls("wallpaperwaifu", q, page, orientation, c)));
            sites.Add(("livewallpapers4free", c => LiveWallpapers4Free(q, page, orientation, c)));
            if (!string.IsNullOrWhiteSpace(s.PexelsKey)) sites.Add(("pexels", c => Pexels(q, page, orientation, c)));
            if (!string.IsNullOrWhiteSpace(s.PixabayKey)) sites.Add(("pixabay", c => Pixabay(q, page, orientation, c)));
        }
        var parts = await Task.WhenAll(sites.Select(async site =>
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(perSite);
            try { return await site.Run(cts.Token); }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return new SearchResult { Down = { site.Name } }; }
            catch (OperationCanceledException) { throw; }
            catch (Exception e) { Paths.Log($"Search {site.Name}: {e.Message}"); return new SearchResult { Down = { site.Name } }; }
        }));
        return Mix(parts, "");
    }

    private static string Clean(string s) => WebUtility.HtmlDecode(s ?? "").Trim();
    private static string Slug(string q) => string.Join("-", (q ?? "").ToLowerInvariant()
        .Split(new[] { ' ', '-', '_' }, StringSplitOptions.RemoveEmptyEntries)
        .Select(w => new string(w.Where(char.IsLetterOrDigit).ToArray())).Where(w => w.Length > 0));
    private static (int W, int H) Nominal(bool portrait) => portrait ? (1080, 1920) : (3840, 2160);

    /// <summary>A page, or null when the site says it does not exist (404) or is past the last page (400).</summary>
    private static async Task<string?> GetPageOrNull(string url, CancellationToken ct, string? referer = null)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        if (referer != null) req.Headers.Referrer = new Uri(referer);
        using var resp = await Http.SendAsync(req, ct);
        if (resp.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.BadRequest) return null;
        resp.EnsureSuccessStatusCode();
        return await resp.Content.ReadAsStringAsync(ct);
    }

    // ---------------- LiveWallpapers4Free (live wallpapers, WordPress API) ----------------
    private async Task<SearchResult> LiveWallpapers4Free(string q, int page, string orientation, CancellationToken ct)
    {
        var url = $"https://livewallpapers4free.com/wp-json/wp/v2/posts?per_page={PageSize}&page={page}&_fields=id,title,link,content,yoast_head_json.og_image";
        if (!string.IsNullOrWhiteSpace(q)) url += "&search=" + Uri.EscapeDataString(q.Trim());
        var json = await GetPageOrNull(url, ct);
        if (json == null) return new SearchResult();
        using var doc = JsonDocument.Parse(json);
        var res = new SearchResult();
        foreach (var p in doc.RootElement.EnumerateArray())
        {
            var html = p.GetProperty("content").GetProperty("rendered").GetString() ?? "";
            // the download links are labelled with their file name: hd, 2k, 4k, 8k
            var files = Rx.Matches(html, "<a[^>]+href=\"(https://livewallpapers4free\\.com/download/\\d+/)\"[^>]*>([\\s\\S]{0,200}?)</a>")
                .Select(m => (Url: m.Groups[1].Value, Label: Rx.Replace(m.Groups[2].Value, "<[^>]+>", " ").ToLowerInvariant())).ToList();
            if (files.Count == 0) continue;
            // the biggest file within the user's limit (Réglages), else the smallest there is
            var sizes = new[] { ("8k", 7680, 4320), ("4k", 3840, 2160), ("2k", 2560, 1440), ("hd", 1920, 1080) };
            var offered = sizes.Select(s => (File: files.FirstOrDefault(f => f.Label.Contains(s.Item1)), W: s.Item2, H: s.Item3)).Where(x => x.File.Url != null).ToList();
            int limit = QualityLimit();
            var choice = offered.FirstOrDefault(x => x.H <= limit + 8);
            if (choice.File.Url == null && offered.Count > 0) choice = offered[^1];
            var pick = choice.File.Url != null ? choice.File : files[0];
            int w = choice.File.Url != null ? choice.W : 1920, h = choice.File.Url != null ? choice.H : 1080;
            if (Rx.IsMatch(pick.Label, "vertical|phone|mobile|portrait")) (w, h) = (h, w);
            string? thumb = null;
            if (p.TryGetProperty("yoast_head_json", out var y) && y.TryGetProperty("og_image", out var og) && og.ValueKind == JsonValueKind.Array && og.GetArrayLength() > 0)
                thumb = og[0].GetProperty("url").GetString();
            thumb ??= Rx.Match(html, "<img[^>]+src=\"([^\"]+)\"").Groups[1].Value;
            var link = p.GetProperty("link").GetString()!;
            res.Items.Add(new RemoteItem
            {
                Source = "livewallpapers4free", Type = "video", RemoteId = p.GetProperty("id").GetInt32().ToString(),
                Title = Clean(p.GetProperty("title").GetProperty("rendered").GetString()!), Author = "LiveWallpapers4Free",
                Thumb = thumb, Page = link, Url = pick.Url, Width = w, Height = h,
                Preview = Rx.Match(html, "https://livewallpapers4free\\.com/wp-content/uploads/[^\"'\\s<>]+\\.mp4").Value is { Length: > 0 } pv ? pv : null,
            });
        }
        res.HasMore = doc.RootElement.GetArrayLength() == PageSize;
        if (orientation == "portrait") res.Items = res.Items.OrderByDescending(i => i.Height > i.Width).ToList();
        return res;
    }

    // ---------------- Wallpapers.com (images) ----------------
    private async Task<SearchResult> WallpapersCom(string q, int page, string orientation, CancellationToken ct)
    {
        bool portrait = orientation == "portrait";
        var slug = Slug(q);
        // its search sends to a theme page (wallpapers.com/rain); with no words, its 4K page
        var path = slug.Length > 0 ? "/" + slug : portrait ? "/iphone" : "/4k";
        var html = await GetPageOrNull("https://wallpapers.com" + path + (page > 1 ? "?p=" + page : ""), ct);
        if (html == null && slug.Length > 0 && page == 1) html = await GetPageOrNull("https://wallpapers.com/search/" + Uri.EscapeDataString(q.Trim()), ct);
        if (html == null) return new SearchResult();
        var res = new SearchResult { HasMore = html.Contains("?p=" + (page + 1) + "\"") };
        foreach (var chunk in html.Split("<li class=\"content-card").Skip(1))
        {
            var key = Rx.Match(chunk, "data-key=\"([a-z0-9-]+)\"").Groups[1].Value;
            if (key.Length == 0 || !chunk.Contains("data-type=\"wallpaper\"")) continue;
            bool vertical = chunk.StartsWith(" vertical");
            if (vertical != portrait) continue;
            var title = Clean(Rx.Match(chunk, "data-title=\"([^\"]*)\"").Groups[1].Value);
            var (w, h) = vertical ? (1080, 1920) : (1920, 1080);
            res.Items.Add(new RemoteItem
            {
                Source = "wallpaperscom", Type = "image", RemoteId = key, Title = title.Length > 0 ? title : "Fond d'écran",
                Thumb = $"https://wallpapers.com/images/high/{key}.jpg", Url = $"https://wallpapers.com/images/hd/{key}.jpg",
                Page = $"https://wallpapers.com/wallpapers/{key}.html", Author = "Wallpapers.com", Width = w, Height = h,
            });
        }
        return res;
    }

    // ---------------- UHDPaper (images, Blogger feed) ----------------
    private async Task<SearchResult> UhdPaper(string q, int page, string orientation, CancellationToken ct)
    {
        bool portrait = orientation == "portrait";
        var url = $"https://www.uhdpaper.com/feeds/posts/default?alt=json&max-results={PageSize}&start-index={(page - 1) * PageSize + 1}";
        if (!string.IsNullOrWhiteSpace(q)) url += "&q=" + Uri.EscapeDataString(q.Trim());
        var json = await GetPageOrNull(url, ct);
        if (json == null) return new SearchResult();
        using var doc = JsonDocument.Parse(json);
        var feed = doc.RootElement.GetProperty("feed");
        var res = new SearchResult();
        int total = int.TryParse(feed.GetProperty("openSearch$totalResults").GetProperty("$t").GetString(), out var t) ? t : 0;
        res.HasMore = page * PageSize < total;
        if (!feed.TryGetProperty("entry", out var entries)) return res;
        foreach (var e in entries.EnumerateArray())
        {
            var content = e.GetProperty("content").GetProperty("$t").GetString() ?? "";
            var img = Rx.Match(content, "src=\"(https://img\\.uhdpaper\\.com/wallpaper/[^\"]+)\"").Groups[1].Value;
            if (img.Length == 0) continue;
            var cats = e.TryGetProperty("category", out var c) ? c.EnumerateArray().Select(x => x.GetProperty("term").GetString() ?? "").ToList() : new();
            bool hasPhone = cats.Any(x => x.Contains("Phone", StringComparison.OrdinalIgnoreCase));
            if (portrait && !hasPhone) continue;
            var link = e.GetProperty("link").EnumerateArray().FirstOrDefault(l => l.GetProperty("rel").GetString() == "alternate").GetProperty("href").GetString()!;
            var words = Clean(e.GetProperty("title").GetProperty("$t").GetString()!).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
                .Where(x => !x.StartsWith('#') && !x.Equals("Wallpaper", StringComparison.OrdinalIgnoreCase));
            var (w, h) = Nominal(portrait);
            res.Items.Add(new RemoteItem
            {
                Source = "uhdpaper", Type = "image", RemoteId = Rx.Match(link, "-([0-9a-z]+)\\.html$").Groups[1].Value is { Length: > 0 } id ? id : link,
                Title = string.Join(", ", words), Author = "UHDPaper", Page = link,
                // the sized variants need the site as referer, which an <img> in Hikari does not send
                Thumb = img, Url = img + (portrait ? "-phone-4k.jpg" : "-pc-4k.jpg"), Width = w, Height = h,
            });
        }
        return res;
    }

    // ---------------- WallpapersCraft (images, cut to any screen size by the site) ----------------
    private async Task<SearchResult> WallpapersCraft(string q, int page, string orientation, CancellationToken ct)
    {
        bool portrait = orientation == "portrait";
        var url = string.IsNullOrWhiteSpace(q)
            ? "https://wallpaperscraft.com/all/ratings" + (page > 1 ? "/page" + page : "")
            : $"https://wallpaperscraft.com/search/?order=&page={page}&query={Uri.EscapeDataString(q.Trim())}&size=";
        var html = await GetPageOrNull(url, ct);
        if (html == null) return new SearchResult();
        var res = new SearchResult { HasMore = html.Contains("page" + (page + 1)) || html.Contains("page=" + (page + 1) + "&") };
        foreach (System.Text.RegularExpressions.Match m in Rx.Matches(html,
            "<a class=\"wallpapers__link\" href=\"/wallpaper/([^\"]+)\">[\\s\\S]*?<img class=\"wallpapers__image\" src=\"([^\"]+)\" alt=\"([^\"]*)\""))
        {
            var slug = m.Groups[1].Value;
            var title = Rx.Replace(Clean(m.Groups[3].Value), "^Preview wallpaper\\s*", "");
            var (w, h) = Nominal(portrait);
            res.Items.Add(new RemoteItem
            {
                Source = "wallpaperscraft", Type = "image", RemoteId = slug,
                Title = title.Length > 0 && title != "no_tag" ? title : "Fond d'écran", Author = "WallpapersCraft",
                Thumb = portrait ? $"https://images.wallpaperscraft.com/image/single/{slug}_360x640.jpg" : m.Groups[2].Value,
                Page = "https://wallpaperscraft.com/wallpaper/" + slug, Url = "https://wallpaperscraft.com/wallpaper/" + slug,
                Width = w, Height = h,
            });
        }
        return res;
    }

    // ---------------- 4K Wallpapers (images) ----------------
    // Permission given, but its Cloudflare bot check stops Hikari (403 "Just a moment"): not offered until the site
    // lets Hikari through. Not to be worked around.
    private async Task<SearchResult> FourKWallpapers(string q, int page, string orientation, CancellationToken ct)
    {
        var url = string.IsNullOrWhiteSpace(q)
            ? (orientation == "portrait" ? "https://4kwallpapers.com/wallpapers-for-iphone/" : "https://4kwallpapers.com/most-popular-4k-wallpapers/") + (page > 1 ? "?page=" + page : "")
            : $"https://4kwallpapers.com/search/?text={Uri.EscapeDataString(q.Trim())}" + (page > 1 ? "&page=" + page : "");
        var html = await GetPageOrNull(url, ct);
        if (html == null) return new SearchResult();
        var res = new SearchResult { HasMore = html.Contains("page=" + (page + 1)) };
        var (w, h) = Nominal(orientation == "portrait");
        foreach (System.Text.RegularExpressions.Match m in Rx.Matches(html,
            "<a title=\"([^\"]*)\"[^>]*href=\"(/[^\"]+-(\\d+)\\.html)\""))
        {
            var id = m.Groups[3].Value;
            res.Items.Add(new RemoteItem
            {
                Source = "4kwallpapers", Type = "image", RemoteId = id,
                Title = Rx.Replace(Clean(m.Groups[1].Value), "\\s*Wallpaper$", ""), Author = "4K Wallpapers",
                Thumb = $"https://4kwallpapers.com/images/walls/thumbs_2t/{id}.jpg",
                Page = "https://4kwallpapers.com" + m.Groups[2].Value, Url = "https://4kwallpapers.com" + m.Groups[2].Value,
                Width = w, Height = h,
            });
        }
        return res;
    }

    // ---------------- WallpaperCave (images, grouped in albums) ----------------
    private static readonly ConcurrentDictionary<string, (DateTime At, List<RemoteItem> Items)> CaveCache = new();

    private async Task<SearchResult> WallpaperCave(string q, int page, string orientation, CancellationToken ct)
    {
        q = string.IsNullOrWhiteSpace(q) ? (orientation == "portrait" ? "phone" : "4k") : q.Trim();
        var key = q.ToLowerInvariant();
        if (!CaveCache.TryGetValue(key, out var cached) || DateTime.UtcNow - cached.At > TimeSpan.FromMinutes(30))
        {
            // the search lists albums; the three best albums are read once and then shown page by page
            var search = await GetPageOrNull("https://wallpapercave.com/search?q=" + Uri.EscapeDataString(q), ct) ?? "";
            var at = search.IndexOf("searchpage", StringComparison.Ordinal);
            var albums = Rx.Matches(at >= 0 ? search[at..] : search, "href=\"(/[a-z0-9-]+-wallpapers)\"")
                .Select(m => m.Groups[1].Value).Distinct().Take(3).ToList();
            var items = new List<RemoteItem>();
            foreach (var album in albums)
            {
                var html = await GetPageOrNull("https://wallpapercave.com" + album, ct);
                if (html == null) continue;
                var name = Clean(Rx.Match(html, "<h1[^>]*>([^<]+)</h1>").Groups[1].Value);
                foreach (var id in Rx.Matches(html, "href=\"/w/(wp\\d+)\"").Select(m => m.Groups[1].Value).Distinct())
                    items.Add(new RemoteItem
                    {
                        Source = "wallpapercave", Type = "image", RemoteId = id, Title = name.Length > 0 ? name : "Fond d'écran",
                        Author = "WallpaperCave", Page = "https://wallpapercave.com" + album,
                        Thumb = $"https://wallpapercave.com/wp/{id}.webp", Url = $"https://wallpapercave.com/wp/{id}.webp",
                        Width = 1920, Height = 1080,
                    });
            }
            cached = (DateTime.UtcNow, items);
            CaveCache[key] = cached;
        }
        return new SearchResult
        {
            Items = cached.Items.Skip((page - 1) * PageSize).Take(PageSize).ToList(),
            HasMore = page * PageSize < cached.Items.Count,
        };
    }

    // ---------------- Desktop Nexus (images) ----------------
    private static readonly ConcurrentDictionary<string, string> NexusNext = new();

    private async Task<SearchResult> DesktopNexus(string q, int page, string orientation, CancellationToken ct)
    {
        var slug = Slug(q);
        var url = slug.Length > 0 ? $"https://www.desktopnexus.com/tag/{slug}/" : "https://www.desktopnexus.com/all/freshness/";
        // its pages are chained: each one gives the link to the next
        if (page > 1)
        {
            if (!NexusNext.TryGetValue($"{slug}|{page}", out var next)) return new SearchResult();
            url = next;
        }
        var html = await GetPageOrNull(url, ct);
        if (html == null) return new SearchResult();
        var more = Rx.Match(html, "href=\"(https://www\\.desktopnexus\\.com/[^\"]*[?&]cursor=[^\"]+)\"");
        if (more.Success) NexusNext[$"{slug}|{page + 1}"] = WebUtility.HtmlDecode(more.Groups[1].Value);
        var res = new SearchResult { HasMore = more.Success };
        foreach (System.Text.RegularExpressions.Match m in Rx.Matches(html,
            "<a class=\"wallpaper-card__image\" href=\"(https://[a-z0-9-]+\\.desktopnexus\\.com/wallpaper/([A-Za-z0-9]+)/)\" aria-label=\"View ([^\"]*)\"><img src=\"https://assets\\.desktopnexus\\.com/([0-9a-f-]{36})/"))
        {
            var uuid = m.Groups[4].Value;
            res.Items.Add(new RemoteItem
            {
                Source = "desktopnexus", Type = "image", RemoteId = m.Groups[2].Value,
                Title = Clean(m.Groups[3].Value), Author = "Desktop Nexus", Page = m.Groups[1].Value,
                Thumb = $"https://assets.desktopnexus.com/{uuid}/w=640,h=360,fit=cover,quality=85,format=auto",
                Url = $"https://assets.desktopnexus.com/{uuid}/w=3840", Width = 1920, Height = 1080,
            });
        }
        return res;
    }

    // ---------------- download links that need the wallpaper's page ----------------
    private static async Task<(string Url, string? Referer)?> ResolvePartnerAsync(RemoteItem r, string url, CancellationToken ct)
    {
        switch (r.Source)
        {
            case "livewallpapers4free":
            case "uhdpaper":
            case "wallpapercave":
            case "wallpaperscom":
                return (url, r.Page); // direct files, served with the wallpaper's page as referer
            case "wallpaperscraft":
            {
                if (!url.Contains("/wallpaper/")) return (url, null);
                var slug = url[(url.LastIndexOf('/') + 1)..];
                // the site cuts each picture to the size asked for: take the biggest it has in this shape
                var sizes = r.Height > r.Width ? new[] { "2160x3840", "1440x2560", "1080x1920" } : new[] { "3840x2160", "2560x1440", "1920x1080" };
                foreach (var s in sizes)
                {
                    var u = $"https://images.wallpaperscraft.com/image/single/{slug}_{s}.jpg";
                    using var head = new HttpRequestMessage(HttpMethod.Head, u);
                    using var resp = await Http.SendAsync(head, ct);
                    if (resp.IsSuccessStatusCode) return (u, url);
                }
                throw new InvalidOperationException("Image introuvable sur WallpapersCraft");
            }
            case "4kwallpapers":
            {
                if (!url.EndsWith(".html")) return (url, null);
                var html = await GetPageOrNull(url, ct) ?? throw new InvalidOperationException("Ce fond n'existe plus sur 4K Wallpapers");
                var sizes = Rx.Matches(html, "href=\"(/images/wallpapers/[^\"]+-(\\d+)x(\\d+)-\\d+\\.(?:jpg|jpeg|png))\"")
                    .Select(m => (Path: m.Groups[1].Value, W: int.Parse(m.Groups[2].Value), H: int.Parse(m.Groups[3].Value))).Distinct().ToList();
                bool portrait = r.Height > r.Width;
                var best = sizes.Where(s => (s.H > s.W) == portrait && Math.Max(s.W, s.H) <= 3840).OrderByDescending(s => s.W * s.H).FirstOrDefault();
                if (best.Path == null) best = sizes.OrderByDescending(s => s.W * s.H).FirstOrDefault();
                if (best.Path == null) throw new InvalidOperationException("Lien de téléchargement introuvable sur 4K Wallpapers");
                return ("https://4kwallpapers.com" + best.Path, url);
            }
            default:
                return null;
        }
    }
}
