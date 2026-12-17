using System.Globalization;

namespace Hikari.Core;

/// <summary>French or English for the few texts drawn by Windows itself (tray menu, file dialogs, message boxes).</summary>
internal static class Lang
{
    /// <summary>"auto", "fr" or "en" (the setting of the library window).</summary>
    public static string Setting { get; set; } = "auto";

    public static bool En => Setting == "en" || (Setting != "fr" && CultureInfo.CurrentUICulture.TwoLetterISOLanguageName != "fr");

    public static string T(string fr, string en) => En ? en : fr;
}
