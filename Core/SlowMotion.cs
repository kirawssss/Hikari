using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace Hikari.Core;

/// <summary>
/// "Ralenti fluide": a slowed video has fewer pictures a second (30 fps at ×0.1 is 3 a second). ffmpeg works out the
/// movement between two pictures and draws the missing ones, once, into a file of its own, kept next to the video.
/// While it works, the wallpaper fades from one picture to the next (renderer), so it is never jerky.
/// One job at a time, at low priority, so the PC stays responsive.
/// </summary>
public sealed class SlowMotion
{
    public sealed class Job
    {
        public string Id { get; init; } = Guid.NewGuid().ToString("N")[..8];
        public string ItemId { get; init; } = "";
        public string Title { get; init; } = "";
        public double Speed { get; init; }
        /// <summary>queued | running | done | error | cancelled</summary>
        public string State { get; set; } = "queued";
        public double Progress { get; set; }
        public int? SecondsLeft { get; set; }
        public string? Error { get; set; }
        public DateTime Created { get; init; } = DateTime.UtcNow;
        public DateTime? Started { get; set; }
        public DateTime? Ended { get; set; }
        internal CancellationTokenSource Cts { get; } = new();
    }

    private readonly WallpaperManager _mgr;
    private readonly List<Job> _jobs = new();
    private readonly object _lock = new();
    private bool _running;

    /// <summary>Fired (on any thread) when a job starts, moves on or ends.</summary>
    public event Action? Changed;
    /// <summary>Fired when a smooth file is ready: item id.</summary>
    public event Action<string>? Ready;

    public SlowMotion(WallpaperManager mgr) => _mgr = mgr;

    public static string Key(double speed) => Math.Round(speed, 2).ToString("0.00", CultureInfo.InvariantCulture);

    public List<object> Snapshot()
    {
        lock (_lock)
            return _jobs.OrderByDescending(j => j.Created).Select(j => (object)new
            {
                id = j.Id, itemId = j.ItemId, title = j.Title, speed = j.Speed, state = j.State,
                progress = Math.Round(j.Progress, 4), secondsLeft = j.SecondsLeft, error = j.Error,
            }).ToList();
    }

    public bool Busy { get { lock (_lock) return _jobs.Any(j => j.State is "queued" or "running"); } }

    /// <summary>Queues the work for this video at this speed; nothing if it is already done or on its way.</summary>
    public Job? Start(string itemId, double speed)
    {
        var item = _mgr.Library.Get(itemId);
        if (item == null || item.Type != "video" || item.LocalPath == null) throw new InvalidOperationException("Cette vidéo n'est pas sur le PC.");
        speed = Math.Round(Math.Clamp(speed, 0.1, 0.95), 2);
        if (item.SmoothFile != null && Key(item.SmoothSpeed) == Key(speed) && File.Exists(Paths.FullMediaPath(item.SmoothFile))) return null;
        Job job;
        lock (_lock)
        {
            var same = _jobs.FirstOrDefault(j => j.ItemId == itemId && j.State is "queued" or "running");
            if (same != null && Key(same.Speed) == Key(speed)) return same;
            // a new speed for the same video replaces the work in progress
            if (same != null) { same.State = "cancelled"; same.Ended = DateTime.UtcNow; same.Cts.Cancel(); }
            _jobs.RemoveAll(j => j.ItemId == itemId && j.State is "done" or "error" or "cancelled");
            job = new Job { ItemId = itemId, Title = item.Title, Speed = speed };
            _jobs.Add(job);
        }
        Changed?.Invoke();
        Pump();
        return job;
    }

    public void Cancel(string jobId)
    {
        lock (_lock)
        {
            var j = _jobs.FirstOrDefault(x => x.Id == jobId);
            if (j == null) return;
            if (j.State is "queued" or "running") { j.State = "cancelled"; j.Ended = DateTime.UtcNow; j.Cts.Cancel(); }
            else _jobs.Remove(j);
        }
        Changed?.Invoke();
    }

    public void ClearFinished()
    {
        lock (_lock) _jobs.RemoveAll(j => j.State is "done" or "error" or "cancelled");
        Changed?.Invoke();
    }

    public void CancelAll()
    {
        lock (_lock) foreach (var j in _jobs.Where(j => j.State is "queued" or "running")) { j.State = "cancelled"; j.Cts.Cancel(); }
    }

    private void Pump()
    {
        Job? next;
        lock (_lock)
        {
            if (_running) return;
            next = _jobs.Where(j => j.State == "queued").OrderBy(j => j.Created).FirstOrDefault();
            if (next == null) return;
            _running = true;
            next.State = "running"; next.Started = DateTime.UtcNow;
        }
        Changed?.Invoke();
        _ = Task.Run(async () =>
        {
            try
            {
                await RunAsync(next);
                lock (_lock) { if (next.State == "running") { next.State = "done"; next.Progress = 1; next.SecondsLeft = 0; } next.Ended = DateTime.UtcNow; }
                if (next.State == "done") Ready?.Invoke(next.ItemId);
            }
            catch (OperationCanceledException) { lock (_lock) { next.State = "cancelled"; next.Ended = DateTime.UtcNow; } }
            catch (Exception e)
            {
                Paths.Log("Slow motion: " + e.Message);
                lock (_lock) { if (next.State != "cancelled") { next.State = "error"; next.Error = e.Message; } next.Ended = DateTime.UtcNow; }
            }
            finally
            {
                lock (_lock) _running = false;
                Changed?.Invoke();
                Pump();
            }
        });
    }

    private async Task RunAsync(Job job)
    {
        var ct = job.Cts.Token;
        var item = _mgr.Library.Get(job.ItemId) ?? throw new InvalidOperationException("La vidéo a été retirée.");
        var ffmpeg = YouTube.Find("ffmpeg.exe") ?? throw new YouTube.ToolsMissingException("ffmpeg");
        var src = Paths.FullMediaPath(item.LocalPath!);
        if (!File.Exists(src)) throw new InvalidOperationException("Le fichier de la vidéo est introuvable.");
        var inv = CultureInfo.InvariantCulture;

        // ---- what the video is: length, pictures a second, sound ----
        var (_, _, probe) = await YouTube.Run(ffmpeg, new[] { "-hide_banner", "-nostdin", "-i", src }, null, ct);
        var dm = Regex.Match(probe, @"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)");
        double duration = dm.Success ? int.Parse(dm.Groups[1].Value) * 3600 + int.Parse(dm.Groups[2].Value) * 60 + double.Parse(dm.Groups[3].Value, inv) : 0;
        var fm = Regex.Match(probe, @"(\d+(?:\.\d+)?)\s*fps");
        double srcFps = fm.Success ? double.Parse(fm.Groups[1].Value, inv) : 30;
        bool hasAudio = Regex.IsMatch(probe, @"Stream #\d+:\d+.*: Audio:");
        var rm = Regex.Match(probe, @"Stream #\d+:\d+.*: Video:.*?\b(\d{2,5})x(\d{2,5})\b");
        int srcW = rm.Success ? int.Parse(rm.Groups[1].Value) : 3840, srcH = rm.Success ? int.Parse(rm.Groups[2].Value) : 2160;
        if (duration <= 0) throw new InvalidOperationException("Durée de la vidéo illisible.");

        // the result plays at ×1 and is already slowed: as many pictures a second as the original (24 to 60)
        double outFps = Math.Clamp(Math.Round(srcFps), 24, 60);
        double outDuration = duration / job.Speed;
        // no bigger than the biggest screen: the extra pixels would never be seen, and they cost a lot of time
        var screens = System.Windows.Forms.Screen.AllScreens;
        int maxW = screens.Select(s => Math.Max(s.Bounds.Width, s.Bounds.Height)).DefaultIfEmpty(3840).Max();
        int maxH = screens.Select(s => Math.Min(s.Bounds.Width, s.Bounds.Height)).DefaultIfEmpty(2160).Max();
        string vf = $"scale='min(iw,{maxW})':'min(ih,{maxH})':force_original_aspect_ratio=decrease:force_divisible_by=2," +
                    $"setpts=PTS/{job.Speed.ToString("0.####", inv)}," +
                    $"minterpolate=fps={outFps.ToString("0", inv)}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1";
        // size of the pictures ffmpeg works on (the video, shrunk to the screen if it is bigger)
        double shrink = Math.Min(1, Math.Min((double)Math.Max(maxW, maxH) / Math.Max(srcW, srcH), (double)Math.Min(maxW, maxH) / Math.Min(srcW, srcH)));
        double workPixels = srcW * shrink * srcH * shrink;

        var outRel = $"items/{item.Id}.smooth-{Key(job.Speed)}.mp4";
        var outFile = Paths.FullMediaPath(outRel);
        var work = Path.Combine(Paths.Items, $"{item.Id}.smooth-work");
        Directory.CreateDirectory(work);
        var started = DateTime.UtcNow;

        // ffmpeg's picture work uses one processor core: the video is cut into pieces worked on side by side
        // (half the cores, 6 at most), then joined. Each piece reads a few pictures past its end so the join is seamless.
        // Each piece needs a lot of memory (measured: 1.4 GB for a 4096×2730 video worked at 1622×1080): together they
        // never take more than a quarter of the memory that is free when the work starts. At most 4 pieces, a third of
        // the cores, so the PC keeps room to breathe.
        int pieces = Math.Clamp(Environment.ProcessorCount / 3, 1, 4);
        double perPiece = Math.Max(300e6, workPixels * 500 + (double)srcW * srcH * 45);
        int byMemory = (int)Math.Floor(FreeMemory() * 0.25 / perPiece);
        pieces = Math.Max(1, Math.Min(Math.Min(pieces, byMemory), (int)Math.Floor(duration)));
        Paths.Log($"Slow motion: {srcW}x{srcH}, ×{job.Speed}, {pieces} piece(s), ~{perPiece / 1e9:0.0} GB each, {FreeMemory() / 1e9:0.0} GB free");
        using var pieceCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        double piece = duration / pieces, overlap = 3 / srcFps;
        var done = new double[pieces];
        void Report()
        {
            double p = Math.Clamp(done.Sum() / outDuration, 0, 0.99);
            if (p <= job.Progress) return;
            job.Progress = p;
            var spent = (DateTime.UtcNow - started).TotalSeconds;
            job.SecondsLeft = p > 0.01 && spent > 5 ? (int)Math.Round(spent / p * (1 - p)) : null;
            Changed?.Invoke();
        }
        var timeRx = new Regex(@"out_time_us=(\d+)", RegexOptions.Compiled);

        async Task Piece(int i)
        {
          try
          {
            var pct = pieceCts.Token;
            var file = Path.Combine(work, $"p{i}.mp4");
            double outLen = piece / job.Speed;
            void OnLine(string line)
            {
                var tm = timeRx.Match(line);
                if (tm.Success && long.TryParse(tm.Groups[1].Value, out var us)) { done[i] = Math.Min(outLen, us / 1e6); Report(); }
            }
            List<string> Args(string[] encoder)
            {
                var a = new List<string> { "-hide_banner", "-nostdin", "-y", "-progress", "pipe:1",
                    "-ss", (i * piece).ToString("0.####", inv), "-i", src, "-t", (piece + overlap).ToString("0.####", inv),
                    "-map", "0:v:0", "-an", "-vf", vf, "-t", outLen.ToString("0.####", inv), "-pix_fmt", "yuv420p" };
                a.AddRange(encoder);
                a.Add(file);
                return a;
            }
            // graphics-card encoder first; the CPU encoder only when that one could not even start (no such card,
            // no free session). A run stopped halfway (cancelled, closed from outside) is never started again.
            var (c1, _, err1) = await YouTube.Run(ffmpeg, Args(new[] { "-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "19", "-b:v", "0" }), OnLine, pct, lowPriority: true);
            if (c1 != 0 || !File.Exists(file) || new FileInfo(file).Length == 0)
            {
                pct.ThrowIfCancellationRequested();
                bool encoderMissing = done[i] == 0 && Regex.IsMatch(err1, "nvenc|Cannot load|No capable devices|OpenEncodeSessionEx|Unknown encoder|Error while opening encoder", RegexOptions.IgnoreCase);
                if (!encoderMissing) throw new InvalidOperationException("Le calcul s'est arrêté avant la fin.");
                done[i] = 0;
                var (c2, _, err) = await YouTube.Run(ffmpeg, Args(new[] { "-c:v", "libx264", "-preset", "medium", "-crf", "18" }), OnLine, pct, lowPriority: true);
                pct.ThrowIfCancellationRequested();
                if (c2 != 0) throw new InvalidOperationException("ffmpeg n'a pas pu calculer les images : " + err.Split('\n').Select(l => l.Trim()).LastOrDefault(l => l.Length > 0));
            }
            done[i] = outLen; Report();
          }
          catch { pieceCts.Cancel(); throw; }   // one piece failing stops the others at once
        }

        try
        {
            await Task.WhenAll(Enumerable.Range(0, pieces).Select(Piece));
            ct.ThrowIfCancellationRequested();

            // the sound, slowed the same way in one go (atempo takes 0.5 at least, so it is chained)
            string? sound = null;
            if (hasAudio)
            {
                var tempo = new List<string>();
                double left = job.Speed;
                while (left < 0.5) { tempo.Add("atempo=0.5"); left /= 0.5; }
                tempo.Add("atempo=" + left.ToString("0.####", inv));
                sound = Path.Combine(work, "sound.m4a");
                var (ca, _, _) = await YouTube.Run(ffmpeg, new[] { "-hide_banner", "-nostdin", "-y", "-i", src, "-map", "0:a:0", "-vn", "-af", string.Join(",", tempo), "-c:a", "aac", "-b:a", "160k", sound }, null, ct, lowPriority: true);
                if (ca != 0 || !File.Exists(sound)) sound = null;
            }

            // join the pieces (no new encoding) and add the sound
            var list = Path.Combine(work, "list.txt");
            File.WriteAllLines(list, Enumerable.Range(0, pieces).Select(i => $"file '{Path.Combine(work, $"p{i}.mp4").Replace('\\', '/').Replace("'", "'\\''")}'"));
            var tmp = Path.Combine(work, "joined.mp4");
            var join = new List<string> { "-hide_banner", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", list };
            if (sound != null) join.AddRange(new[] { "-i", sound, "-map", "0:v:0", "-map", "1:a:0", "-shortest" });
            join.AddRange(new[] { "-c", "copy", "-movflags", "+faststart", tmp });
            var (cj, _, errj) = await YouTube.Run(ffmpeg, join, null, ct, lowPriority: true);
            if (cj != 0 || !File.Exists(tmp)) throw new InvalidOperationException("Assemblage impossible : " + errj.Split('\n').Select(l => l.Trim()).LastOrDefault(l => l.Length > 0));
            ct.ThrowIfCancellationRequested();
            File.Move(tmp, outFile, true);
        }
        finally { try { Directory.Delete(work, true); } catch { } }
        // the new file replaces the old one (one smooth version per video)
        var old = item.SmoothFile;
        item.SmoothFile = outRel;
        item.SmoothSpeed = job.Speed;
        item.SizeBytes += new FileInfo(outFile).Length - (old != null && File.Exists(Paths.FullMediaPath(old)) && old != outRel ? new FileInfo(Paths.FullMediaPath(old)).Length : 0);
        _mgr.Library.Save();
        if (old != null && old != outRel) try { File.Delete(Paths.FullMediaPath(old)); } catch { }
    }

    [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length, Load;
        public ulong TotalPhys, AvailPhys, TotalPage, AvailPage, TotalVirtual, AvailVirtual, AvailExtended;
    }
    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus s);

    /// <summary>Memory free right now, in bytes (2 GB if Windows will not say).</summary>
    private static double FreeMemory()
    {
        var s = new MemoryStatus { Length = (uint)System.Runtime.InteropServices.Marshal.SizeOf<MemoryStatus>() };
        return GlobalMemoryStatusEx(ref s) ? s.AvailPhys : 2e9;
    }

    /// <summary>Removes the smooth version of a video (Réglages, or when the video goes).</summary>
    public static void DeleteFile(WallpaperItem item)
    {
        if (item.SmoothFile == null) return;
        try
        {
            var f = Paths.FullMediaPath(item.SmoothFile);
            if (File.Exists(f)) { item.SizeBytes = Math.Max(0, item.SizeBytes - new FileInfo(f).Length); File.Delete(f); }
        }
        catch (Exception e) { Paths.Log("Smooth delete: " + e.Message); }
        item.SmoothFile = null; item.SmoothSpeed = 0;
    }
}
