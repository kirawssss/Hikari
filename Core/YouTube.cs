using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace Hikari.Core;

/// <summary>Downloads a chosen section of a YouTube video with yt-dlp + ffmpeg (both found on the PC, or installed with winget on request).</summary>
public static class YouTube
{
    public sealed class Info
    {
        public string Id { get; set; } = "";
        public string Title { get; set; } = "";
        public double Duration { get; set; }
        public string? Thumbnail { get; set; }
        public string? Uploader { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
        public List<int> Heights { get; set; } = new();
    }

    public sealed class ToolsMissingException : Exception
    {
        public ToolsMissingException(string what) : base(what) { }
    }

    private static readonly string ToolsDir = Path.Combine(Paths.Local, "tools");

    public static string? Find(string exe)
    {
        var local = Path.Combine(ToolsDir, exe);
        if (File.Exists(local)) return local;
        // The process PATH may be stale (tool installed after Hikari started): read the live user + machine PATH too.
        var path = string.Join(';',
            Environment.GetEnvironmentVariable("PATH") ?? "",
            Environment.GetEnvironmentVariable("PATH", EnvironmentVariableTarget.User) ?? "",
            Environment.GetEnvironmentVariable("PATH", EnvironmentVariableTarget.Machine) ?? "",
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WinGet", "Links"));
        foreach (var dir in path.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            try
            {
                var p = Path.Combine(Environment.ExpandEnvironmentVariables(dir), exe);
                if (File.Exists(p)) return p;
            }
            catch { }
        }
        // winget "portable" packages that did not create a link
        try
        {
            var pk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WinGet", "Packages");
            if (Directory.Exists(pk))
                return Directory.EnumerateFiles(pk, exe, SearchOption.AllDirectories).FirstOrDefault();
        }
        catch { }
        return null;
    }

    public static object ToolsState() => new { ytdlp = Find("yt-dlp.exe") != null, ffmpeg = Find("ffmpeg.exe") != null };

    public static bool IsYouTubeUrl(string url) =>
        Regex.IsMatch(url ?? "", @"^https?://(www\.|m\.|music\.)?(youtube\.com|youtu\.be)/", RegexOptions.IgnoreCase);

    public static async Task<Info> GetInfoAsync(string url, CancellationToken ct)
    {
        var ytdlp = Find("yt-dlp.exe") ?? throw new ToolsMissingException("yt-dlp");
        var (code, stdout, stderr) = await Run(ytdlp, new[] { "-J", "--no-playlist", "--no-warnings", "--skip-download", url }, null, ct);
        if (code != 0) throw new InvalidOperationException(CleanError(stderr));
        using var doc = JsonDocument.Parse(stdout);
        var r = doc.RootElement;
        var info = new Info
        {
            Id = r.GetProperty("id").GetString() ?? "",
            Title = r.TryGetProperty("title", out var t) ? t.GetString() ?? "" : "",
            Duration = r.TryGetProperty("duration", out var d) && d.ValueKind == JsonValueKind.Number ? d.GetDouble() : 0,
            Thumbnail = r.TryGetProperty("thumbnail", out var th) ? th.GetString() : null,
            Uploader = r.TryGetProperty("uploader", out var u) ? u.GetString() : null,
            Width = r.TryGetProperty("width", out var w) && w.ValueKind == JsonValueKind.Number ? w.GetInt32() : 0,
            Height = r.TryGetProperty("height", out var h) && h.ValueKind == JsonValueKind.Number ? h.GetInt32() : 0,
        };
        if (r.TryGetProperty("formats", out var fm) && fm.ValueKind == JsonValueKind.Array)
        {
            info.Heights = fm.EnumerateArray()
                .Where(f => f.TryGetProperty("vcodec", out var vc) && vc.GetString() is { } v && v != "none")
                .Select(f => f.TryGetProperty("height", out var hh) && hh.ValueKind == JsonValueKind.Number ? hh.GetInt32() : 0)
                .Where(x => x >= 360).Distinct().OrderBy(x => x).ToList();
        }
        if (info.Duration <= 0) throw new InvalidOperationException("Les directs et les vidéos sans durée ne sont pas pris en charge.");
        return info;
    }

    /// <summary>Downloads [start, end] seconds to the library. Returns the absolute path of the produced file.</summary>
    public static async Task<string> DownloadSectionAsync(string url, string id, double start, double end, int maxHeight, bool audio,
        Action<double> progress, CancellationToken ct)
    {
        var ytdlp = Find("yt-dlp.exe") ?? throw new ToolsMissingException("yt-dlp");
        var ffmpeg = Find("ffmpeg.exe") ?? throw new ToolsMissingException("ffmpeg");
        // YouTube refuses ffmpeg's direct range reads (403), so: 1) yt-dlp fetches the stream with its own
        // chunked downloader, 2) ffmpeg cuts the chosen part locally and re-encodes it to H.264 for a clean,
        // hardware-decoded loop.
        var src = Path.Combine(Paths.Items, id + ".src");
        string fmt = audio
            ? $"bv*[height<={maxHeight}]+ba/b[height<={maxHeight}]/bv*+ba/b"
            : $"bv*[height<={maxHeight}]/b[height<={maxHeight}]/bv*/b";
        var inv = CultureInfo.InvariantCulture;
        var args = new List<string>
        {
            "--no-playlist", "--newline", "--no-warnings", "--no-part", "--no-mtime",
            "-f", fmt,
            "-S", $"res:{maxHeight},fps,vcodec:avc1,vcodec:vp9",
            "--http-chunk-size", "10M",
            "--merge-output-format", "mkv",
            "--ffmpeg-location", Path.GetDirectoryName(ffmpeg)!,
            "-o", src + ".%(ext)s",
            url,
        };

        // With separate video + audio streams yt-dlp reports two downloads; spread them over 0–85 %.
        int streams = audio ? 2 : 1, streamIdx = 0; double lastPct = 0;
        var pctRx = new Regex(@"\[download\]\s+([\d.]+)%", RegexOptions.Compiled);
        void OnDl(string line)
        {
            if (line.Contains("[download] Destination:")) { if (lastPct > 0) streamIdx = Math.Min(streams - 1, streamIdx + 1); lastPct = 0; return; }
            var m = pctRx.Match(line);
            if (m.Success && double.TryParse(m.Groups[1].Value, NumberStyles.Float, inv, out var p))
            {
                lastPct = p;
                progress(Math.Clamp((streamIdx + p / 100) / streams * 0.85, 0, 0.85));
            }
        }

        string? produced = null;
        try
        {
            var (code, _, stderr) = await Run(ytdlp, args, OnDl, ct);
            produced = Directory.EnumerateFiles(Paths.Items, id + ".src.*")
                .Where(f => !f.EndsWith(".part") && !f.EndsWith(".ytdl"))
                .OrderByDescending(f => new FileInfo(f).Length).FirstOrDefault();
            if (code != 0 || produced == null) throw new InvalidOperationException(CleanError(stderr));

            // ---- cut ----
            double span = Math.Max(0.1, end - start);
            var timeRx = new Regex(@"out_time_us=(\d+)", RegexOptions.Compiled);
            void OnCut(string line)
            {
                var tm = timeRx.Match(line);
                if (tm.Success && long.TryParse(tm.Groups[1].Value, out var us))
                    progress(0.85 + Math.Clamp(us / 1e6 / span, 0, 1) * 0.15);
            }
            var outFile = Path.Combine(Paths.Items, id + ".mp4");
            List<string> Cut(string[] encoder)
            {
                var a = new List<string> { "-hide_banner", "-nostdin", "-y", "-progress", "pipe:1",
                    "-ss", start.ToString("0.###", inv), "-i", produced!, "-t", span.ToString("0.###", inv),
                    "-map", "0:v:0", "-pix_fmt", "yuv420p" };
                a.AddRange(encoder);
                if (audio) a.AddRange(new[] { "-map", "0:a:0?", "-c:a", "aac", "-b:a", "160k" }); else a.Add("-an");
                a.AddRange(new[] { "-movflags", "+faststart", outFile });
                return a;
            }
            // Graphics-card encoder first (fast even in 4K), CPU encoder as fallback.
            var (c1, _, _) = await Run(ffmpeg, Cut(new[] { "-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "19", "-b:v", "0" }), OnCut, ct);
            if (c1 != 0 || !File.Exists(outFile) || new FileInfo(outFile).Length == 0)
            {
                var (c2, _, err2) = await Run(ffmpeg, Cut(new[] { "-c:v", "libx264", "-preset", "veryfast", "-crf", "18" }), OnCut, ct);
                if (c2 != 0) throw new InvalidOperationException("Découpe impossible : " + CleanError(err2));
            }
            progress(1);
            return outFile;
        }
        catch
        {
            try { File.Delete(Path.Combine(Paths.Items, id + ".mp4")); } catch { }
            throw;
        }
        finally
        {
            foreach (var f in Directory.EnumerateFiles(Paths.Items, id + ".src*")) try { File.Delete(f); } catch { }
        }
    }

    /// <summary>Installs the missing tools with winget (user-initiated from the UI).</summary>
    public static async Task InstallToolsAsync(CancellationToken ct, bool ffmpegOnly = false)
    {
        var winget = Find("winget.exe") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WindowsApps", "winget.exe");
        if (!File.Exists(winget)) throw new InvalidOperationException("winget est introuvable sur ce PC.");
        foreach (var (exe, pkg) in new[] { ("yt-dlp.exe", "yt-dlp.yt-dlp"), ("ffmpeg.exe", "Gyan.FFmpeg") })
        {
            if (Find(exe) != null || (ffmpegOnly && exe != "ffmpeg.exe")) continue;
            var (code, _, err) = await Run(winget, new[] { "install", "--id", pkg, "-e", "--silent", "--accept-source-agreements", "--accept-package-agreements", "--scope", "user" }, null, ct);
            if (Find(exe) == null) throw new InvalidOperationException($"Installation de {pkg} échouée ({code}). {CleanError(err)}");
        }
    }

    private static string CleanError(string stderr)
    {
        var line = stderr.Split('\n').Select(l => l.Trim()).LastOrDefault(l => l.StartsWith("ERROR", StringComparison.OrdinalIgnoreCase))
                   ?? stderr.Split('\n').Select(l => l.Trim()).LastOrDefault(l => l.Length > 0) ?? "Erreur inconnue";
        line = Regex.Replace(line, @"^ERROR:\s*(\[[^\]]+\]\s*[\w-]+:\s*)?", "");
        if (line.Contains("Sign in to confirm", StringComparison.OrdinalIgnoreCase)) return "YouTube demande une connexion pour cette vidéo (restriction d'âge ou anti-robot). Essaie une autre vidéo.";
        if (line.Contains("Private video", StringComparison.OrdinalIgnoreCase)) return "Cette vidéo est privée.";
        if (line.Contains("Video unavailable", StringComparison.OrdinalIgnoreCase)) return "Vidéo indisponible.";
        return line.Length > 220 ? line[..220] + "…" : line;
    }

    internal static async Task<(int code, string stdout, string stderr)> Run(string exe, IEnumerable<string> args, Action<string>? onLine, CancellationToken ct, bool lowPriority = false)
    {
        var psi = new ProcessStartInfo(exe)
        {
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
        };
        foreach (var a in args) psi.ArgumentList.Add(a);
        psi.Environment["PYTHONIOENCODING"] = "utf-8";
        using var p = new Process { StartInfo = psi, EnableRaisingEvents = true };
        var outSb = new StringBuilder(); var errSb = new StringBuilder();
        p.OutputDataReceived += (_, e) => { if (e.Data == null) return; outSb.AppendLine(e.Data); onLine?.Invoke(e.Data); };
        p.ErrorDataReceived += (_, e) => { if (e.Data == null) return; errSb.AppendLine(e.Data); onLine?.Invoke(e.Data); };
        p.Start();
        ChildProcesses.Add(p);
        if (lowPriority) try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }
        p.BeginOutputReadLine(); p.BeginErrorReadLine();
        using (ct.Register(() => { try { p.Kill(true); } catch { } }))
            await p.WaitForExitAsync(ct).ContinueWith(_ => { }, CancellationToken.None);
        ct.ThrowIfCancellationRequested();
        p.WaitForExit();
        return (p.ExitCode, outSb.ToString(), errSb.ToString());
    }
}

/// <summary>
/// Every tool Hikari starts (ffmpeg, yt-dlp, winget) is tied to Hikari: if Hikari closes in any way, even killed or
/// crashed, Windows ends them too, so no work keeps running alone in the background.
/// </summary>
internal static class ChildProcesses
{
    private static readonly IntPtr Job = Create();

    public static void Add(Process p)
    {
        if (Job == IntPtr.Zero) return;
        try { AssignProcessToJobObject(Job, p.Handle); } catch { }
    }

    private static IntPtr Create()
    {
        try
        {
            var job = CreateJobObject(IntPtr.Zero, null);
            if (job == IntPtr.Zero) return IntPtr.Zero;
            var info = new ExtendedLimits { Basic = new BasicLimits { LimitFlags = 0x2000 } };   // KILL_ON_JOB_CLOSE
            int size = System.Runtime.InteropServices.Marshal.SizeOf<ExtendedLimits>();
            var ptr = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
            try
            {
                System.Runtime.InteropServices.Marshal.StructureToPtr(info, ptr, false);
                if (!SetInformationJobObject(job, 9, ptr, (uint)size)) return IntPtr.Zero;   // ExtendedLimitInformation
            }
            finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(ptr); }
            return job;   // the handle stays open as long as Hikari runs; Windows closes it when Hikari ends
        }
        catch { return IntPtr.Zero; }
    }

    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    private struct BasicLimits
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }
    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    private struct IoCounters { public ulong R, W, O, RB, WB, OB; }
    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    private struct ExtendedLimits
    {
        public BasicLimits Basic;
        public IoCounters Io;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string? name);
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    private static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
}