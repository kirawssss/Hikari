using System;
using System.Collections.Generic;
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
/// Click-to-cut: MobileSAM (Zhang et al., MIT, ONNX export by Acly) finds the object under a click.
/// The picture is read once (~0.4 s), then each click costs a few tens of milliseconds.
/// Shapes come back as outlines normalized to the picture, ready to be cutout zones.
/// </summary>
internal static class AutoCut
{
    private const string Base = "https://huggingface.co/Acly/MobileSAM/resolve/0d3b403339b4674a82493d5e97964dd78089ddc8/";
    private static readonly (string File, string Sha, long Size)[] Files =
    {
        ("mobile_sam_image_encoder.onnx", "580f5fb648ea1062c0aabc26217aed56921985f03f0cbbd852bba81d760cc749", 28157093),
        ("sam_mask_decoder_multi.onnx", "8976b90a87ba50a6a72217a5ff994f7d25ce16f2229fcc1ed259e1294c622ffe", 16496559),
    };
    public static long ModelSize => Files.Sum(f => f.Size);

    private static readonly string Dir = Path.Combine(Paths.Local, "models", "mobilesam");
    public static bool Ready => Files.All(f => File.Exists(Path.Combine(Dir, f.File)));

    private static readonly HttpClient Http = CreateHttp();
    private static HttpClient CreateHttp()
    {
        var h = new HttpClient(new SocketsHttpHandler { AutomaticDecompression = System.Net.DecompressionMethods.All }) { Timeout = TimeSpan.FromMinutes(20) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Hikari/1.0 (Windows; wallpaper app)");
        return h;
    }

    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static InferenceSession? _enc, _dec;
    private static DenseTensor<float>? _emb;   // embedding of the picture being cut
    private static int _w, _h;                 // its size
    private static float _scale;               // picture -> model input (longest side 1024)
    private static Timer? _release;

    public static async Task DownloadAsync(CancellationToken ct)
    {
        await Gate.WaitAsync(ct);
        try
        {
            Directory.CreateDirectory(Dir);
            foreach (var (file, sha, _) in Files)
            {
                var dst = Path.Combine(Dir, file);
                if (File.Exists(dst)) continue;
                var part = dst + ".part";
                try
                {
                    using (var resp = await Http.GetAsync(Base + file, HttpCompletionOption.ResponseHeadersRead, ct))
                    {
                        resp.EnsureSuccessStatusCode();
                        await using var src = await resp.Content.ReadAsStreamAsync(ct);
                        await using var fs = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16, true);
                        await src.CopyToAsync(fs, ct);
                    }
                    string got;
                    await using (var f = File.OpenRead(part)) got = Convert.ToHexString(await SHA256.HashDataAsync(f, ct)).ToLowerInvariant();
                    if (got != sha) throw new InvalidOperationException("Le modèle téléchargé est abîmé. Réessaie.");
                    File.Move(part, dst, true);
                }
                finally { try { File.Delete(part); } catch { } }
            }
        }
        finally { Gate.Release(); }
    }

    /// <summary>Reads the picture (JPEG/PNG bytes) once; the clicks that follow use it.</summary>
    public static async Task PrepareAsync(byte[] image, CancellationToken ct)
    {
        if (!Ready) throw new InvalidOperationException("Le modèle de découpe automatique n'est pas installé.");
        await Gate.WaitAsync(ct);
        try
        {
            await Task.Run(() =>
            {
                using var ms = new MemoryStream(image);
                using var src = new Bitmap(ms);
                int w = src.Width, h = src.Height;
                float s = 1024f / Math.Max(w, h);
                int rw = Math.Max(1, (int)Math.Round(w * s)), rh = Math.Max(1, (int)Math.Round(h * s));
                using var dst = new Bitmap(rw, rh, PixelFormat.Format24bppRgb);
                using (var g = Graphics.FromImage(dst))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    using var attr = new ImageAttributes();
                    attr.SetWrapMode(WrapMode.TileFlipXY);
                    g.DrawImage(src, new Rectangle(0, 0, rw, rh), 0, 0, w, h, GraphicsUnit.Pixel, attr);
                }
                // HWC, 0..255: the exported encoder normalizes and pads by itself
                var input = new DenseTensor<float>(new[] { rh, rw, 3 });
                var buf = input.Buffer.Span;
                var bd = dst.LockBits(new Rectangle(0, 0, rw, rh), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
                try
                {
                    var row = new byte[bd.Stride];
                    for (int y = 0; y < rh; y++)
                    {
                        System.Runtime.InteropServices.Marshal.Copy(bd.Scan0 + y * bd.Stride, row, 0, bd.Stride);
                        for (int x = 0; x < rw; x++)
                        {
                            int o = x * 3, i = (y * rw + x) * 3;
                            buf[i] = row[o + 2]; buf[i + 1] = row[o + 1]; buf[i + 2] = row[o];
                        }
                    }
                }
                finally { dst.UnlockBits(bd); }

                var enc = _enc ??= new InferenceSession(Path.Combine(Dir, Files[0].File), Options());
                using var res = enc.Run(new[] { NamedOnnxValue.CreateFromTensor("input_image", input) });
                var e = res[0].AsTensor<float>();
                var copy = new DenseTensor<float>(e.Dimensions.ToArray());
                e.ToArray().AsSpan().CopyTo(copy.Buffer.Span);
                _emb = copy; _w = w; _h = h; _scale = s;
            }, ct);
        }
        finally { ScheduleRelease(); Gate.Release(); }
    }

    public sealed record Zone(List<float[][]> Shapes, double Area, double Score);

    /// <summary>
    /// Points are normalized [x, y] on the prepared picture, with label 1 (keep) or 0 (leave out).
    /// Returns the candidate zones from the smallest to the largest.
    /// </summary>
    public static async Task<List<Zone>> PointAsync(IReadOnlyList<(float X, float Y, int Label)> points, CancellationToken ct)
    {
        await Gate.WaitAsync(ct);
        try
        {
            if (_emb == null) throw new InvalidOperationException("Le fond n'a pas encore été lu.");
            return await Task.Run(() =>
            {
                int n = points.Count;
                var coords = new DenseTensor<float>(new[] { 1, n + 1, 2 });
                var labels = new DenseTensor<float>(new[] { 1, n + 1 });
                for (int i = 0; i < n; i++)
                {
                    coords[0, i, 0] = points[i].X * _w * _scale;
                    coords[0, i, 1] = points[i].Y * _h * _scale;
                    labels[0, i] = points[i].Label;
                }
                labels[0, n] = -1; // padding point (no box)
                var dec = _dec ??= new InferenceSession(Path.Combine(Dir, Files[1].File), Options());
                var inputs = new List<NamedOnnxValue>
                {
                    NamedOnnxValue.CreateFromTensor("image_embeddings", _emb),
                    NamedOnnxValue.CreateFromTensor("point_coords", coords),
                    NamedOnnxValue.CreateFromTensor("point_labels", labels),
                    NamedOnnxValue.CreateFromTensor("mask_input", new DenseTensor<float>(new[] { 1, 1, 256, 256 })),
                    NamedOnnxValue.CreateFromTensor("has_mask_input", new DenseTensor<float>(new float[] { 0 }, new[] { 1 })),
                    NamedOnnxValue.CreateFromTensor("orig_im_size", new DenseTensor<float>(new float[] { _h, _w }, new[] { 2 })),
                };
                using var res = dec.Run(inputs);
                var masks = res.First(r => r.Name == "masks").AsTensor<float>();
                var iou = res.First(r => r.Name == "iou_predictions").AsTensor<float>();
                int count = masks.Dimensions[1], mh = masks.Dimensions[2], mw = masks.Dimensions[3];
                var flat = masks is DenseTensor<float> dt ? dt.Buffer.ToArray() : masks.ToArray();
                var zones = new List<Zone>();
                var seen = new List<double>();
                for (int k = 0; k < count; k++)
                {
                    var bin = new bool[mw * mh];
                    int on = 0, off = k * mw * mh;
                    for (int i = 0; i < bin.Length; i++) if (flat[off + i] > 0) { bin[i] = true; on++; }
                    if (on < 16) continue;
                    double area = (double)on / bin.Length;
                    if (area > 0.92) continue; // the whole screen is not a cut
                    // two candidates of the same size are the same zone: keep one
                    if (seen.Any(a => Math.Abs(a - area) < 0.004)) continue;
                    var shapes = Outlines(bin, mw, mh);
                    if (shapes.Count == 0) continue;
                    seen.Add(area);
                    zones.Add(new Zone(shapes, Math.Round(area, 4), Math.Round(iou[0, k], 3)));
                }
                return zones.OrderBy(z => z.Area).ToList();
            }, ct);
        }
        finally { ScheduleRelease(); Gate.Release(); }
    }

    private static SessionOptions Options() => new()
    {
        IntraOpNumThreads = Math.Max(1, Environment.ProcessorCount / 2),
        GraphOptimizationLevel = GraphOptimizationLevel.ORT_ENABLE_ALL,
    };

    // ---------------- mask -> outlines ----------------

    /// <summary>Outer outline of every sizeable piece of the mask, normalized, lightened (Douglas-Peucker).</summary>
    private static List<float[][]> Outlines(bool[] m, int w, int h)
    {
        var label = new int[w * h];
        var pieces = new List<(int Id, int Size)>();
        var stack = new Stack<int>();
        int next = 0;
        for (int i = 0; i < m.Length; i++)
        {
            if (!m[i] || label[i] != 0) continue;
            int id = ++next, size = 0;
            label[i] = id; stack.Push(i);
            while (stack.Count > 0)
            {
                int p = stack.Pop(); size++;
                int x = p % w, y = p / w;
                if (x > 0 && m[p - 1] && label[p - 1] == 0) { label[p - 1] = id; stack.Push(p - 1); }
                if (x < w - 1 && m[p + 1] && label[p + 1] == 0) { label[p + 1] = id; stack.Push(p + 1); }
                if (y > 0 && m[p - w] && label[p - w] == 0) { label[p - w] = id; stack.Push(p - w); }
                if (y < h - 1 && m[p + w] && label[p + w] == 0) { label[p + w] = id; stack.Push(p + w); }
            }
            pieces.Add((id, size));
        }
        if (pieces.Count == 0) return new();
        int biggest = pieces.Max(p => p.Size);
        // specks would only clutter the cut
        int min = Math.Max(24, Math.Max(biggest / 40, w * h / 4000));
        var outs = new List<float[][]>();
        foreach (var (id, size) in pieces.Where(p => p.Size >= min).OrderByDescending(p => p.Size).Take(12))
        {
            var loop = Trace(label, id, w, h);
            if (loop.Count < 3) continue;
            var simple = Simplify(loop, 1.1);
            if (simple.Count < 3) continue;
            outs.Add(simple.Select(p => new[] { (float)Math.Round(Math.Clamp(p.X / w, 0, 1), 4), (float)Math.Round(Math.Clamp(p.Y / h, 0, 1), 4) }).ToArray());
        }
        return outs;
    }

    /// <summary>Walks the pixel-corner boundary of one piece and returns its outer loop (holes are left filled).</summary>
    private static List<PointF> Trace(int[] label, int id, int w, int h)
    {
        bool In(int x, int y) => x >= 0 && y >= 0 && x < w && y < h && label[y * w + x] == id;
        // directed boundary edges between corners, inside on the right: corner index = y*(w+1)+x
        var edges = new Dictionary<int, List<int>>();
        void Add(int ax, int ay, int bx, int by)
        {
            int a = ay * (w + 1) + ax, b = by * (w + 1) + bx;
            if (!edges.TryGetValue(a, out var l)) edges[a] = l = new List<int>(1);
            l.Add(b);
        }
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                if (label[y * w + x] != id) continue;
                if (!In(x, y - 1)) Add(x, y, x + 1, y);          // top: left -> right
                if (!In(x + 1, y)) Add(x + 1, y, x + 1, y + 1);  // right: down
                if (!In(x, y + 1)) Add(x + 1, y + 1, x, y + 1);  // bottom: right -> left
                if (!In(x - 1, y)) Add(x, y + 1, x, y);          // left: up
            }
        List<PointF> best = new();
        double bestArea = 0;
        while (edges.Count > 0)
        {
            var startKey = edges.Keys.First();
            var loop = new List<PointF>();
            int cur = startKey, prev = -1, guard = 0;
            while (guard++ < 4_000_000)
            {
                if (!edges.TryGetValue(cur, out var outs) || outs.Count == 0) break;
                int pick = 0;
                if (outs.Count > 1 && prev >= 0)
                {
                    // two ways out of a corner (pieces touching by a corner): turn right to stay on this side
                    int cx = cur % (w + 1), cy = cur / (w + 1), px = prev % (w + 1), py = prev / (w + 1);
                    int dx = cx - px, dy = cy - py;
                    for (int i = 0; i < outs.Count; i++)
                    {
                        int nx = outs[i] % (w + 1) - cx, ny = outs[i] / (w + 1) - cy;
                        if (dx * ny - dy * nx > 0) { pick = i; break; }
                    }
                }
                int nxt = outs[pick];
                outs.RemoveAt(pick);
                if (outs.Count == 0) edges.Remove(cur);
                loop.Add(new PointF(cur % (w + 1), cur / (w + 1)));
                prev = cur; cur = nxt;
                if (cur == startKey) break;
            }
            double area = 0;
            for (int i = 0; i < loop.Count; i++) { var a = loop[i]; var b = loop[(i + 1) % loop.Count]; area += a.X * b.Y - b.X * a.Y; }
            area = Math.Abs(area) / 2;
            if (area > bestArea) { bestArea = area; best = loop; }
        }
        return best;
    }

    private static List<PointF> Simplify(List<PointF> pts, double eps)
    {
        int n = pts.Count;
        if (n < 4) return pts;
        // split the closed loop at its farthest point from the start, so both halves are open polylines
        int far = 0; double fd = -1;
        for (int i = 1; i < n; i++) { double d = Dist2(pts[0], pts[i]); if (d > fd) { fd = d; far = i; } }
        var keep = new bool[n]; keep[0] = keep[far] = true;
        Rdp(pts, 0, far, eps, keep);
        Rdp(pts, far, n, eps, keep);
        var outp = new List<PointF>();
        for (int i = 0; i < n; i++) if (keep[i]) outp.Add(pts[i]);
        return outp;
    }

    private static void Rdp(List<PointF> p, int i0, int i1, double eps, bool[] keep)
    {
        var a = p[i0]; var b = p[i1 % p.Count];
        double dx = b.X - a.X, dy = b.Y - a.Y, len = Math.Sqrt(dx * dx + dy * dy);
        double md = 0; int mi = -1;
        for (int i = i0 + 1; i < i1; i++)
        {
            double d = len < 1e-6 ? Math.Sqrt(Dist2(p[i], a)) : Math.Abs((p[i].X - a.X) * dy - (p[i].Y - a.Y) * dx) / len;
            if (d > md) { md = d; mi = i; }
        }
        if (md > eps && mi > 0) { keep[mi] = true; Rdp(p, i0, mi, eps, keep); Rdp(p, mi, i1, eps, keep); }
    }

    private static double Dist2(PointF a, PointF b) => (a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y);

    // The model holds ~200 MB once loaded: let it go a while after the last cut.
    private static void ScheduleRelease()
    {
        _release?.Dispose();
        _release = new Timer(_ =>
        {
            if (!Gate.Wait(0)) { ScheduleRelease(); return; }
            try { _enc?.Dispose(); _dec?.Dispose(); _enc = _dec = null; _emb = null; }
            finally { Gate.Release(); }
        }, null, TimeSpan.FromMinutes(5), Timeout.InfiniteTimeSpan);
    }
}
