using System;
using System.IO;

namespace Hikari.Core;

internal static class Paths
{
    public static readonly string Roaming = Ensure(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Hikari"));
    public static readonly string Local = Ensure(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Hikari"));
    public static readonly string Media = Ensure(Path.Combine(Local, "Library"));
    public static readonly string Items = Ensure(Path.Combine(Media, "items"));
    public static readonly string Thumbs = Ensure(Path.Combine(Media, "thumbs"));
    public static readonly string WebView = Ensure(Path.Combine(Local, "WebView2"));
    public static readonly string Web = Path.Combine(AppContext.BaseDirectory, "wwwroot");

    public static string SettingsFile => Path.Combine(Roaming, "settings.json");
    public static string LibraryFile => Path.Combine(Roaming, "library.json");
    public static string PlaylistsFile => Path.Combine(Roaming, "playlists.json");
    public static string CatalogFile => Path.Combine(Roaming, "catalogue.json");
    public static string PresetsFile => Path.Combine(Roaming, "widget-presets.json");
    public static readonly string WidgetMedia = Ensure(Path.Combine(Media, "widgets"));
    public static string LogFile => Path.Combine(Local, "hikari.log");

    public const string AppHost = "app.hikari";
    public const string MediaHost = "media.hikari";

    public static string MediaUrl(string relative) => $"https://{MediaHost}/{relative.Replace('\\', '/')}";
    public static string FullMediaPath(string relative) => Path.Combine(Media, relative.Replace('/', Path.DirectorySeparatorChar));

    private static string Ensure(string p) { Directory.CreateDirectory(p); return p; }

    public static void Log(string msg)
    {
        try { File.AppendAllText(LogFile, $"[{DateTime.Now:HH:mm:ss}] {msg}{Environment.NewLine}"); } catch { }
    }
}
