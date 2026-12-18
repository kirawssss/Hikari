using System;
using System.Collections.Concurrent;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace Hikari.Core;

/// <summary>
/// On-demand "is this image AI-made?" check. Uses the Slopscan-Anime detector
/// (Dominik72, CC BY-NC 4.0), downloaded once on first use. Full image only:
/// thumbnails lose the traces the model looks for.
/// </summary>
internal static class AiCheck
{
    private const string ModelUrl = "https://huggingface.co/Dominik72/Slopscan-Anime/resolve/5e00e5cce60ed2c657a04f262d91cac90f9ebcb5/slopscan_ema1.onnx";
    private const string ModelSha = "8c2d67c8f5eed621be3276b882e4ceb0b3a01ca48437be3980beb2c026308840";
    public const long ModelSize = 175666788;
    public const double Threshold = 0.42;
    private const int Side = 1024;

    private static readonly string Dir = Path.Combine(Paths.Local, "models");
    private static string ModelFile => Path.Combine(Dir, "slopscan-anime.onnx");

    private static readonly HttpClient Http = CreateHttp();
    private static HttpClient CreateHttp()
    {
        var h = new HttpClient(new SocketsHttpHandler { AutomaticDecompression = System.Net.DecompressionMethods.All }) { Timeout = TimeSpan.FromMinutes(30) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Hikari/1.0 (Windows; wallpaper app)");
        return h;
    }

    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static readonly ConcurrentDictionary<string, double> Cache = new();
    private static InferenceSession? _session;
    private static Timer? _release;

    public static bool Ready => File.Exists(ModelFile);

    public static double? Cached(string url) => Cache.TryGetValue(url, out var s) ? s : null;

    /// <summary>Probability (0..1) that the image at <paramref name="url"/> is AI-made.</summary>
    public static async Task<double> CheckAsync(string url, Action<string, double> progress, CancellationToken ct)
    {
        if (Cache.TryGetValue(url, out var known)) return known;
        await Gate.WaitAsync(ct);
        try
        {
            if (!Ready) await DownloadModelAsync(p => progress("model", p), ct);
            progress("image", 0);
            byte[] data = await FetchImageAsync(url, p => progress("image", p), ct);
            progress("scan", 0);
            double score = await Task.Run(() => Score(data), ct);
            Cache[url] = score;
            return score;
        }
        finally { Gate.Release(); }
    }

    private static async Task DownloadModelAsync(Action<double> progress, CancellationToken ct)
    {
        Directory.CreateDirectory(Dir);
        string part = ModelFile + ".part";
        try
        {
            using (var resp = await Http.GetAsync(ModelUrl, HttpCompletionOption.ResponseHeadersRead, ct))
            {
                resp.EnsureSuccessStatusCode();
                await using var src = await resp.Content.ReadAsStreamAsync(ct);
                await using var dst = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16, true);
                var buf = new byte[1 << 16];
                long done = 0; int n; double last = -1;
                while ((n = await src.ReadAsync(buf, ct)) > 0)
                {
                    await dst.WriteAsync(buf.AsMemory(0, n), ct);
                    done += n;
                    double p = Math.Min(1, (double)done / ModelSize);
                    if (p - last >= 0.01) { last = p; progress(p); }
                }
            }
            string sha;
            await using (var f = File.OpenRead(part)) sha = Convert.ToHexString(await SHA256.HashDataAsync(f, ct)).ToLowerInvariant();
            if (sha != ModelSha) throw new InvalidOperationException("Le détecteur téléchargé est abîmé. Réessaie.");
            File.Move(part, ModelFile, true);
        }
        finally { try { File.Delete(part); } catch { } }
    }

    private static async Task<byte[]> FetchImageAsync(string url, Action<double> progress, CancellationToken ct)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps) throw new InvalidOperationException("Lien d'image invalide.");
        using var resp = await Http.GetAsync(u, HttpCompletionOption.ResponseHeadersRead, ct);
        resp.EnsureSuccessStatusCode();
        long total = resp.Content.Headers.ContentLength ?? 0;
        const long max = 60L << 20;
        if (total > max) throw new InvalidOperationException("Image trop lourde à analyser.");
        await using var src = await resp.Content.ReadAsStreamAsync(ct);
        using var ms = new MemoryStream(total > 0 ? (int)total : 1 << 20);
        var buf = new byte[1 << 16];
        int n;
        while ((n = await src.ReadAsync(buf, ct)) > 0)
        {
            ms.Write(buf, 0, n);
            if (ms.Length > max) throw new InvalidOperationException("Image trop lourde à analyser.");
            if (total > 0) progress(Math.Min(1, (double)ms.Length / total));
        }
        return ms.ToArray();
    }

    private static double Score(byte[] data)
    {
        var input = new DenseTensor<float>(new[] { 1, 3, Side, Side });
        using (var ms = new MemoryStream(data))
        using (var src = new Bitmap(ms))
        using (var dst = new Bitmap(Side, Side, PixelFormat.Format24bppRgb))
        {
            // Short side to 1056, centre crop 1024 (same as the model's evaluation transform).
            float crop = Math.Min(src.Width, src.Height) * (Side / 1056f);
            var from = new RectangleF((src.Width - crop) / 2f, (src.Height - crop) / 2f, crop, crop);
            using (var g = Graphics.FromImage(dst))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.CompositingMode = CompositingMode.SourceCopy;
                using var attr = new ImageAttributes();
                attr.SetWrapMode(WrapMode.TileFlipXY);
                g.DrawImage(src, new Rectangle(0, 0, Side, Side), from.X, from.Y, from.Width, from.Height, GraphicsUnit.Pixel, attr);
            }
            var bd = dst.LockBits(new Rectangle(0, 0, Side, Side), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            try
            {
                float[] mean = { 0.485f, 0.456f, 0.406f }, std = { 0.229f, 0.224f, 0.225f };
                var row = new byte[bd.Stride];
                var buf = input.Buffer.Span;
                int plane = Side * Side;
                for (int y = 0; y < Side; y++)
                {
                    System.Runtime.InteropServices.Marshal.Copy(bd.Scan0 + y * bd.Stride, row, 0, bd.Stride);
                    for (int x = 0; x < Side; x++)
                    {
                        int i = y * Side + x, o = x * 3; // BGR in memory
                        buf[i] = (row[o + 2] / 255f - mean[0]) / std[0];
                        buf[plane + i] = (row[o + 1] / 255f - mean[1]) / std[1];
                        buf[2 * plane + i] = (row[o] / 255f - mean[2]) / std[2];
                    }
                }
            }
            finally { dst.UnlockBits(bd); }
        }

        var session = Session();
        using var results = session.Run(new[] { NamedOnnxValue.CreateFromTensor(session.InputMetadata.Keys.First(), input) });
        var logits = results[0].AsTensor<float>();
        double a = logits[0, 0], b = logits[0, 1], m = Math.Max(a, b);
        double ea = Math.Exp(a - m), eb = Math.Exp(b - m);
        ScheduleRelease();
        return eb / (ea + eb);
    }

    private static InferenceSession Session()
    {
        if (_session != null) return _session;
        var opt = new SessionOptions
        {
            // Leave cores to the wallpaper and the rest of the PC.
            IntraOpNumThreads = Math.Max(1, Environment.ProcessorCount / 2),
            GraphOptimizationLevel = GraphOptimizationLevel.ORT_ENABLE_ALL,
        };
        return _session = new InferenceSession(ModelFile, opt);
    }

    // The detector holds ~400 MB once loaded: let it go when nobody has used it for a while.
    private static void ScheduleRelease()
    {
        _release?.Dispose();
        _release = new Timer(_ =>
        {
            if (!Gate.Wait(0)) { ScheduleRelease(); return; }
            try { _session?.Dispose(); _session = null; }
            finally { Gate.Release(); }
        }, null, TimeSpan.FromMinutes(3), Timeout.InfiniteTimeSpan);
    }
}
