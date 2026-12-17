using System;
using System.Windows.Forms;

namespace Hikari.Core;

/// <summary>Shortcuts that work from anywhere in Windows: Ctrl+Alt+→ next wallpaper, Ctrl+Alt+Space pause, Ctrl+Alt+F favourite.
/// A shortcut another program already took is skipped without error.</summary>
public sealed class Hotkeys : NativeWindow, IDisposable
{
    private const int WM_HOTKEY = 0x0312, MOD_ALT = 0x1, MOD_CONTROL = 0x2, MOD_NOREPEAT = 0x4000;
    private readonly Action<string> _on;
    private bool _registered;

    public Hotkeys(Action<string> on)
    {
        _on = on;
        CreateHandle(new CreateParams { Parent = new IntPtr(-3) }); // message-only window
    }

    private static readonly (int Id, Keys Key, string Action)[] Map =
    {
        (1, Keys.Right, "next"),
        (2, Keys.Space, "pause"),
        (3, Keys.F, "fav"),
    };

    public void Enable(bool on)
    {
        if (on == _registered) return;
        foreach (var m in Map)
        {
            if (on) Native.RegisterHotKey(Handle, m.Id, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, (uint)m.Key);
            else Native.UnregisterHotKey(Handle, m.Id);
        }
        _registered = on;
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WM_HOTKEY)
        {
            int id = m.WParam.ToInt32();
            foreach (var k in Map) if (k.Id == id) { try { _on(k.Action); } catch (Exception e) { Paths.Log("Hotkey: " + e.Message); } }
            return;
        }
        base.WndProc(ref m);
    }

    public void Dispose()
    {
        Enable(false);
        DestroyHandle();
    }
}
