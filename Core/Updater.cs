using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Threading;

namespace Hikari.Core;

public sealed class UpdateInfo
{
    public string Version { get; set; } = "";
    public string Notes { get; set; } = "";
    public string Page { get; set; } = "";
    public string Url { get; set; } = "";
    public long Size { get; set; }
    /// <summary>"sha256:…" as published by GitHub for the release asset, when available.</summary>
    public string? Digest { get; set; }
}

/// <summary>
/// Checks the GitHub releases of Hikari, downloads the new build and swaps it in place:
/// a small script waits for this process to exit, copies the new files over the install folder and relaunches.
/// User data lives in %APPDATA% / %LOCALAPPDATA%, so it is never touched.
/// </summary>
public sealed class Updater
{
    public const string Repo = "kirawssss/Hikari";
    private const string AssetSuffix = "-win-x64.zip";
    // GitHub allows 60 anonymous API calls an hour per address: hourly checks plus one when the window opens stay far below.
    private static readonly TimeSpan CheckEvery = TimeSpan.FromMinutes(55);

    private static readonly HttpClient Http = CreateHttp();
    private static HttpClient CreateHttp()
    {
        var h = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Hikari-Updater/" + CurrentVersion);
        h.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
        return h;
    }

    public static string CurrentVersion => typeof(Updater).Assembly.GetName().Version?.ToString(3) ?? "0.0.0";

    private readonly Func<AppSettings> _settings;
    private readonly Dispatcher _ui = Dispatcher.CurrentDispatcher;
    private readonly DispatcherTimer _timer;
    private static string WorkDir => Path.Combine(Paths.Local, "update");
    private static string StateFile => Path.Combine(Paths.Local, "update.json");

    public UpdateInfo? Available { get; private set; }
    /// <summary>idle | checking | downloading | installing | error</summary>
    public string Status { get; private set; } = "idle";
    public double Progress { get; private set; }
    public string? Error { get; private set; }
    /// <summary>Set when this launch follows an update: "ok" or "failed".</summary>
    public string? JustUpdated { get; set; }

    /// <summary>Raised (on the UI thread) whenever Available / Status / Progress change.</summary>
    public event Action? Changed;
    /// <summary>Raised (on the UI thread) once the new files are ready: the app must quit so they can be swapped in.</summary>
    public event Action? RestartRequested;

    private sealed class State { public DateTime LastCheck { get; set; } public DateTime LastAttempt { get; set; } }
    private static readonly TimeSpan RetryAfterFailure = TimeSpan.FromMinutes(10);

    public Updater(Func<AppSettings> settings)
    {
        _settings = settings;
        _timer = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(30) };
        _timer.Tick += async (_, _) =>
        {
            _timer.Interval = TimeSpan.FromHours(1);
            if (!_settings().AutoUpdate) return;
            var st = Json.Load(StateFile, () => new State());
            if (DateTime.UtcNow - st.LastCheck < CheckEvery || DateTime.UtcNow - st.LastAttempt < RetryAfterFailure) return;
            await CheckAsync();
        };
    }

    /// <summary>Checks now unless a check already ran in the last few minutes (used when the window opens).</summary>
    public void CheckIfStale(TimeSpan age)
    {
        if (!_settings().AutoUpdate || Status != "idle" && Status != "error") return;
        var st = Json.Load(StateFile, () => new State());
        // offline or refused by GitHub: do not ask again at every window opening
        if (DateTime.UtcNow - st.LastCheck >= age && DateTime.UtcNow - st.LastAttempt >= RetryAfterFailure) _ = CheckAsync();
    }

    public void Start()
    {
        CleanWorkDir();
        _timer.Start();
    }

    public object Snapshot() => new
    {
        current = CurrentVersion,
        available = Available == null ? null : new { version = Available.Version, notes = Available.Notes, page = Available.Page, size = Available.Size },
        status = Status, progress = Progress, error = Error, justUpdated = JustUpdated,
        repo = Repo,
    };

    private void Raise() => _ui.InvokeAsync(() => Changed?.Invoke());

    private static Version Parse(string v)
    {
        v = v.Trim().TrimStart('v', 'V');
        var dash = v.IndexOf('-');
        if (dash > 0) v = v[..dash];
        return System.Version.TryParse(v, out var r) ? r : new Version(0, 0);
    }

    private static int Compare(string a, string b)
    {
        Version x = Parse(a), y = Parse(b);
        return new Version(x.Major, x.Minor, Math.Max(0, x.Build)).CompareTo(new Version(y.Major, y.Minor, Math.Max(0, y.Build)));
    }

    /// <summary>Asks GitHub for the latest release. Returns the update, or null when Hikari is up to date.</summary>
    public async Task<UpdateInfo?> CheckAsync()
    {
        if (Status is "downloading" or "installing") return Available;
        Status = "checking"; Error = null; Raise();
        var state = Json.Load(StateFile, () => new State());
        state.LastAttempt = DateTime.UtcNow;
        Json.Save(StateFile, state);
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20));
            using var res = await Http.GetAsync($"https://api.github.com/repos/{Repo}/releases/latest", cts.Token);
            if ((int)res.StatusCode == 404) { Available = null; return null; } // no release yet
            res.EnsureSuccessStatusCode();
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(cts.Token));
            var r = doc.RootElement;
            state.LastCheck = DateTime.UtcNow;
            Json.Save(StateFile, state);

            var tag = r.GetProperty("tag_name").GetString() ?? "";
            if (Compare(tag, CurrentVersion) <= 0) { Available = null; return null; }

            var asset = r.GetProperty("assets").EnumerateArray()
                .FirstOrDefault(x => (x.GetProperty("name").GetString() ?? "").EndsWith(AssetSuffix, StringComparison.OrdinalIgnoreCase));
            if (asset.ValueKind != JsonValueKind.Object) { Available = null; return null; } // release without a Windows build
            Available = new UpdateInfo
            {
                Version = tag.TrimStart('v', 'V'),
                Notes = r.TryGetProperty("body", out var b) ? b.GetString() ?? "" : "",
                Page = r.GetProperty("html_url").GetString() ?? $"https://github.com/{Repo}/releases",
                Url = asset.GetProperty("browser_download_url").GetString() ?? "",
                Size = asset.TryGetProperty("size", out var sz) ? sz.GetInt64() : 0,
                Digest = asset.TryGetProperty("digest", out var dg) && dg.ValueKind == JsonValueKind.String ? dg.GetString() : null,
            };
            return Available;
        }
        catch (Exception e)
        {
            Paths.Log("Update check: " + e.Message);
            Error = "Impossible de joindre GitHub (hors ligne ?)";
            return Available;
        }
        finally
        {
            if (Status == "checking") Status = "idle";
            Raise();
        }
    }

    /// <summary>Downloads and verifies the update, starts the swap script, then asks the app to quit.</summary>
    public async Task InstallAsync()
    {
        var u = Available ?? throw new InvalidOperationException("Aucune mise à jour disponible.");
        if (Status is "downloading" or "installing") return;
        var dst = AppContext.BaseDirectory.TrimEnd('\\', '/');
        if (!CanWrite(dst))
        {
            WebSetup.OpenExternal(u.Page);
            throw new InvalidOperationException("Hikari est installé dans un dossier protégé : télécharge la mise à jour depuis la page qui vient de s'ouvrir.");
        }

        Status = "downloading"; Progress = 0; Error = null; Raise();
        try
        {
            CleanWorkDir();
            Directory.CreateDirectory(WorkDir);
            var zip = Path.Combine(WorkDir, "package.zip");
            await DownloadAsync(u, zip);

            Status = "installing"; Raise();
            var src = await Task.Run(() => Extract(zip, u));
            StartSwapScript(src, dst);
            // let the UI show "restarting" for a moment before quitting
            _ = _ui.InvokeAsync(async () => { await Task.Delay(900); RestartRequested?.Invoke(); });
        }
        catch (Exception e)
        {
            Paths.Log("Update install: " + e);
            Status = "error";
            Error = e is InvalidOperationException ? e.Message : "La mise à jour a échoué : " + e.Message;
            Raise();
            throw new InvalidOperationException(Error);
        }
    }

    private async Task DownloadAsync(UpdateInfo u, string path)
    {
        using var res = await Http.GetAsync(u.Url, HttpCompletionOption.ResponseHeadersRead);
        res.EnsureSuccessStatusCode();
        long total = res.Content.Headers.ContentLength ?? u.Size, done = 0;
        using var sha = SHA256.Create();
        await using (var input = await res.Content.ReadAsStreamAsync())
        await using (var output = File.Create(path))
        {
            var buf = new byte[81920];
            int n; long lastTick = 0;
            while ((n = await input.ReadAsync(buf)) > 0)
            {
                await output.WriteAsync(buf.AsMemory(0, n));
                sha.TransformBlock(buf, 0, n, null, 0);
                done += n;
                if (total > 0 && Environment.TickCount64 - lastTick > 150)
                {
                    lastTick = Environment.TickCount64;
                    Progress = Math.Min(1, done / (double)total);
                    Raise();
                }
            }
        }
        sha.TransformFinalBlock(Array.Empty<byte>(), 0, 0);
        Progress = 1; Raise();

        if (u.Digest is { } d && d.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase))
        {
            var got = Convert.ToHexString(sha.Hash!);
            if (!got.Equals(d[7..], StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Le fichier téléchargé est corrompu (empreinte différente). Réessaie plus tard.");
        }
    }

    /// <summary>Unzips the package and returns the folder that holds Hikari.exe, after checking it is the expected version.</summary>
    private static string Extract(string zip, UpdateInfo u)
    {
        var dir = Path.Combine(WorkDir, "files");
        ZipFile.ExtractToDirectory(zip, dir, overwriteFiles: true);
        var exe = Directory.EnumerateFiles(dir, "Hikari.exe", SearchOption.AllDirectories)
            .OrderBy(p => p.Length).FirstOrDefault()
            ?? throw new InvalidOperationException("Le paquet de mise à jour ne contient pas Hikari.exe.");
        var root = Path.GetDirectoryName(exe)!;
        var dll = Path.Combine(root, "Hikari.dll");
        var ver = FileVersionInfo.GetVersionInfo(File.Exists(dll) ? dll : exe).FileVersion ?? "";
        if (Compare(ver, u.Version) != 0)
            throw new InvalidOperationException($"Le paquet contient la version {ver} au lieu de {u.Version}.");
        if (!File.Exists(Path.Combine(root, "wwwroot", "ui", "index.html")))
            throw new InvalidOperationException("Le paquet de mise à jour est incomplet.");
        return root;
    }

    private static void StartSwapScript(string src, string dst)
    {
        var exe = Path.Combine(dst, "Hikari.exe");
        var log = Paths.LogFile;
        var script = Path.Combine(WorkDir, "apply.ps1");
        File.WriteAllText(script, """
            param([int]$ProcId, [string]$Src, [string]$Dst, [string]$Exe, [string]$Log)
            try { Wait-Process -Id $ProcId -Timeout 60 -ErrorAction Stop } catch { }
            Start-Sleep -Milliseconds 800
            $code = 99
            for ($i = 0; $i -lt 10; $i++) {
              & robocopy $Src $Dst /E /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
              $code = $LASTEXITCODE
              if ($code -lt 8) { break }
              Start-Sleep -Seconds 2
            }
            $ok = $code -lt 8
            Add-Content -Path $Log -Value ("{0} Update swap: robocopy={1} ok={2}" -f (Get-Date -Format s), $code, $ok)
            if ($ok) { Start-Process -FilePath $Exe -ArgumentList '--updated' } else { Start-Process -FilePath $Exe -ArgumentList '--update-failed' }
            """, new UTF8Encoding(true));

        var psi = new ProcessStartInfo
        {
            FileName = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe"),
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden,
        };
        foreach (var a in new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", script,
                     "-ProcId", Environment.ProcessId.ToString(), "-Src", src, "-Dst", dst, "-Exe", exe, "-Log", log })
            psi.ArgumentList.Add(a);
        Process.Start(psi);
    }

    private static bool CanWrite(string dir)
    {
        try
        {
            var probe = Path.Combine(dir, ".hikari-write-test");
            File.WriteAllText(probe, "");
            File.Delete(probe);
            return true;
        }
        catch { return false; }
    }

    private static void CleanWorkDir()
    {
        try { if (Directory.Exists(WorkDir)) Directory.Delete(WorkDir, true); } catch { }
    }
}
