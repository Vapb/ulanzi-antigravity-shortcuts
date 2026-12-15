Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class AgyWin32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public InputUnion U;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct InputUnion {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
    [FieldOffset(0)] public HARDWAREINPUT hi;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct HARDWAREINPUT {
    public uint uMsg;
    public ushort wParamL;
    public ushort wParamH;
  }

  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  public const uint INPUT_KEYBOARD = 1;
  public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
  public const uint KEYEVENTF_KEYUP = 0x0002;
  public const uint KEYEVENTF_UNICODE = 0x0004;

  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern IntPtr GetKeyboardLayout(uint idThread);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern short VkKeyScanExW(char ch, IntPtr dwhkl);
  [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint uCode, uint uMapType);
  [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr hWnd);

  private static readonly HashSet<string> NonTargetHosts = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    "ulanzideck", "ulanzistudio", "ulanzi", "explorer",
    "chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "arc",
    "powershell", "pwsh", "cmd", "windowsterminal", "conhost"
  };

  public static string GetTitle(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return "";
    int len = GetWindowTextLength(hWnd);
    if (len <= 0) return "";
    var sb = new StringBuilder(len + 2);
    GetWindowText(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  public static string GetProcName(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return "";
    uint pid;
    GetWindowThreadProcessId(hWnd, out pid);
    if (pid == 0) return "";
    try {
      return Process.GetProcessById((int)pid).ProcessName ?? "";
    } catch {
      return "";
    }
  }

  private static bool IsNonTargetHost(string procName, string target) {
    if (string.IsNullOrEmpty(procName)) return false;
    if (procName.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) return false;
    return NonTargetHosts.Contains(procName);
  }

  public static IntPtr FindWindow(string target, out bool alreadyFocused, out IntPtr prevForeground) {
    if (string.IsNullOrWhiteSpace(target)) target = "Antigravity";
    prevForeground = GetForegroundWindow();
    alreadyFocused = false;

    if (prevForeground != IntPtr.Zero) {
      string fgProc = GetProcName(prevForeground);
      string fgTitle = GetTitle(prevForeground);
      if (!string.IsNullOrEmpty(fgProc) && fgProc.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0 &&
          !fgProc.StartsWith("Ulanzi", StringComparison.OrdinalIgnoreCase)) {
        alreadyFocused = true;
        return prevForeground;
      }
      if (!IsNonTargetHost(fgProc, target) && !string.IsNullOrEmpty(fgTitle) &&
          (fgTitle.EndsWith("- " + target, StringComparison.OrdinalIgnoreCase) ||
           string.Equals(fgTitle, target, StringComparison.OrdinalIgnoreCase))) {
        alreadyFocused = true;
        return prevForeground;
      }
    }

    IntPtr tier1ProcMatch = IntPtr.Zero;
    IntPtr tier2SuffixMatch = IntPtr.Zero;
    IntPtr tier3TitleMatch = IntPtr.Zero;

    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      string title = GetTitle(hWnd);
      if (string.IsNullOrEmpty(title)) return true;
      RECT r;
      if (GetWindowRect(hWnd, out r) && (r.Right - r.Left) < 120 && !IsIconic(hWnd)) return true;

      string proc = GetProcName(hWnd);
      if (proc.StartsWith("Ulanzi", StringComparison.OrdinalIgnoreCase)) return true;

      if (!string.IsNullOrEmpty(proc) && proc.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) {
        tier1ProcMatch = hWnd;
        return false;
      }

      if (!IsNonTargetHost(proc, target)) {
        if (tier2SuffixMatch == IntPtr.Zero &&
            (title.EndsWith("- " + target, StringComparison.OrdinalIgnoreCase) ||
             string.Equals(title, target, StringComparison.OrdinalIgnoreCase))) {
          tier2SuffixMatch = hWnd;
        } else if (tier3TitleMatch == IntPtr.Zero &&
                   title.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0) {
          tier3TitleMatch = hWnd;
        }
      }
      return true;
    }, IntPtr.Zero);

    if (tier1ProcMatch != IntPtr.Zero) return tier1ProcMatch;
    if (tier2SuffixMatch != IntPtr.Zero) return tier2SuffixMatch;
    return tier3TitleMatch;
  }

  public static bool ForceForeground(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return false;
    bool wasIconic = IsIconic(hWnd);
    if (wasIconic) {
      ShowWindow(hWnd, 9);
      System.Threading.Thread.Sleep(55);
    }
    IntPtr fg = GetForegroundWindow();
    if (fg == hWnd) return true;

    uint dummy;
    uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
    uint curThread = GetCurrentThreadId();
    bool attached = false;
    if (fgThread != 0 && fgThread != curThread) {
      attached = AttachThreadInput(curThread, fgThread, true);
    }
    BringWindowToTop(hWnd);
    bool ok = SetForegroundWindow(hWnd);
    if (attached) {
      AttachThreadInput(curThread, fgThread, false);
    }

    if (!ok && GetForegroundWindow() != hWnd) {
      // Safe unassigned VK 0xFF unlocks foreground lock WITHOUT activating Electron's Alt menu bar
      keybd_event(0xFF, 0, 0, UIntPtr.Zero);
      keybd_event(0xFF, 0, 2, UIntPtr.Zero);
      SetForegroundWindow(hWnd);
    }
    return GetForegroundWindow() == hWnd || ok;
  }

  private static bool IsExtendedVk(byte vk) {
    return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C || vk == 0x6F;
  }

  private static byte ResolveLayoutVk(IntPtr targetHwnd, byte vk) {
    if (vk == 0xBF) {
      uint pid;
      uint tid = targetHwnd != IntPtr.Zero ? GetWindowThreadProcessId(targetHwnd, out pid) : 0;
      IntPtr hkl = GetKeyboardLayout(tid);
      long langId = hkl.ToInt64() & 0xFFFF;
      if (langId == 0x0416) {
        return 0xC1; // VK_ABNT_C1 maps directly to '/' in Windows PT-BR kbdbr.dll without AltGr
      }
      short scan = VkKeyScanExW('/', hkl);
      if (scan != -1 && ((scan >> 8) & 0xFF) == 0) {
        return (byte)(scan & 0xFF);
      }
    }
    return vk;
  }

  private static INPUT MakeVkInput(byte vk, bool keyUp) {
    uint flags = keyUp ? KEYEVENTF_KEYUP : 0;
    if (IsExtendedVk(vk)) flags |= KEYEVENTF_EXTENDEDKEY;
    ushort scan = (ushort)MapVirtualKey(vk, 0);
    var inp = new INPUT();
    inp.type = INPUT_KEYBOARD;
    inp.U.ki = new KEYBDINPUT {
      wVk = vk,
      wScan = scan,
      dwFlags = flags,
      time = 0,
      dwExtraInfo = IntPtr.Zero
    };
    return inp;
  }

  public static void SendVkCombo(IntPtr targetHwnd, byte[] vks) {
    if (vks == null || vks.Length == 0) return;
    int cb = Marshal.SizeOf(typeof(INPUT));
    byte[] resolved = new byte[vks.Length];
    for (int i = 0; i < vks.Length; i++) {
      resolved[i] = ResolveLayoutVk(targetHwnd, vks[i]);
    }

    var down = new INPUT[resolved.Length];
    for (int i = 0; i < resolved.Length; i++) {
      down[i] = MakeVkInput(resolved[i], false);
    }
    SendInput((uint)down.Length, down, cb);
    System.Threading.Thread.Sleep(14);

    var up = new INPUT[resolved.Length];
    for (int i = 0; i < resolved.Length; i++) {
      up[i] = MakeVkInput(resolved[resolved.Length - 1 - i], true);
    }
    SendInput((uint)up.Length, up, cb);
  }

  public static void SendUnicodeText(string text) {
    if (string.IsNullOrEmpty(text)) return;
    int cb = Marshal.SizeOf(typeof(INPUT));
    var list = new List<INPUT>(text.Length * 2);

    foreach (char ch in text) {
      if (ch == '\r') continue;
      if (ch == '\n') {
        list.Add(MakeVkInput(0x0D, false));
        list.Add(MakeVkInput(0x0D, true));
        continue;
      }
      var down = new INPUT { type = INPUT_KEYBOARD };
      down.U.ki = new KEYBDINPUT { wVk = 0, wScan = (ushort)ch, dwFlags = KEYEVENTF_UNICODE };
      var up = new INPUT { type = INPUT_KEYBOARD };
      up.U.ki = new KEYBDINPUT { wVk = 0, wScan = (ushort)ch, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP };
      list.Add(down);
      list.Add(up);
    }

    if (list.Count > 0) {
      var arr = list.ToArray();
      SendInput((uint)arr.Length, arr, cb);
    }
  }

  public static void SendWheel(IntPtr targetHwnd, int wheelDelta) {
    POINT orig;
    bool hasCursor = GetCursorPos(out orig);
    bool moved = false;
    if (targetHwnd != IntPtr.Zero) {
      RECT r;
      if (GetWindowRect(targetHwnd, out r) && (r.Right - r.Left) > 120 && (r.Bottom - r.Top) > 120) {
        bool inside = hasCursor && orig.X >= (r.Left + 40) && orig.X <= (r.Right - 40) &&
                      orig.Y >= (r.Top + 60) && orig.Y <= (r.Bottom - 60);
        if (!inside) {
          int cx = r.Left + (r.Right - r.Left) / 2;
          int cy = r.Top + (int)((r.Bottom - r.Top) * 0.48);
          SetCursorPos(cx, cy);
          moved = true;
          System.Threading.Thread.Sleep(12);
        }
      }
    }
    mouse_event(0x0800, 0, 0, wheelDelta, UIntPtr.Zero);
    if (moved && hasCursor) {
      System.Threading.Thread.Sleep(18);
      SetCursorPos(orig.X, orig.Y);
    }
  }
}
"@

[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $reqId = 0
  try {
    $cmd = $line | ConvertFrom-Json
    $reqId = $cmd.id
    $mode = [string]$cmd.mode
    $repeat = if ($cmd.repeat) { [int]$cmd.repeat } else { 1 }
    $autoFocus = [bool]$cmd.autoFocus
    $returnFocus = [bool]$cmd.returnFocus
    $target = [string]$cmd.windowTarget
    $prevHwnd = [IntPtr]::Zero
    $targetHwnd = [IntPtr]::Zero
    $alreadyFocused = $false
    $focusedTarget = $true

    if ($autoFocus -or $mode -eq "focus") {
      $targetHwnd = [AgyWin32]::FindWindow($target, [ref]$alreadyFocused, [ref]$prevHwnd)
      if ($targetHwnd -ne [IntPtr]::Zero) {
        if (-not $alreadyFocused) {
          [void][AgyWin32]::ForceForeground($targetHwnd)
          Start-Sleep -Milliseconds 45
        }
      } else {
        $focusedTarget = $false
      }
    } else {
      $targetHwnd = [AgyWin32]::GetForegroundWindow()
    }

    if (-not $focusedTarget -and $autoFocus) {
      $noWin = @{ id = $reqId; ok = $true; focused = $false } | ConvertTo-Json -Compress
      [Console]::Out.WriteLine($noWin)
      [Console]::Out.Flush()
      continue
    }

    if ($mode -eq "focus") {
      # Window already brought to front above
    } elseif ($mode -eq "wheel") {
      [int]$delta = [int]$cmd.wheelDelta
      [AgyWin32]::SendWheel($targetHwnd, $delta)
    } elseif ($mode -eq "macro" -and $cmd.steps) {
      foreach ($step in $cmd.steps) {
        $sk = [string]$step.kind
        if ($sk -eq "vk" -and $step.vks) {
          [byte[]]$svks = @($step.vks | ForEach-Object { [byte]$_ })
          [AgyWin32]::SendVkCombo($targetHwnd, $svks)
        } elseif ($sk -eq "wheel") {
          [AgyWin32]::SendWheel($targetHwnd, [int]$step.wheelDelta)
        } else {
          [AgyWin32]::SendUnicodeText([string]$step.text)
        }
        if ($step.delayMs -and [int]$step.delayMs -gt 0) {
          Start-Sleep -Milliseconds ([int]$step.delayMs)
        }
      }
    } elseif ($mode -eq "vk" -and $cmd.vks) {
      [byte[]]$vkArr = @($cmd.vks | ForEach-Object { [byte]$_ })
      for ($r = 0; $r -lt $repeat; $r++) {
        [AgyWin32]::SendVkCombo($targetHwnd, $vkArr)
        if ($r + 1 -lt $repeat) { Start-Sleep -Milliseconds 18 }
      }
    }

    if ($autoFocus -and $returnFocus -and $prevHwnd -ne [IntPtr]::Zero -and $prevHwnd -ne $targetHwnd -and $focusedTarget) {
      Start-Sleep -Milliseconds 75
      [void][AgyWin32]::ForceForeground($prevHwnd)
    }

    $resp = @{ id = $reqId; ok = $true; focused = $focusedTarget } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($resp)
    [Console]::Out.Flush()
  } catch {
    $errResp = @{ id = $reqId; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($errResp)
    [Console]::Out.Flush()
  }
}
