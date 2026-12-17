using System;
using System.IO;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Hikari.Core;

internal static class Json
{
    public static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DictionaryKeyPolicy = null,
        WriteIndented = false,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        PropertyNameCaseInsensitive = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private static readonly JsonSerializerOptions Pretty = new(Options) { WriteIndented = true };

    /// <summary>Reads a file; if it is missing its content or damaged (power cut during a save), the copy kept by the
    /// previous save is used instead.</summary>
    public static T Load<T>(string path, Func<T> fallback)
    {
        foreach (var p in new[] { path, path + ".bak" })
        {
            try
            {
                if (!File.Exists(p)) continue;
                var text = File.ReadAllText(p);
                if (string.IsNullOrWhiteSpace(text)) continue;
                var v = JsonSerializer.Deserialize<T>(text, Options);
                if (v == null) continue;
                if (p != path) Paths.Log($"Load {path}: damaged, restored from backup");
                return v;
            }
            catch (Exception e) { Paths.Log($"Load {p}: {e.Message}"); }
        }
        return fallback();
    }

    private static readonly object SaveLock = new();

    /// <summary>Writes the new content to disk first (flushed), then swaps it in and keeps the previous file as .bak,
    /// so a crash or power cut at any moment leaves a readable file.</summary>
    public static void Save<T>(string path, T value)
    {
        try
        {
            var json = JsonSerializer.Serialize(value, Pretty);
            lock (SaveLock)
            {
                var tmp = path + ".tmp";
                using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
                using (var w = new StreamWriter(fs, new System.Text.UTF8Encoding(false)))
                {
                    w.Write(json);
                    w.Flush();
                    fs.Flush(true);
                }
                if (File.Exists(path)) File.Replace(tmp, path, path + ".bak", ignoreMetadataErrors: true);
                else File.Move(tmp, path);
            }
        }
        catch (Exception e) { Paths.Log($"Save {path}: {e.Message}"); }
    }

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);
}
