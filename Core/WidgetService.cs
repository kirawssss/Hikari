using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Hikari.Core;

/// <summary>Widget layouts, presets and the commands shared by the library page and the desktop editor.</summary>
public sealed class WidgetService
{
    private readonly WallpaperManager _mgr;
    public List<WidgetPreset> Presets { get; }
    public DataHub Data { get; } = new();

    /// <summary>itemId, widgets, origin (null = library page).</summary>
    public event Action<string, JsonArray, object?>? LayoutChanged;
    public event Action? PresetsChanged;

    public WidgetService(WallpaperManager mgr)
    {
        _mgr = mgr;
        Presets = Json.Load(Paths.PresetsFile, () => new List<WidgetPreset>());
    }

    private void SavePresets() { Json.Save(Paths.PresetsFile, Presets); PresetsChanged?.Invoke(); }

    public JsonArray LayoutFor(WallpaperItem item) =>
        (item.Widgets ?? _mgr.Settings.DefaultWidgets ?? new JsonArray()).DeepClone().AsArray();

    public bool HasOwnLayout(WallpaperItem item) => item.Widgets != null;

    public object LibrarySummary() => _mgr.Library.All.OrderByDescending(i => i.Added).Select(i => new
    {
        i.Id, i.Title, i.Type, i.ShaderId,
        thumbUrl = i.Thumb == null ? null : i.Thumb.StartsWith("http") ? i.Thumb : Paths.MediaUrl(i.Thumb),
        hasWidgets = i.Widgets is { Count: > 0 },
    }).ToList();

    private static JsonArray FreshIds(JsonArray widgets)
    {
        var copy = widgets.DeepClone().AsArray();
        foreach (var w in copy.OfType<JsonObject>()) w["id"] = Guid.NewGuid().ToString("N")[..8];
        return copy;
    }

    public void SaveLayout(string itemId, JsonArray widgets, object? origin)
    {
        var item = _mgr.Library.Get(itemId) ?? throw new InvalidOperationException("Fond introuvable");
        item.Widgets = widgets.DeepClone().AsArray();
        _mgr.Library.Save();
        LayoutChanged?.Invoke(itemId, LayoutFor(item), origin);
    }

    /// <summary>Commands coming from the library page (UiBridge) or a wallpaper surface in edit mode.</summary>
    public async Task<object?> HandleAsync(string cmd, JsonElement a, object? origin, IWin32Window? owner, Func<List<string>?>? pickImage)
    {
        switch (cmd)
        {
            case "wSave":
                SaveLayout(Str(a, "itemId"), Arr(a, "widgets"), origin);
                return null;

            case "wLayout":
            {
                var item = _mgr.Library.Get(Str(a, "itemId")) ?? throw new InvalidOperationException("Fond introuvable");
                return new { widgets = LayoutFor(item), own = HasOwnLayout(item) };
            }

            case "wPresets":
                return PresetsJson();

            case "wPresetSave":
            {
                var p = new WidgetPreset { Name = Str(a, "name", "Mon preset"), Widgets = Arr(a, "widgets") };
                var id = Str(a, "id");
                var existing = id.Length > 0 ? Presets.FirstOrDefault(x => x.Id == id) : null;
                if (existing != null) { existing.Name = p.Name; existing.Widgets = p.Widgets; }
                else Presets.Insert(0, p);
                SavePresets();
                return PresetsJson();
            }

            case "wExport":
            {
                // a layout saved as a small file, to send to a friend
                var name = Str(a, "name", "Mise en page");
                using var dlg = new System.Windows.Forms.SaveFileDialog
                {
                    Title = Lang.T("Partager la mise en page", "Share the layout"),
                    Filter = Lang.T("Mise en page Hikari", "Hikari layout") + "|*.hikari-widgets",
                    FileName = string.Concat(name.Split(System.IO.Path.GetInvalidFileNameChars())) + ".hikari-widgets",
                };
                if (dlg.ShowDialog(owner) != DialogResult.OK) return new { saved = false };
                var doc = new JsonObject { ["hikariLayout"] = 1, ["name"] = name, ["widgets"] = Arr(a, "widgets") };
                System.IO.File.WriteAllText(dlg.FileName, doc.ToJsonString(new System.Text.Json.JsonSerializerOptions { WriteIndented = true }));
                return new { saved = true, file = System.IO.Path.GetFileName(dlg.FileName) };
            }

            case "wImport":
            {
                using var dlg = new System.Windows.Forms.OpenFileDialog
                {
                    Title = Lang.T("Importer une mise en page", "Import a layout"),
                    Filter = Lang.T("Mise en page Hikari", "Hikari layout") + "|*.hikari-widgets;*.json",
                };
                if (dlg.ShowDialog(owner) != DialogResult.OK) return null;
                var info = new System.IO.FileInfo(dlg.FileName);
                if (info.Length > 2_000_000) throw new InvalidOperationException(Lang.T("Ce fichier est trop gros pour une mise en page.", "This file is too big for a layout."));
                JsonNode? root;
                try { root = JsonNode.Parse(System.IO.File.ReadAllText(dlg.FileName)); }
                catch { throw new InvalidOperationException(Lang.T("Ce fichier n'est pas une mise en page Hikari.", "This is not a Hikari layout.")); }
                var arr = root is JsonArray ra ? ra : root?["widgets"] as JsonArray;
                if (arr == null || arr.Count == 0 || arr.Count > 300 || arr.Any(x => x is not JsonObject o || o["type"] is not JsonValue))
                    throw new InvalidOperationException(Lang.T("Ce fichier n'est pas une mise en page Hikari.", "This is not a Hikari layout."));
                var nm = root is JsonObject ro && ro["name"] is JsonValue nv ? nv.ToString() : System.IO.Path.GetFileNameWithoutExtension(dlg.FileName);
                return new { name = nm, widgets = arr.DeepClone() };
            }

            case "wPresetDelete":
                Presets.RemoveAll(x => x.Id == Str(a, "id"));
                SavePresets();
                return PresetsJson();

            case "wPresetApply":
            {
                // Copies a layout onto other wallpapers: "replace" swaps their widgets, "add" puts them on top.
                var widgets = Arr(a, "widgets");
                var mode = Str(a, "mode", "replace");
                IEnumerable<WallpaperItem> targets = Str(a, "scope") switch
                {
                    "all" => _mgr.Library.All,
                    "favorites" => _mgr.Library.All.Where(i => i.Favorite),
                    _ => a.TryGetProperty("itemIds", out var ids) && ids.ValueKind == JsonValueKind.Array
                        ? ids.EnumerateArray().Select(x => _mgr.Library.Get(x.GetString() ?? "")).Where(x => x != null).Cast<WallpaperItem>()
                        : Enumerable.Empty<WallpaperItem>(),
                };
                int n = 0;
                foreach (var item in targets.ToList())
                {
                    var next = mode == "add" ? LayoutFor(item) : new JsonArray();
                    foreach (var w in FreshIds(widgets)) next.Add(w!.DeepClone());
                    item.Widgets = next;
                    LayoutChanged?.Invoke(item.Id, LayoutFor(item), null);
                    n++;
                }
                _mgr.Library.Save();
                return new { count = n };
            }

            case "wSetDefault":
            {
                _mgr.Settings.DefaultWidgets = a.TryGetProperty("widgets", out var w) && w.ValueKind == JsonValueKind.Array
                    ? JsonNode.Parse(w.GetRawText())!.AsArray() : null;
                _mgr.SaveSettings();
                foreach (var item in _mgr.Library.All.Where(i => i.Widgets == null))
                    LayoutChanged?.Invoke(item.Id, LayoutFor(item), null);
                return null;
            }

            case "wClear":
            {
                // Back to the default layout.
                var item = _mgr.Library.Get(Str(a, "itemId")) ?? throw new InvalidOperationException("Fond introuvable");
                item.Widgets = null;
                _mgr.Library.Save();
                LayoutChanged?.Invoke(item.Id, LayoutFor(item), null);
                return new { widgets = LayoutFor(item), own = false };
            }

            case "wLibrary":
                return LibrarySummary();

            // ---- click-to-cut (cutout editor) ----
            case "wCutState":
                return new { ready = AutoCut.Ready, sizeMB = (int)Math.Round(AutoCut.ModelSize / 1048576.0) };

            case "wCutDownload":
                await AutoCut.DownloadAsync(System.Threading.CancellationToken.None);
                return new { ready = AutoCut.Ready };

            case "wCutPrepare":
            {
                var url = Str(a, "image");
                int comma = url.IndexOf(',');
                if (!url.StartsWith("data:image/", StringComparison.Ordinal) || comma < 0) throw new InvalidOperationException("Image illisible.");
                await AutoCut.PrepareAsync(Convert.FromBase64String(url[(comma + 1)..]), System.Threading.CancellationToken.None);
                return new { ok = true };
            }

            case "wCutPoint":
            {
                var pts = new List<(float, float, int)>();
                if (a.TryGetProperty("points", out var pl) && pl.ValueKind == JsonValueKind.Array)
                    foreach (var p in pl.EnumerateArray().Take(24))
                        pts.Add(((float)p[0].GetDouble(), (float)p[1].GetDouble(), p[2].GetInt32() == 0 ? 0 : 1));
                if (pts.Count == 0) return new { zones = Array.Empty<object>() };
                var zones = await AutoCut.PointAsync(pts, System.Threading.CancellationToken.None);
                return new { zones = zones.Select(z => new { shapes = z.Shapes, area = z.Area, score = z.Score }) };
            }

            case "wAction":
                if (a.TryGetProperty("action", out var act)) await Data.ExecuteAsync(JsonNode.Parse(act.GetRawText()));
                return null;

            case "wPickImage":
            {
                List<string>? files = pickImage?.Invoke();
                if (files == null)
                {
                    using var dlg = new OpenFileDialog
                    {
                        Title = Lang.T("Choisir une image, un GIF ou une vidéo courte", "Choose an image, a GIF or a short video"),
                        Filter = "Images et GIF|*.png;*.jpg;*.jpeg;*.gif;*.webp;*.bmp;*.svg;*.apng;*.avif;*.webm;*.mp4|Tous les fichiers|*.*",
                    };
                    files = dlg.ShowDialog(owner) == DialogResult.OK ? new List<string> { dlg.FileName } : null;
                }
                if (files is not { Count: > 0 }) return null;
                var src = files[0];
                var name = Sources.StableId(src + File.GetLastWriteTimeUtc(src).Ticks) + Path.GetExtension(src).ToLowerInvariant();
                var dest = Path.Combine(Paths.WidgetMedia, name);
                if (!File.Exists(dest)) File.Copy(src, dest);
                return new { url = Paths.MediaUrl("widgets/" + name), name = Path.GetFileNameWithoutExtension(src) };
            }

            case "wLyricsFolder":
                WebSetup.OpenExternal(DataHub.LyricsDir);
                return null;

            default:
                throw new InvalidOperationException("Commande inconnue : " + cmd);
        }
    }

    public List<object> PresetsJson() => Presets.Select(p => (object)new { p.Id, p.Name, p.Widgets, p.Created }).ToList();

    private static string Str(JsonElement a, string name, string def = "") =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : def;

    private static JsonArray Arr(JsonElement a, string name) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Array
            ? JsonNode.Parse(v.GetRawText())!.AsArray() : new JsonArray();
}
