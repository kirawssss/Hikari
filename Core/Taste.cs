using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Hikari.Core;

/// <summary>
/// "Pour toi": learns what the user likes from what they do in Discover and the library, and builds a page of
/// wallpapers for them. Everything is computed and stored on this PC (taste.json); nothing is ever sent anywhere.
///
/// How it works
/// 1. Every wallpaper is described by features: the words of its title (cleaned, merged synonyms), the words of the
///    search that found it, its site, its kind (video/image), its shape and its sharpness. Words are weighted by how
///    rare they are among what the user has been shown (IDF), so "wallpaper" or "4k" count for nothing.
/// 2. For each feature the engine keeps two decayed sums: how much of it the user was SHOWN (exposure) and how much of
///    it they ENGAGED with (a watched hover, an opened preview, a download, a favourite…, each with its own weight).
///    The preference for a feature is its engagement rate compared with the user's average rate, shrunk towards zero
///    while there is little evidence. A theme shown often and never picked goes negative; one picked more often than
///    the rest goes positive. Old habits fade (half-life 30 days).
/// 3. Candidates come from searches chosen by a multi-armed bandit: every theme is an arm whose success is the
///    engagement of the wallpapers it brought. Arms are drawn by Thompson sampling, so the best themes are used most
///    while a part of every page explores themes the user has not tried yet.
/// 4. Candidates are scored (taste + site preference + sharpness − already seen and ignored) and re-ranked for variety
///    (maximal marginal relevance, and no site takes more than a third of a page).
/// </summary>
public sealed class Taste
{
    public static Taste Shared { get; } = Load();

    // Shrink: a feature's preference starts as if it had been shown on 4 wallpapers at the user's average rate, so a
    // word seen on a single liked wallpaper (often chance: "way" in "Milky Way") does not become a taste.
    private const double HalfLifeDays = 30, ArmHalfLifeDays = 14, Shrink = 4;
    private static string FilePath => Path.Combine(Paths.Local, "taste.json");
    private readonly object _lock = new();
    private readonly Random _rng = new();
    private Timer? _saveTimer;

    // ---------------- persisted state ----------------
    public sealed class State
    {
        public int Version { get; set; } = 2;
        public DateTime Stamp { get; set; } = DateTime.UtcNow;
        /// <summary>feature → decayed number of wallpapers shown that have it.</summary>
        public Dictionary<string, double> Shown { get; set; } = new();
        /// <summary>feature → decayed sum, over those wallpapers, of how much each one was liked (0..1; below 0 after a quick delete).</summary>
        public Dictionary<string, double> Liked { get; set; } = new();
        /// <summary>feature → decayed number of shown wallpapers having it (for IDF), and their decayed total.</summary>
        public Dictionary<string, double> Df { get; set; } = new();
        public double Docs { get; set; }
        /// <summary>search theme → bandit counts.</summary>
        public Dictionary<string, Arm> Arms { get; set; } = new();
        /// <summary>source:id → what happened to that wallpaper.</summary>
        public Dictionary<string, Seen> Items { get; set; } = new();
        /// <summary>Number of clear signals so far (downloads, favourites, opened previews…).</summary>
        public double Signals { get; set; }
        public bool Seeded { get; set; }
    }
    public sealed class Arm { public double Tries { get; set; } public double Wins { get; set; } }
    public sealed class Seen
    {
        public int Shown { get; set; }
        public double Engaged { get; set; }
        public DateTime Last { get; set; }
        public DateTime? Downloaded { get; set; }
    }

    private State _s = new();
    public bool Enabled { get; set; } = true;

    // ---------------- what the user did ----------------
    /// <summary>A wallpaper as the engine sees it.</summary>
    public sealed record Thing(string Source, string Id, string Title, string Type, int Width, int Height, string? Query = null, string? Via = null)
    {
        public string Key => Source + ":" + Id;
    }

    /// <summary>Weight of each action, in "downloads" (a download is 4).</summary>
    public static double Weight(string kind, double ms = 0) => kind switch
    {
        "dwell" => ms < 1200 ? 0 : 0.5 + Math.Min(1, (ms - 1200) / 4000.0),   // a hover the user stayed on
        "open" => 1.5,                                                          // opened in large
        "look" => ms < 3000 ? 0 : 0.5 + Math.Min(1, (ms - 3000) / 8000.0),   // stayed on the large preview
        "download" => 4,
        "apply" => 5,
        "favorite" => 7,
        "more" => 6,        // "Plus comme ça"
        "unfavorite" => -4,
        "remove" => 0,      // decided in Record: removing soon after downloading is a clear "no"
        _ => 0,
    };

    public void Record(string kind, Thing t, double ms = 0)
    {
        // built-in shaders and the user's own files say nothing about what to find online
        if (!Enabled || string.IsNullOrEmpty(t.Source) || string.IsNullOrEmpty(t.Id) || t.Source is "builtin" or "local") return;
        lock (_lock)
        {
            Decay();
            var x = Presence(t);
            _s.Items.TryGetValue(t.Key, out var seen);
            seen ??= new Seen();
            _s.Items[t.Key] = seen;
            seen.Last = DateTime.UtcNow;

            if (kind == "impression")
            {
                seen.Shown++;
                foreach (var (f, v) in x) { Add(_s.Shown, f, v); Add(_s.Df, f, 1); }
                _s.Docs += 1;
                if (t.Via != null) ArmOf(t.Via).Tries += 1;
            }
            else
            {
                double before = seen.Engaged, after = before + Weight(kind, ms);
                // removed within 3 days of downloading it: a clear "not for me"
                if (kind == "remove") after = seen.Downloaded is { } d && DateTime.UtcNow - d < TimeSpan.FromDays(3) ? -2 : before;
                // "Pas pour moi": the clearest no there is
                if (kind == "dislike") after = -2.5;
                if (kind == "download") seen.Downloaded = DateTime.UtcNow;
                // how much a wallpaper is liked saturates: a hover says a little, a download a lot, more adds little,
                // so one wallpaper never weighs more than one wallpaper in the profile
                double delta = Liking(after) - Liking(before);
                seen.Engaged = after;
                if (Math.Abs(delta) < 1e-6) { ScheduleSave(); return; }
                // something liked that was never shown in Discover (an import, a library item): count it as shown too
                if (seen.Shown == 0) { seen.Shown = 1; foreach (var (f, v) in x) { Add(_s.Shown, f, v); Add(_s.Df, f, 1); } _s.Docs += 1; }
                foreach (var (f, v) in x) Add(_s.Liked, f, delta * v);
                if (kind is "open" or "download" or "apply" or "favorite" or "more" or "dislike") _s.Signals += 1;
                if (t.Via != null) { var a = ArmOf(t.Via); a.Wins = Math.Clamp(a.Wins + delta, 0, Math.Max(a.Tries, 1)); }
            }
            Prune();
            ScheduleSave();
        }
    }

    /// <summary>A search typed by the user says what they want, more than any click.</summary>
    public void RecordSearch(string query)
    {
        if (!Enabled) return;
        var words = Words(query).Distinct().ToList();
        if (words.Count == 0) return;
        lock (_lock)
        {
            Decay();
            foreach (var w in words) { Add(_s.Liked, w, 0.8); Add(_s.Shown, w, 1); }   // worth about one liked wallpaper
            var a = ArmOf(string.Join(' ', words));
            a.Tries += 1; a.Wins += 0.5;
            ScheduleSave();
        }
    }

    /// <summary>How much the user told Hikari so far (0 = nothing yet: the first-launch picker is shown).</summary>
    public double Signals { get { lock (_lock) return _s.Signals; } }

    /// <summary>First launch: the themes the user picked. Each counts like a few liked wallpapers, so "Pour toi" is right from the first page.</summary>
    public void SeedThemes(IEnumerable<string> themes)
    {
        if (!Enabled) return;
        lock (_lock)
        {
            Decay();
            foreach (var theme in themes.Select(t => t.Trim().ToLowerInvariant()).Where(t => t.Length > 0).Distinct())
            {
                foreach (var w in Words(theme).Concat(theme == "anime" ? new[] { "#anime" } : Array.Empty<string>()).Distinct())
                { Add(_s.Liked, w, 1.6); Add(_s.Shown, w, 2); }
                var a = ArmOf(theme);
                a.Tries += 2; a.Wins += 1.5;
                _s.Signals += 1;
            }
            ScheduleSave();
        }
    }

    /// <summary>"Plus comme ça": the words of this wallpaper that best describe it, to search for its like.</summary>
    public string MoreLike(Thing t)
    {
        lock (_lock)
        {
            var words = Words(t.Title).Distinct().ToList();
            if (words.Count == 0) return "";
            // rarer words describe a wallpaper better than common ones; liked ones first
            var mean = MeanRate();
            return string.Join(" ", words
                .OrderByDescending(w => Math.Log((_s.Docs + 2) / (_s.Df.GetValueOrDefault(w) + 1)) + 2 * Math.Max(0, Pref(w, mean)))
                .Take(2));
        }
    }

    /// <summary>First use: what is already in the library says a lot.</summary>
    public void SeedFrom(IEnumerable<WallpaperItem> library)
    {
        lock (_lock) { if (_s.Seeded || !Enabled) return; _s.Seeded = true; }
        foreach (var it in library.Where(i => i.Source is not ("builtin" or "local") && !string.IsNullOrEmpty(i.RemoteId)))
            Record(it.Favorite ? "favorite" : "download", new Thing(it.Source, it.RemoteId!, it.Title, it.Type, it.Width, it.Height));
    }

    public void Forget()
    {
        lock (_lock) { _s = new State { Seeded = true }; }
        try { File.Delete(FilePath); } catch { }
    }

    // ---------------- features ----------------
    private static readonly HashSet<string> Stop = new(StringComparer.Ordinal)
    {
        "wallpaper", "wallpapers", "live", "animated", "background", "backgrounds", "desktop", "free", "download", "hd", "uhd", "fhd",
        "4k", "5k", "8k", "2k", "1080p", "1440p", "2160p", "pc", "mac", "iphone", "android", "phone", "mobile", "the", "and", "with", "for",
        "from", "into", "under", "over", "you", "your", "this", "that", "are", "his", "her", "its", "not", "new", "version", "edition",
        "image", "images", "photo", "picture", "pictures", "art", "illustration", "design", "theme", "cool", "best", "amazing", "beautiful",
        "fond", "fonds", "ecran", "anime", "des", "les", "une", "sur", "avec", "dans", "pour", "par", "aux",
    };
    // "anime" is kept as a feature of its own below (it is a taste, but too common to be a word among others)
    private static readonly Dictionary<string, string> Same = new(StringComparer.Ordinal)
    {
        ["cars"] = "car", ["automobile"] = "car", ["supercar"] = "car", ["kitten"] = "cat", ["kitty"] = "cat", ["cats"] = "cat",
        ["cities"] = "city", ["cityscape"] = "city", ["town"] = "city", ["urban"] = "city", ["tokyo"] = "japan", ["kyoto"] = "japan", ["japanese"] = "japan",
        ["galaxy"] = "space", ["nebula"] = "space", ["cosmos"] = "space", ["cosmic"] = "space", ["planet"] = "space", ["planets"] = "space", ["universe"] = "space",
        ["sea"] = "ocean", ["waves"] = "ocean", ["wave"] = "ocean", ["beach"] = "ocean", ["rainy"] = "rain", ["raining"] = "rain", ["storm"] = "rain",
        ["cherry"] = "sakura", ["blossom"] = "sakura", ["blossoms"] = "sakura", ["futuristic"] = "cyberpunk", ["neon"] = "neon", ["mountains"] = "mountain",
        ["forests"] = "forest", ["woods"] = "forest", ["trees"] = "forest", ["tree"] = "forest", ["snowy"] = "snow", ["winter"] = "snow",
        ["sunrise"] = "sunset", ["dusk"] = "sunset", ["twilight"] = "sunset", ["stars"] = "night", ["starry"] = "night", ["moon"] = "night",
        ["dragons"] = "dragon", ["girls"] = "girl", ["waifu"] = "girl", ["lofi"] = "lofi", ["chill"] = "lofi", ["minimal"] = "minimalist", ["minimalism"] = "minimalist",
        ["videogame"] = "games", ["game"] = "games", ["gaming"] = "games", ["fantastic"] = "fantasy", ["knight"] = "fantasy", ["aesthetics"] = "aesthetic",
    };

    public static IEnumerable<string> Words(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) yield break;
        var norm = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(norm.Length);
        foreach (var ch in norm)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark) continue;
            sb.Append(char.IsLetterOrDigit(ch) ? char.ToLowerInvariant(ch) : ' ');
        }
        foreach (var raw in sb.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var w = raw;
            if (w.Length < 3 || w.All(char.IsDigit) || Stop.Contains(w)) continue;
            if (Same.TryGetValue(w, out var s)) { yield return s; continue; }
            if (w.Length > 4 && w.EndsWith("ies")) w = w[..^3] + "y";
            else if (w.Length > 4 && w.EndsWith('s') && !w.EndsWith("ss")) w = w[..^1];
            yield return Same.TryGetValue(w, out var s2) ? s2 : w;
        }
    }

    /// <summary>0..1, how much a wallpaper is liked given its weighted actions (−1..0 when rejected).</summary>
    private static double Liking(double e) => e >= 0 ? 1 - Math.Exp(-e / 2.5) : Math.Max(-1, e / 2);

    /// <summary>Which features a wallpaper has (1 = fully, less for words only in the search that found it).</summary>
    private static Dictionary<string, double> Presence(Thing t)
    {
        var raw = new Dictionary<string, double>();
        foreach (var w in Words(t.Title)) raw[w] = 1;
        if ((t.Title ?? "").Contains("anime", StringComparison.OrdinalIgnoreCase) || t.Source is "wallhaven" or "moewalls" or "wallpaperwaifu") raw["#anime"] = 1;
        foreach (var w in Words(t.Query)) raw[w] = Math.Max(raw.GetValueOrDefault(w), 0.5);
        raw["@" + t.Source] = 1;
        raw["~" + t.Type] = 1;
        if (t.Width > 0 && t.Height > 0) raw[t.Height > t.Width ? "~portrait" : "~landscape"] = 1;
        if (Math.Max(t.Width, t.Height) >= 3840) raw["~sharp"] = 1;
        return raw;
    }

    /// <summary>L2-normalised, IDF-weighted features of a wallpaper, to compare it with the taste and with others.</summary>
    private Dictionary<string, double> Features(Thing t)
    {
        var raw = new Dictionary<string, double>();
        foreach (var w in Words(t.Title)) raw[w] = 1;
        if ((t.Title ?? "").Contains("anime", StringComparison.OrdinalIgnoreCase) || t.Source is "wallhaven" or "moewalls" or "wallpaperwaifu") raw["#anime"] = 0.8;
        foreach (var w in Words(t.Query)) raw[w] = Math.Max(raw.GetValueOrDefault(w), 0.6);
        raw["@" + t.Source] = 0.5;
        raw["~" + t.Type] = 0.6;
        if (t.Width > 0 && t.Height > 0) raw[t.Height > t.Width ? "~portrait" : "~landscape"] = 0.3;
        if (Math.Max(t.Width, t.Height) >= 3840) raw["~sharp"] = 0.25;
        var x = new Dictionary<string, double>();
        double n2 = 0;
        foreach (var (f, v) in raw)
        {
            double idf = f[0] is '@' or '~' or '#' ? 1 : Math.Log((_s.Docs + 2) / (_s.Df.GetValueOrDefault(f) + 1)) + 1;
            var val = v * idf;
            x[f] = val; n2 += val * val;
        }
        var n = Math.Sqrt(n2);
        if (n > 0) foreach (var k in x.Keys.ToList()) x[k] /= n;
        return x;
    }

    /// <summary>How much the user likes a feature: engagement rate over exposure, compared with their average, shrunk.</summary>
    private double Pref(string f, double mean)
    {
        double shown = _s.Shown.GetValueOrDefault(f), liked = _s.Liked.GetValueOrDefault(f);
        return (liked + Shrink * mean) / (shown + Shrink) - mean;
    }

    /// <summary>The user's average liking per wallpaper shown (every wallpaper is a video or an image).</summary>
    private double MeanRate()
    {
        double shown = _s.Shown.GetValueOrDefault("~video") + _s.Shown.GetValueOrDefault("~image");
        double liked = _s.Liked.GetValueOrDefault("~video") + _s.Liked.GetValueOrDefault("~image");
        return shown >= 5 ? Math.Clamp(liked / shown, 0.03, 0.9) : 0.2;
    }

    private double ScoreTaste(Dictionary<string, double> x, double mean)
    {
        double s = 0;
        foreach (var (f, v) in x) s += v * Pref(f, mean);
        return Math.Tanh(1.5 * s / Math.Max(0.1, mean));   // in −1..1 whatever the user's activity level
    }

    // ---------------- recommendation ----------------
    private static readonly string[] ExploreVideo =
    {
        "rain", "cyberpunk", "space", "city night", "ocean", "forest", "sunset", "lofi", "japan", "car", "fantasy", "snow", "neon",
        "abstract", "games", "cat", "dragon", "samurai", "aurora", "waterfall", "retro", "pixel", "underwater", "fire", "clouds", "mountain", "anime", "nature",
    };
    private static readonly string[] ExploreImage =
    {
        "landscape", "mountain", "city", "space", "minimalist", "abstract", "nature", "ocean", "forest", "night", "neon", "architecture",
        "flowers", "car", "aesthetic", "dark", "cyberpunk", "fantasy", "sunset", "snow", "desert", "animals", "japan", "autumn", "technology", "retro", "anime", "sakura",
    };

    public sealed record Pick(RemoteItem Item, string Via, double Score);

    /// <summary>
    /// A page of wallpapers for this user. <paramref name="search"/> runs one search (theme, page) on every site of the
    /// right kind. With a <paramref name="query"/>, that search is ranked for the user instead.
    /// </summary>
    public async Task<(List<Pick> Items, bool HasMore)> RecommendAsync(string kind, string orientation, int page, string? query,
        Func<string, int, Task<List<RemoteItem>>> search, Func<RemoteItem, bool> owned, int count = 30)
    {
        List<string> arms;
        double mean;
        lock (_lock)
        {
            Decay();
            mean = MeanRate();
            // a query of several words is also searched word by word: sites often have nothing for the exact phrase
            arms = string.IsNullOrWhiteSpace(query) ? ChooseArms(kind, mean)
                : new[] { query.Trim() }.Concat(query.Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(w => w.Length > 2)).Distinct().Take(3).ToList();
        }

        // the user's own search goes deeper; a personal page spreads over several themes
        var results = await Task.WhenAll(arms.Select(async a =>
        {
            try { return (Arm: a, Items: await search(a, page)); }
            catch { return (Arm: a, Items: new List<RemoteItem>()); }
        }));

        var picks = new List<(RemoteItem It, string Via, Dictionary<string, double> X, double Score)>();
        var keys = new HashSet<string>();
        lock (_lock)
        {
            var siteRate = SiteRates(mean);
            foreach (var (arm, items) in results)
                foreach (var it in items)
                {
                    var key = it.Source + ":" + it.RemoteId;
                    if (!keys.Add(key) || owned(it)) continue;
                    var t = new Thing(it.Source, it.RemoteId, it.Title, it.Type, it.Width, it.Height, arm);
                    var x = Features(t);
                    double s = ScoreTaste(x, mean);
                    s += 0.15 * siteRate.GetValueOrDefault(it.Source);
                    s += Math.Max(it.Width, it.Height) >= 3840 ? 0.08 : Math.Max(it.Width, it.Height) >= 2560 ? 0.04 : 0;
                    if (_s.Items.TryGetValue(key, out var seen))
                    {
                        // shown before and left alone: less and less likely to please now
                        if (seen.Engaged <= 0) s -= Math.Min(0.6, 0.18 * seen.Shown);
                        if (seen.Engaged < 0) s -= 1;
                    }
                    s += (_rng.NextDouble() - 0.5) * 0.04;   // breaks ties differently each time
                    picks.Add((it, arm, x, s));
                }
        }

        // variety: each next wallpaper balances its own score against its likeness to those already chosen
        var chosen = new List<(RemoteItem It, string Via, Dictionary<string, double> X, double Score)>();
        var perSite = new Dictionary<string, int>();
        int siteCap = Math.Max(4, count / 3);
        const double lambda = 0.72;
        var pool = picks.OrderByDescending(p => p.Score).Take(count * 6).ToList();
        while (chosen.Count < count && pool.Count > 0)
        {
            int best = -1; double bestVal = double.NegativeInfinity;
            for (int i = 0; i < pool.Count; i++)
            {
                var p = pool[i];
                if (perSite.GetValueOrDefault(p.It.Source) >= siteCap) continue;
                double sim = 0;
                foreach (var c in chosen) sim = Math.Max(sim, Cos(p.X, c.X));
                double val = lambda * p.Score - (1 - lambda) * sim;
                if (val > bestVal) { bestVal = val; best = i; }
            }
            if (best < 0) break;
            var pick = pool[best];
            pool.RemoveAt(best);
            chosen.Add(pick);
            perSite[pick.It.Source] = perSite.GetValueOrDefault(pick.It.Source) + 1;
        }
        bool more = results.Any(r => r.Items.Count > 0);
        return (chosen.Select(c => new Pick(c.It, c.Via, c.Score)).ToList(), more);
    }

    /// <summary>Thompson sampling over themes: four the user likes (or seems to), one to explore.</summary>
    private List<string> ChooseArms(string kind, double mean)
    {
        var explore = kind == "image" ? ExploreImage : ExploreVideo;
        // themes the user's taste points to: liked words, by preference weighted by evidence
        var liked = _s.Liked.Keys.Where(f => f[0] is not ('@' or '~'))
            .Select(f => (F: f, P: Pref(f, mean), N: _s.Liked[f]))
            .Where(v => v.P > 0 && v.N > 1.2)   // liked on at least two wallpapers
            .OrderByDescending(v => v.P * Math.Log(1 + v.N)).Take(10).ToList();

        // Thompson draw for each theme: its preference, blurred by how little we know about it (a word seen with
        // few wallpapers may just have been next to the right ones by chance), plus what searching it really brought
        var draws = new Dictionary<string, double>();
        foreach (var (feature, p, n) in liked)
        {
            var f = feature.TrimStart('#');   // "#anime" is searched as "anime"
            double sigma = 0.6 / Math.Sqrt(1 + _s.Shown.GetValueOrDefault(feature));
            draws[f] = p / Math.Max(0.1, mean) + sigma * Normal() + 0.5 * (ArmDraw(f) - 0.5);
        }
        // searches that worked: typed by the user, or explored themes the user turned out to like
        foreach (var (name, arm) in _s.Arms.Where(a => a.Value.Wins > 0.6).OrderByDescending(a => a.Value.Wins / (a.Value.Tries + 2)).Take(6))
            draws[name] = Math.Max(draws.GetValueOrDefault(name), (ArmDraw(name) - 0.15) * 3);

        var exploit = draws.Where(d => d.Value > 0).OrderByDescending(d => d.Value).Select(d => d.Key).Take(_s.Signals < 3 ? 1 : 4).ToList();

        // exploring: themes not yet in the profile, drawn by their own (weak) record; more of them for a new user,
        // and always enough themes for a varied page
        int nExplore = _s.Signals < 3 ? 4 : Math.Max(1, 4 - exploit.Count);
        var fresh = explore.Where(e => !exploit.Contains(e))
            .Select(e => (E: e, Draw: ArmDraw(e)))
            .OrderByDescending(e => e.Draw).Select(e => e.E).Take(nExplore);
        var arms = exploit.Concat(fresh).ToList();
        if (_s.Signals < 3) arms.Add("");   // and what is popular right now
        return arms;
    }

    /// <summary>Beta draw of how well searching a theme went (wins = engaged wallpapers it brought, tries = shown).</summary>
    private double ArmDraw(string name)
    {
        var a = ArmOf(name, create: false);
        double wins = a?.Wins ?? 0, losses = Math.Max(0, (a?.Tries ?? 0) - wins);
        return SampleBeta(1 + wins, 1 + losses * 0.25);
    }

    /// <summary>Per site: engagement rate compared with the user's average, in −1..1.</summary>
    private Dictionary<string, double> SiteRates(double mean)
    {
        var r = new Dictionary<string, double>();
        foreach (var f in _s.Shown.Keys.Where(k => k[0] == '@'))
            r[f[1..]] = Math.Tanh(Pref(f, mean) / Math.Max(0.1, mean));
        return r;
    }

    private static double Cos(Dictionary<string, double> a, Dictionary<string, double> b)
    {
        if (a.Count > b.Count) (a, b) = (b, a);
        double s = 0;
        foreach (var (k, v) in a) if (b.TryGetValue(k, out var w)) s += v * w;
        return s;   // both are unit vectors
    }

    // ---------------- maths helpers ----------------
    private double SampleBeta(double a, double b)
    {
        double x = SampleGamma(a), y = SampleGamma(b);
        return x / (x + y);
    }
    private double SampleGamma(double k)
    {
        if (k < 1) return SampleGamma(k + 1) * Math.Pow(_rng.NextDouble(), 1 / k);
        // Marsaglia and Tsang
        double d = k - 1.0 / 3, c = 1 / Math.Sqrt(9 * d);
        while (true)
        {
            double x, v;
            do { x = Normal(); v = 1 + c * x; } while (v <= 0);
            v = v * v * v;
            double u = _rng.NextDouble();
            if (u < 1 - 0.0331 * x * x * x * x || Math.Log(u) < 0.5 * x * x + d * (1 - v + Math.Log(v))) return d * v;
        }
    }
    private double Normal() => Math.Sqrt(-2 * Math.Log(1 - _rng.NextDouble())) * Math.Cos(2 * Math.PI * _rng.NextDouble());

    private static void Add(Dictionary<string, double> d, string k, double v) => d[k] = d.GetValueOrDefault(k) + v;

    private Arm ArmOf(string name) => ArmOf(name, true)!;
    private Arm? ArmOf(string name, bool create)
    {
        name = name.Trim().ToLowerInvariant();
        if (_s.Arms.TryGetValue(name, out var a)) return a;
        if (!create) return null;
        return _s.Arms[name] = new Arm();
    }

    /// <summary>Exponential forgetting, applied lazily to every sum (it does not depend on when events happened).</summary>
    private void Decay()
    {
        var now = DateTime.UtcNow;
        var days = (now - _s.Stamp).TotalDays;
        if (days < 1.0 / 24) return;
        double f = Math.Pow(0.5, days / HalfLifeDays), fa = Math.Pow(0.5, days / ArmHalfLifeDays);
        foreach (var d in new[] { _s.Shown, _s.Liked, _s.Df }) foreach (var k in d.Keys.ToList()) d[k] *= f;
        _s.Docs *= f; _s.Signals *= f;
        foreach (var a in _s.Arms.Values) { a.Tries *= fa; a.Wins *= fa; }
        _s.Stamp = now;
    }

    private void Prune()
    {
        if (_s.Shown.Count > 4000)
            foreach (var k in _s.Shown.OrderBy(kv => kv.Value).Take(_s.Shown.Count - 3000).Select(kv => kv.Key).ToList())
            { _s.Shown.Remove(k); _s.Df.Remove(k); if (Math.Abs(_s.Liked.GetValueOrDefault(k)) < 0.05) _s.Liked.Remove(k); }
        if (_s.Items.Count > 8000)
            foreach (var k in _s.Items.OrderBy(kv => kv.Value.Last).Take(_s.Items.Count - 6000).Select(kv => kv.Key).ToList()) _s.Items.Remove(k);
        if (_s.Arms.Count > 400)
            foreach (var k in _s.Arms.OrderBy(kv => kv.Value.Tries).Take(_s.Arms.Count - 300).Select(kv => kv.Key).ToList()) _s.Arms.Remove(k);
    }

    // ---------------- storage ----------------
    private static Taste Load()
    {
        var t = new Taste();
        try
        {
            if (File.Exists(FilePath) && JsonSerializer.Deserialize<State>(File.ReadAllText(FilePath), Json.Options) is { Version: >= 2 } s) t._s = s;
        }
        catch (Exception e) { Paths.Log("Taste load: " + e.Message); }
        return t;
    }

    private bool _memoryOnly;
    /// <summary>An engine that starts empty and never touches the disk (simulations).</summary>
    public static Taste InMemory() => new() { _memoryOnly = true };

    private void ScheduleSave()
    {
        if (_memoryOnly) return;
        _saveTimer ??= new Timer(_ => SaveNow());
        _saveTimer.Change(2000, Timeout.Infinite);
    }

    public void SaveNow()
    {
        try
        {
            string json;
            lock (_lock) json = JsonSerializer.Serialize(_s, Json.Options);
            var tmp = FilePath + ".tmp";
            File.WriteAllText(tmp, json);
            File.Move(tmp, FilePath, true);
        }
        catch (Exception e) { Paths.Log("Taste save: " + e.Message); }
    }

    /// <summary>For the test harness and the "what Hikari thinks you like" view.</summary>
    public List<(string Feature, double Pref)> TopTastes(int n = 12)
    {
        lock (_lock)
        {
            var mean = MeanRate();
            return _s.Liked.Where(kv => kv.Key[0] is not ('~' or '@') && kv.Value > 1.2).Select(kv => (kv.Key, Pref(kv.Key, mean)))
                .Where(v => v.Item2 > 0).OrderByDescending(v => v.Item2).Take(n).ToList();
        }
    }
}
