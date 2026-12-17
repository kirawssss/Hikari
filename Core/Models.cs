using System;
using System.Collections.Generic;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace Hikari.Core;

public sealed class WallpaperItem
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string Title { get; set; } = "";
    /// <summary>video | image | html | shader</summary>
    public string Type { get; set; } = "video";
    /// <summary>local | pexels | pixabay | wallhaven | catalog | builtin</summary>
    public string Source { get; set; } = "local";
    public string? RemoteId { get; set; }
    public string? RemoteUrl { get; set; }
    /// <summary>Path relative to the library media folder (served at https://media.hikari/...).</summary>
    public string? LocalPath { get; set; }
    public string? Thumb { get; set; }
    public string? ShaderId { get; set; }
    public string? Author { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public long SizeBytes { get; set; }
    public bool Favorite { get; set; }
    public DateTime Added { get; set; } = DateTime.UtcNow;
    public DateTime LastUsed { get; set; } = DateTime.UtcNow;
    public JsonObject Settings { get; set; } = new();
    /// <summary>Desktop widgets shown over this wallpaper (null = use the default layout).</summary>
    public JsonArray? Widgets { get; set; }
}

public sealed class WidgetPreset
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..10];
    public string Name { get; set; } = "Mon preset";
    public JsonArray Widgets { get; set; } = new();
    public DateTime Created { get; set; } = DateTime.UtcNow;
}

public sealed class Playlist
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..10];
    public string Name { get; set; } = "Nouvelle playlist";
    public List<string> ItemIds { get; set; } = new();
    public int IntervalMinutes { get; set; } = 15;
    public bool Shuffle { get; set; }
}

public sealed class MonitorAssignment
{
    public string? ItemId { get; set; }
    public string? PlaylistId { get; set; }
    public int PlaylistIndex { get; set; }
}

public sealed class CatalogEntry
{
    public string Title { get; set; } = "";
    public string Url { get; set; } = "";
    public string? Thumb { get; set; }
    public string Type { get; set; } = "video";
    public List<string> Tags { get; set; } = new();
}

public sealed class AppSettings
{
    public int FpsLimit { get; set; } = 60;
    public bool GameMode { get; set; } = true;
    public bool PauseAllMonitors { get; set; } = true;
    public bool StartWithWindows { get; set; }
    public int CacheLimitMB { get; set; } = 4096;
    public string PexelsKey { get; set; } = "";
    public string PixabayKey { get; set; } = "";
    public string WallhavenKey { get; set; } = "";
    public double RenderScale { get; set; } = 0.75;
    public bool ReducedMotion { get; set; }
    /// <summary>Animated background of the library window: graph (linked nodes following the mouse) or aurora.</summary>
    public string UiBackground { get; set; } = "graph";
    /// <summary>Look for a new release on GitHub about once a day.</summary>
    public bool AutoUpdate { get; set; } = true;
    public bool AnimeNsfwFilter { get; set; } = true;
    /// <summary>"Pour toi": learn from what the user looks at, downloads and keeps (stays on this PC).</summary>
    public bool Personalize { get; set; } = true;
    /// <summary>Ctrl+Alt+→ next wallpaper, Ctrl+Alt+Space pause, Ctrl+Alt+F favourite, from anywhere in Windows.</summary>
    public bool Hotkeys { get; set; } = true;
    /// <summary>Stop animating while a laptop runs on battery.</summary>
    public bool PauseOnBattery { get; set; } = true;
    /// <summary>Use a still of the current wallpaper as the Windows lock screen.</summary>
    public bool LockScreenSync { get; set; }
    /// <summary>Wallpapers that change with the time of day, on every screen.</summary>
    public DaySchedule Schedule { get; set; } = new();
    /// <summary>auto (language of Windows) | fr | en</summary>
    public string Language { get; set; } = "auto";
    public List<string> CatalogUrls { get; set; } = new();
    public Dictionary<string, MonitorAssignment> Monitors { get; set; } = new();
    public bool FirstRunDone { get; set; }
    /// <summary>Widgets shown on wallpapers that have no layout of their own.</summary>
    public JsonArray? DefaultWidgets { get; set; }
}

/// <summary>Search result coming from an online source, before download.</summary>
public sealed class RemoteItem
{
    public string Source { get; set; } = "";
    public string RemoteId { get; set; } = "";
    public string Title { get; set; } = "";
    public string Type { get; set; } = "video";
    public string? Thumb { get; set; }
    public string? Preview { get; set; }
    public string Url { get; set; } = "";
    public int Width { get; set; }
    public int Height { get; set; }
    public string? Author { get; set; }
    public string? Page { get; set; }
    /// <summary>"Pour toi": the theme that brought this wallpaper (sent back with what the user does with it).</summary>
    public string? Via { get; set; }
    [JsonIgnore] public List<(int w, int h, string url)> Variants { get; set; } = new();
}

public sealed class SearchResult
{
    public List<RemoteItem> Items { get; set; } = new();
    public bool HasMore { get; set; }
    public string? Error { get; set; }
    /// <summary>Sites that did not answer this time (the others still give results).</summary>
    public List<string> Down { get; set; } = new();
}

/// <summary>One wallpaper for the morning (6 h), the day (10 h), the evening (18 h) and the night (22 h). Empty slot = keep the previous one.</summary>
public sealed class DaySchedule
{
    public bool Enabled { get; set; }
    public string? Morning { get; set; }
    public string? Day { get; set; }
    public string? Evening { get; set; }
    public string? Night { get; set; }
}
