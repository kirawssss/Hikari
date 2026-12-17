using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;
using Hikari.Core;
using Microsoft.Web.WebView2.Wpf;

namespace Hikari.UI;

/// <summary>The library window. Created on demand and fully disposed on close, so it costs nothing while you play.</summary>
public sealed class MainWindow : Window
{
    private readonly WallpaperManager _mgr;
    private readonly WebView2 _web;
    private UiBridge? _bridge;
    private readonly System.Windows.Controls.Border _root;

    public MainWindow(WallpaperManager mgr)
    {
        _mgr = mgr;
        Title = "Hikari";
        Width = 1320; Height = 840; MinWidth = 960; MinHeight = 620;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.CanResize;
        Background = new SolidColorBrush(Color.FromRgb(10, 6, 20));
        if (App.IconImage != null) Icon = App.IconImage;
        WindowChrome.SetWindowChrome(this, new WindowChrome
        {
            CaptionHeight = 0, ResizeBorderThickness = new Thickness(6), GlassFrameThickness = new Thickness(0),
            CornerRadius = new CornerRadius(0), UseAeroCaptionButtons = false,
        });

        _web = new WebView2 { DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 10, 6, 20) };
        _root = new System.Windows.Controls.Border { Child = _web };
        Content = _root;

        SourceInitialized += (_, _) => StyleFrame();
        StateChanged += (_, _) => _root.BorderThickness = WindowState == WindowState.Maximized ? new Thickness(7) : new Thickness(0);
        Loaded += async (_, _) =>
        {
            var env = await WebSetup.Environment();
            await _web.EnsureCoreWebView2Async(env);
            WebSetup.Configure(_web.CoreWebView2, isUi: true);
            _bridge = new UiBridge(_web.CoreWebView2, _mgr, this);
            _web.CoreWebView2.Navigate($"https://{Paths.AppHost}/ui/index.html");
        };
        Closed += (_, _) =>
        {
            _bridge?.Dispose();
            _web.Dispose();
        };
    }

    private void StyleFrame()
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        int round = 2; // DWMWCP_ROUND
        Native.DwmSetWindowAttribute(hwnd, 33, ref round, sizeof(int));
        int border = 0x00_7A_3A_5B; // BGR: violet border
        Native.DwmSetWindowAttribute(hwnd, 34, ref border, sizeof(int));
        int dark = 1;
        Native.DwmSetWindowAttribute(hwnd, 20, ref dark, sizeof(int));
    }

    public void WindowAction(string action)
    {
        switch (action)
        {
            case "minimize": WindowState = WindowState.Minimized; break;
            case "maximize": WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized; break;
            case "close": Close(); break;
            case "drag":
                var hwnd = new WindowInteropHelper(this).Handle;
                Native.ReleaseCapture();
                Native.SendMessage(hwnd, Native.WM_NCLBUTTONDOWN, new IntPtr(Native.HTCAPTION), IntPtr.Zero);
                break;
        }
    }

    public List<string>? PickFiles()
    {
        var dlg = new Microsoft.Win32.OpenFileDialog
        {
            Title = Lang.T("Importer des fonds d'écran", "Import wallpapers"),
            Multiselect = true,
            Filter = "Fonds d'écran|*.mp4;*.webm;*.mov;*.m4v;*.mkv;*.gif;*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.avif;*.html;*.htm|Vidéos|*.mp4;*.webm;*.mov;*.m4v;*.mkv|Images|*.gif;*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.avif|Pages web|*.html;*.htm",
        };
        return dlg.ShowDialog(this) == true ? dlg.FileNames.ToList() : null;
    }

    public List<string>? PickFolder()
    {
        var dlg = new Microsoft.Win32.OpenFolderDialog { Title = Lang.T("Dossier d'un fond d'écran web (contenant index.html)", "Folder of a web wallpaper (containing index.html)"), Multiselect = true };
        return dlg.ShowDialog(this) == true ? dlg.FolderNames.ToList() : null;
    }
}
