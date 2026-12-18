using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Hikari.Core;
using Hikari.UI;
using Forms = System.Windows.Forms;

namespace Hikari;

public sealed class App : Application
{
    public static ImageSource? IconImage { get; private set; }

    private Mutex? _mutex;
    private EventWaitHandle? _showSignal;
    private WallpaperManager? _mgr;
    private Forms.NotifyIcon? _tray;
    private Forms.ToolStripMenuItem? _pauseItem, _updateItem, _muteItem;
    private MainWindow? _window;

    [STAThread]
    public static void Main(string[] args)
    {
        Forms.Application.EnableVisualStyles();
        Forms.Application.SetHighDpiMode(Forms.HighDpiMode.PerMonitorV2);
        // WPF only draws a plain frame around the web view (which renders in its own GPU process):
        // without this it would load the graphics driver into Hikari for nothing (~100 MB with NVIDIA).
        System.Windows.Media.RenderOptions.ProcessRenderMode = System.Windows.Interop.RenderMode.SoftwareOnly;
        var app = new App();
        app.Run();
    }

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        ShutdownMode = ShutdownMode.OnExplicitShutdown;

        _mutex = new Mutex(true, "Hikari.SingleInstance.v1", out bool first);
        _showSignal = new EventWaitHandle(false, EventResetMode.AutoReset, "Hikari.Show.v1");
        if (!first)
        {
            _showSignal.Set();
            Shutdown();
            return;
        }

        DispatcherUnhandledException += (_, ex) => { Paths.Log("Unhandled: " + ex.Exception); ex.Handled = true; };
        AppDomain.CurrentDomain.UnhandledException += (_, ex) => Paths.Log("Fatal: " + ex.ExceptionObject);

        LoadIcon();
        var library = new Library();
        _mgr = new WallpaperManager(library);
        Lang.Setting = _mgr.Settings.Language ?? "auto";
        _mgr.StateChanged += UpdateTray;
        _mgr.Notice += text => Dispatcher.InvokeAsync(() => _tray?.ShowBalloonTip(2500, "Hikari", text, Forms.ToolTipIcon.None));
        _mgr.OpenUiRequested += () => Dispatcher.InvokeAsync(ShowWindow);
        if (e.Args.Contains("--updated")) _mgr.Updater.JustUpdated = "ok";
        else if (e.Args.Contains("--update-failed")) _mgr.Updater.JustUpdated = "failed";
        _mgr.Updater.Changed += OnUpdateChanged;
        _mgr.Updater.RestartRequested += Quit;
        _mgr.BrowserLost += () => Dispatcher.InvokeAsync(RestartAfterCrash);
        CreateTray();

        // Another launch asks us to show the window.
        var t = new Thread(() =>
        {
            while (_showSignal.WaitOne())
                Dispatcher.InvokeAsync(ShowWindow);
        }) { IsBackground = true };
        t.Start();

        try
        {
            await _mgr.StartAsync();
        }
        catch (Exception ex)
        {
            Paths.Log("Start: " + ex);
            MessageBox.Show(Lang.T("Hikari n'a pas pu démarrer le moteur de rendu (WebView2).", "Hikari could not start its rendering engine (WebView2).") + "\n\n" + ex.Message, "Hikari", MessageBoxButton.OK, MessageBoxImage.Error);
        }

        if (!e.Args.Contains("--background")) ShowWindow();
        _ = System.Threading.Tasks.Task.Run(Hikari.Core.Startup.EnsureShortcut);
        _rivalTimer = new Timer(_ => CheckRivals(), null, 8000, 30000);
        if (e.Args.Contains("--check-update")) _ = _mgr.Updater.CheckAsync();
    }

    private void LoadIcon()
    {
        var path = Path.Combine(AppContext.BaseDirectory, "wwwroot", "icon.ico");
        if (!File.Exists(path)) return;
        try
        {
            var img = new BitmapImage();
            img.BeginInit();
            img.UriSource = new Uri(path);
            img.CacheOption = BitmapCacheOption.OnLoad;
            img.EndInit();
            img.Freeze();
            IconImage = img;
        }
        catch { }
    }

    private void CreateTray()
    {
        var iconPath = Path.Combine(AppContext.BaseDirectory, "wwwroot", "icon.ico");
        _tray = new Forms.NotifyIcon
        {
            Text = "Hikari",
            Icon = File.Exists(iconPath) ? new System.Drawing.Icon(iconPath, 32, 32) : System.Drawing.SystemIcons.Application,
            Visible = true,
        };
        var menu = new Forms.ContextMenuStrip { ShowImageMargin = false, RenderMode = Forms.ToolStripRenderMode.System };
        menu.Items.Add(Lang.T("Ouvrir Hikari", "Open Hikari"), null, (_, _) => ShowWindow());
        _pauseItem = new Forms.ToolStripMenuItem(Lang.T("Mettre en pause", "Pause"), null, (_, _) => _mgr!.SetManualPause(!_mgr.ManualPause));
        menu.Items.Add(_pauseItem);
        menu.Items.Add(Lang.T("Fond suivant", "Next wallpaper"), null, (_, _) => _mgr!.Next());
        _muteItem = new Forms.ToolStripMenuItem(Lang.T("Couper le son des fonds", "Mute wallpapers"), null, (_, _) => _mgr!.SetMuteAll(!_mgr.Settings.MuteAll));
        menu.Items.Add(_muteItem);
        menu.Items.Add(Lang.T("Éditer les widgets sur cet écran", "Edit widgets on this screen"), null, (_, _) => _ = _mgr!.BeginDesktopEditAsync(null));
        // works even when the window cannot show anything
        _updateItem = new Forms.ToolStripMenuItem("", null, async (_, _) =>
        {
            try { await _mgr!.Updater.InstallAsync(); }
            catch (Exception ex) { _tray?.ShowBalloonTip(6000, "Hikari", ex.Message, Forms.ToolTipIcon.Error); }
        }) { Visible = false, Font = new System.Drawing.Font(menu.Font, System.Drawing.FontStyle.Bold) };
        menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add(_updateItem);
        menu.Items.Add(Lang.T("Quitter", "Quit"), null, (_, _) => Quit());
        menu.Opening += (_, _) => UpdateTray();
        _tray.ContextMenuStrip = menu;
        _tray.MouseClick += (_, ev) => { if (ev.Button == Forms.MouseButtons.Left) ShowWindow(); };
        _tray.BalloonTipClicked += (_, _) => ShowWindow();
    }

    private string? _notifiedVersion;

    /// <summary>Tells the user once per version, with a tray notification, that an update is ready to install.</summary>
    private void OnUpdateChanged()
    {
        UpdateTray();
        var u = _mgr?.Updater.Available;
        if (u == null || _tray == null || u.Version == _notifiedVersion) return;
        _notifiedVersion = u.Version;
        if (_window != null) return; // the open window shows its own banner
        _tray.ShowBalloonTip(8000, Lang.T("Mise à jour disponible", "Update available"), Lang.T($"Hikari {u.Version} est disponible. Clique ici pour voir les nouveautés et l'installer.", $"Hikari {u.Version} is available. Click here to see what's new and install it."), Forms.ToolTipIcon.Info);
    }

    private void UpdateTray()
    {
        if (_pauseItem != null && _mgr != null)
            _pauseItem.Text = _mgr.ManualPause ? Lang.T("Reprendre", "Resume") : Lang.T("Mettre en pause", "Pause");
        if (_muteItem != null && _mgr != null) _muteItem.Checked = _mgr.Settings.MuteAll;
        if (_updateItem != null && _mgr != null)
        {
            var u = _mgr.Updater;
            _updateItem.Visible = u.Available != null;
            bool busy = u.Status is "downloading" or "installing";
            _updateItem.Enabled = !busy;
            _updateItem.Text = u.Available == null ? "" : busy
                ? Lang.T($"Mise à jour {u.Available.Version} en cours…", $"Updating to {u.Available.Version}…")
                : Lang.T($"Installer la mise à jour {u.Available.Version}", $"Install update {u.Available.Version}");
        }
    }

    private void ShowWindow()
    {
        if (_mgr == null) return;
        if (_window == null)
        {
            _window = new MainWindow(_mgr);
            _window.Closed += (_, _) =>
            {
                _window = null;
                // Hand the memory used by the library page back to the system.
                GC.Collect();
                GC.WaitForPendingFinalizers();
            };
            _window.Show();
        }
        if (_window.WindowState == WindowState.Minimized) _window.WindowState = WindowState.Normal;
        _window.Activate();
        _window.Topmost = true; _window.Topmost = false;
        _window.Focus();
    }

    private Timer? _rivalTimer;
    private string? _rivalShown;
    private static readonly (string Process, string Name)[] Rivals =
    {
        ("wallpaper64", "Wallpaper Engine"), ("wallpaper32", "Wallpaper Engine"),
        ("Lively", "Lively Wallpaper"), ("livelywpf", "Lively Wallpaper"),
    };

    /// <summary>Another animated-wallpaper app fights Hikari for the layer behind the desktop icons,
    /// which can freeze the display. Warns once each time one is started (runs on a timer thread).</summary>
    private void CheckRivals()
    {
        string? found = null;
        foreach (var (proc, name) in Rivals)
        {
            var ps = System.Diagnostics.Process.GetProcessesByName(proc);
            foreach (var p in ps) p.Dispose();
            if (ps.Length > 0) { found = name; break; }
        }
        if (found == _rivalShown) return;
        _rivalShown = found;
        if (found == null) return;
        Paths.Log($"Rival wallpaper app running: {found}");
        Dispatcher.InvokeAsync(() => _tray?.ShowBalloonTip(10000,
            Lang.T($"{found} est ouvert", $"{found} is running"),
            Lang.T($"{found} et Hikari se disputent le bureau, ce qui peut figer ton fond d'écran. Ferme l'un des deux.",
                   $"{found} and Hikari fight over the desktop, which can freeze your wallpaper. Close one of them."),
            Forms.ToolTipIcon.Warning));
    }

    private bool _restarting;
    /// <summary>The browser engine died (driver crash, killed process…): start a fresh Hikari instead of showing black screens.
    /// Only once per run, and not right after start, so a broken setup cannot loop.</summary>
    private void RestartAfterCrash()
    {
        if (_restarting || Environment.TickCount64 - _startedAt < 60000) return;
        _restarting = true;
        var exe = Environment.ProcessPath;
        Quit();
        if (exe != null) try { System.Diagnostics.Process.Start(exe, "--background"); } catch (Exception e) { Paths.Log("Restart: " + e.Message); }
    }
    private readonly long _startedAt = Environment.TickCount64;

    private void Quit()
    {
        _window?.Close();
        _rivalTimer?.Dispose();
        if (_tray != null) { _tray.Visible = false; _tray.Dispose(); }
        _mgr?.Dispose();
        _mutex?.ReleaseMutex();
        Shutdown();
    }

    protected override void OnExit(ExitEventArgs e)
    {
        if (_tray != null) _tray.Visible = false;
        base.OnExit(e);
    }
}
