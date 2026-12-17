using System;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace Hikari.Core;

/// <summary>Captures what the PC is playing (WASAPI loopback) and turns it into 48 smoothed log-spaced bands.</summary>
public sealed class AudioAnalyzer : IDisposable
{
    public const int Bands = 48;
    private const int FftSize = 2048;

    private WasapiLoopbackCapture? _capture;
    private readonly float[] _ring = new float[FftSize];
    private int _ringPos;
    private readonly float[] _window = new float[FftSize];
    private readonly float[] _re = new float[FftSize];
    private readonly float[] _im = new float[FftSize];
    private readonly float[] _bands = new float[Bands];
    private readonly float[] _smooth = new float[Bands];
    private readonly object _lock = new();
    private float _peak = 0.05f;
    private int _channels = 2;
    private int _sampleRate = 48000;

    public bool Running => _capture != null;
    // the capture follows the default output device: a headset plugged in or a device switch moves it there
    private MMDeviceEnumerator? _enum;
    private string? _deviceId;
    private volatile bool _stopped;
    private int _watch;

    public AudioAnalyzer()
    {
        for (int i = 0; i < FftSize; i++) _window[i] = 0.5f * (1 - MathF.Cos(2 * MathF.PI * i / (FftSize - 1)));
    }

    public void Start()
    {
        if (_capture != null) return;
        try
        {
            _enum ??= new MMDeviceEnumerator();
            using (var dev = _enum.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia)) _deviceId = dev.ID;
            _stopped = false;
            _capture = new WasapiLoopbackCapture();
            _channels = _capture.WaveFormat.Channels;
            _sampleRate = _capture.WaveFormat.SampleRate;
            _capture.DataAvailable += OnData;
            _capture.RecordingStopped += (_, _) => _stopped = true; // device unplugged or reset
            _capture.StartRecording();
        }
        catch (Exception e)
        {
            Paths.Log("Audio start: " + e.Message);
            _capture?.Dispose();
            _capture = null;
        }
    }

    public void Stop()
    {
        if (_capture == null) return;
        try { _capture.DataAvailable -= OnData; _capture.StopRecording(); _capture.Dispose(); } catch { }
        _capture = null;
        lock (_lock) { Array.Clear(_smooth); Array.Clear(_ring); }
    }

    private void OnData(object? sender, WaveInEventArgs e)
    {
        var fmt = _capture?.WaveFormat;
        if (fmt == null || fmt.Encoding != WaveFormatEncoding.IeeeFloat && fmt.BitsPerSample != 32) return;
        int frames = e.BytesRecorded / 4 / _channels;
        lock (_lock)
        {
            for (int f = 0; f < frames; f++)
            {
                float sum = 0;
                for (int c = 0; c < _channels; c++) sum += BitConverter.ToSingle(e.Buffer, (f * _channels + c) * 4);
                _ring[_ringPos] = sum / _channels;
                _ringPos = (_ringPos + 1) % FftSize;
            }
        }
    }

    /// <summary>Compute the current spectrum. Call at the UI rate (~30 Hz).</summary>
    /// <summary>Restarts the capture on the new device when the default output changed or the old one went away.</summary>
    private void Watch()
    {
        if (_capture == null || ++_watch % 30 != 0 && !_stopped) return;
        string? now = null;
        try { using var d = _enum!.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia); now = d.ID; } catch { }
        if (!_stopped && (now == null || now == _deviceId)) return;
        Paths.Log("Audio: output changed, capture restarted");
        Stop();
        Start();
    }

    public (float[] bands, float bass, float mid, float high) Sample()
    {
        Watch();
        lock (_lock)
        {
            for (int i = 0; i < FftSize; i++)
            {
                _re[i] = _ring[(_ringPos + i) % FftSize] * _window[i];
                _im[i] = 0;
            }
        }
        Fft(_re, _im);

        float nyquist = _sampleRate / 2f;
        float minF = 30, maxF = 16000;
        float framePeak = 0;
        for (int b = 0; b < Bands; b++)
        {
            float f0 = minF * MathF.Pow(maxF / minF, b / (float)Bands);
            float f1 = minF * MathF.Pow(maxF / minF, (b + 1) / (float)Bands);
            int i0 = Math.Max(1, (int)(f0 / nyquist * (FftSize / 2)));
            int i1 = Math.Max(i0 + 1, (int)(f1 / nyquist * (FftSize / 2)));
            float m = 0;
            for (int i = i0; i < i1 && i < FftSize / 2; i++)
                m = MathF.Max(m, MathF.Sqrt(_re[i] * _re[i] + _im[i] * _im[i]));
            m *= 1f + b * 0.06f; // tilt: highs are naturally quieter
            _bands[b] = m;
            framePeak = MathF.Max(framePeak, m);
        }
        // Automatic gain: follow the loudest band, decay slowly.
        _peak = MathF.Max(framePeak, _peak * 0.995f);
        _peak = MathF.Max(_peak, 0.02f);

        var outBands = new float[Bands];
        for (int b = 0; b < Bands; b++)
        {
            float v = MathF.Min(1f, _bands[b] / _peak);
            _smooth[b] = v > _smooth[b] ? _smooth[b] + (v - _smooth[b]) * 0.6f : _smooth[b] * 0.82f;
            outBands[b] = MathF.Round(_smooth[b], 3);
        }
        float bass = Avg(outBands, 0, 8), mid = Avg(outBands, 8, 28), high = Avg(outBands, 28, Bands);
        return (outBands, bass, mid, high);
    }

    private static float Avg(float[] a, int from, int to) { float s = 0; for (int i = from; i < to; i++) s += a[i]; return MathF.Round(s / (to - from), 3); }

    private static void Fft(float[] re, float[] im)
    {
        int n = re.Length;
        for (int i = 1, j = 0; i < n; i++)
        {
            int bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) { (re[i], re[j]) = (re[j], re[i]); (im[i], im[j]) = (im[j], im[i]); }
        }
        for (int len = 2; len <= n; len <<= 1)
        {
            float ang = -2 * MathF.PI / len;
            float wr = MathF.Cos(ang), wi = MathF.Sin(ang);
            for (int i = 0; i < n; i += len)
            {
                float cr = 1, ci = 0;
                for (int k = 0; k < len / 2; k++)
                {
                    int a = i + k, b = a + len / 2;
                    float tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
                    re[b] = re[a] - tr; im[b] = im[a] - ti;
                    re[a] += tr; im[a] += ti;
                    float ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
                }
            }
        }
    }

    public void Dispose() { Stop(); try { _enum?.Dispose(); } catch { } }
}
