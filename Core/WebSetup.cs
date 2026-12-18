using System;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace Hikari.Core;

internal static class WebSetup
{
    private static Task<CoreWebView2Environment>? _env;

    /// <summary>One shared browser process for the UI and every wallpaper surface.</summary>
    public static Task<CoreWebView2Environment> Environment()
    {
        return _env ??= CoreWebView2Environment.CreateAsync(null, Paths.WebView, new CoreWebView2EnvironmentOptions
        {
            // Surfaces sit behind the desktop icons: Chromium would otherwise think they are hidden and throttle them.
            AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required " +
                                         "--disable-features=CalculateNativeWinOcclusion,msSmartScreenProtection,msWebOOUI " +
                                         "--disable-background-timer-throttling --disable-renderer-backgrounding " +
                                         "--disable-backgrounding-occluded-windows --ignore-gpu-blocklist --enable-gpu-rasterization " +
                                         "--enable-zero-copy " +
                                         // Videos would otherwise sit in a separate hardware overlay that is only moved when the next
                                         // video frame arrives: a video that follows the mouse would jump every ~33 ms instead of
                                         // gliding like a photo. Drawing it with the rest of the page moves it on every frame.
                                         "--disable-direct-composition-video-overlays",
        });
    }

    public static void Configure(CoreWebView2 core, bool isUi)
    {
        core.SetVirtualHostNameToFolderMapping(Paths.AppHost, Paths.Web, CoreWebView2HostResourceAccessKind.Allow);
        core.SetVirtualHostNameToFolderMapping(Paths.MediaHost, Paths.Media, CoreWebView2HostResourceAccessKind.Allow);
        var s = core.Settings;
        s.AreDefaultContextMenusEnabled = false;
        s.AreDevToolsEnabled =
#if DEBUG
            true;
#else
            false;
#endif
        s.IsStatusBarEnabled = false;
        s.IsZoomControlEnabled = false;
        s.IsPinchZoomEnabled = false;
        s.AreBrowserAcceleratorKeysEnabled = isUi;
        s.IsSwipeNavigationEnabled = false;
        s.IsGeneralAutofillEnabled = false;
        s.IsPasswordAutosaveEnabled = false;
        core.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            if (isUi && Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) && (u.Scheme == "https" || u.Scheme == "http"))
                OpenExternal(e.Uri);
        };
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
    }

    public static void OpenExternal(string url)
    {
        try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
    }
}
