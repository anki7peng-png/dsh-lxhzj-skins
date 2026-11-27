# DSH window activation, based on dsh-notify-me's MIT-licensed approach.
param(
    [Parameter(Mandatory = $true)]
    [ValidateRange(1, 2147483647)]
    [int]$ProcessId
)

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class LuoxiaoheiWindowFocus
{
    private delegate bool EnumWindowCallback(IntPtr window, IntPtr state);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowCallback callback, IntPtr state);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr window, uint command);
    [DllImport("user32.dll")]
    private static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder name, int capacity);
    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")]
    private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    private static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extraInfo);

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }

    private const uint Owner = 4;
    private const int ExtendedStyle = -20;
    private const int ToolWindow = 0x80;
    private const int Restore = 9;
    private const byte AltKey = 0x12;
    private const uint KeyUp = 0x0002;

    private static IntPtr FindMainWindow(int processId)
    {
        IntPtr target = IntPtr.Zero;
        long largestArea = -1;
        var className = new StringBuilder(256);
        EnumWindows(delegate(IntPtr window, IntPtr state)
        {
            uint ownerPid;
            GetWindowThreadProcessId(window, out ownerPid);
            if (ownerPid != processId || !IsWindowVisible(window) ||
                GetWindow(window, Owner) != IntPtr.Zero ||
                (GetWindowLong(window, ExtendedStyle) & ToolWindow) != 0)
                return true;

            className.Clear();
            GetClassName(window, className, className.Capacity);
            if (className.ToString() != "Chrome_WidgetWin_1")
                return true;

            Rect bounds;
            if (!GetWindowRect(window, out bounds))
                return true;
            long area = (long)(bounds.Right - bounds.Left) * (bounds.Bottom - bounds.Top);
            if (area > largestArea)
            {
                target = window;
                largestArea = area;
            }
            return true;
        }, IntPtr.Zero);
        return target;
    }

    private static bool IsForeground(IntPtr window)
    {
        return GetForegroundWindow() == window && !IsIconic(window);
    }

    private static bool Activate(IntPtr window)
    {
        SetForegroundWindow(window);
        for (int attempt = 0; attempt < 8 && !IsForeground(window); attempt++)
            Thread.Sleep(25);
        return IsForeground(window);
    }

    public static bool Focus(int processId)
    {
        IntPtr window = FindMainWindow(processId);
        if (window == IntPtr.Zero)
            return false;
        if (IsForeground(window))
            return true;
        if (IsIconic(window))
        {
            ShowWindowAsync(window, Restore);
            Thread.Sleep(75);
        }
        if (IsForeground(window) || Activate(window))
            return true;

        // Release Windows' foreground lock if ordinary activation is refused.
        keybd_event(AltKey, 0, 0, UIntPtr.Zero);
        Thread.Sleep(15);
        keybd_event(AltKey, 0, KeyUp, UIntPtr.Zero);
        Thread.Sleep(15);
        return Activate(window);
    }
}
'@

if ([LuoxiaoheiWindowFocus]::Focus($ProcessId)) {
    [Console]::Out.WriteLine('FOCUSED=1')
} else {
    [Console]::Out.WriteLine('FOCUSED=0')
}
