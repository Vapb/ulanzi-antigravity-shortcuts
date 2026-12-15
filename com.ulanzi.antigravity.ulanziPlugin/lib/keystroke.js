'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const WORKER_PS1_PATH = path.join(__dirname, 'win-keystroke-worker.ps1');
const SYSNATIVE_PS_EXE = 'C:\\Windows\\Sysnative\\WindowsPowerShell\\v1.0\\powershell.exe';

function resolveWindowsPowerShellExe() {
  try {
    if (fs.existsSync(SYSNATIVE_PS_EXE)) return SYSNATIVE_PS_EXE;
  } catch {}
  return 'powershell.exe';
}

const WIN_KEY_MAP = {
  enter: '{ENTER}',
  return: '{ENTER}',
  esc: '{ESC}',
  escape: '{ESC}',
  tab: '{TAB}',
  space: ' ',
  backspace: '{BACKSPACE}',
  bs: '{BACKSPACE}',
  delete: '{DELETE}',
  del: '{DELETE}',
  up: '{UP}',
  down: '{DOWN}',
  left: '{LEFT}',
  right: '{RIGHT}',
  home: '{HOME}',
  end: '{END}',
  pageup: '{PGUP}',
  pgup: '{PGUP}',
  pagedown: '{PGDN}',
  pgdn: '{PGDN}',
  insert: '{INSERT}',
  ins: '{INSERT}'
};

for (let i = 1; i <= 12; i++) {
  WIN_KEY_MAP[`f${i}`] = `{F${i}}`;
}

// Win32 Virtual-Key codes for native hardware-level SendInput combos
const WIN_VK_MAP = {
  enter: 0x0d,
  return: 0x0d,
  esc: 0x1b,
  escape: 0x1b,
  tab: 0x09,
  space: 0x20,
  backspace: 0x08,
  bs: 0x08,
  delete: 0x2e,
  del: 0x2e,
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
  home: 0x24,
  end: 0x23,
  pageup: 0x21,
  pgup: 0x21,
  pagedown: 0x22,
  pgdn: 0x22,
  insert: 0x2d,
  ins: 0x2d,
  '`': 0xc0, // VK_OEM_3 (physical key above Tab — immune to ABNT2 dead-key issues)
  backtick: 0xc0,
  "'": 0xde, // VK_OEM_7
  quote: 0xde,
  '/': 0xbf, // Resolved dynamically at runtime to 0xC1 (VK_ABNT_C1) on PT-BR ABNT2 or 0xBF on US!
  slash: 0xbf,
  '\\': 0xdc, // VK_OEM_5
  '[': 0xdb, // VK_OEM_4
  ']': 0xdd, // VK_OEM_6
  '.': 0xbe, // VK_OEM_PERIOD
  ',': 0xbc, // VK_OEM_COMMA
  ';': 0xba, // VK_OEM_1
  '-': 0xbd, // VK_OEM_MINUS
  '=': 0xbb, // VK_OEM_PLUS
  plus: 0xbb,
  minus: 0xbd
};

for (let i = 1; i <= 12; i++) {
  WIN_VK_MAP[`f${i}`] = 0x70 + (i - 1);
}

function escapeWindowsSendKeysText(text) {
  return String(text || '').replace(/([+^%~(){}[\]])/g, '{$1}');
}

const MAC_KEY_CODE_MAP = {
  enter: 36,
  return: 36,
  tab: 48,
  space: 49,
  backspace: 51,
  bs: 51,
  esc: 53,
  escape: 53,
  left: 123,
  right: 124,
  down: 125,
  up: 126,
  delete: 117,
  del: 117,
  home: 115,
  end: 119,
  pageup: 116,
  pgup: 116,
  pagedown: 121,
  pgdn: 121,
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111
};

function parseShortcut(shortcut) {
  const raw = String(shortcut || '').trim();
  // Preserve literal '+' as main key if shortcut ends with '++' (e.g. 'Ctrl++')
  const endsWithPlus = raw === '+' || raw.endsWith('++');
  const parts = (endsWithPlus ? raw.slice(0, -1) : raw)
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (endsWithPlus) parts.push('=');

  const modifiers = new Set();
  let key = '';

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'control') modifiers.add('ctrl');
    else if (lower === 'shift') modifiers.add('shift');
    else if (lower === 'alt' || lower === 'option' || lower === 'opt') modifiers.add('alt');
    else if (lower === 'cmd' || lower === 'command' || lower === 'meta' || lower === 'win') modifiers.add('cmd');
    else key = lower;
  }

  return { modifiers, key };
}

function toWindowsSendKeys(shortcut) {
  const { modifiers, key } = parseShortcut(shortcut);
  if (!key) throw new Error(`Invalid shortcut: "${shortcut}"`);

  let prefix = '';
  if (modifiers.has('ctrl')) prefix += '^';
  if (modifiers.has('shift')) prefix += '+';
  if (modifiers.has('alt')) prefix += '%';

  let winKey = WIN_KEY_MAP[key];
  if (!winKey) {
    if (key.length === 1) {
      winKey = /[+^%~(){}[\]]/.test(key) ? `{${key}}` : key;
    } else {
      throw new Error(`Unsupported Windows key: "${key}"`);
    }
  }

  return `${prefix}${winKey}`;
}

function toWindowsVirtualKeys(shortcut) {
  const { modifiers, key } = parseShortcut(shortcut);
  if (!key) throw new Error(`Invalid shortcut: "${shortcut}"`);

  const vks = [];
  if (modifiers.has('cmd')) vks.push(0x5b); // VK_LWIN
  if (modifiers.has('ctrl')) vks.push(0x11); // VK_CONTROL
  if (modifiers.has('shift')) vks.push(0x10); // VK_SHIFT
  if (modifiers.has('alt')) vks.push(0x12); // VK_MENU

  let mainVk = WIN_VK_MAP[key];
  if (mainVk === undefined) {
    if (/^[a-z0-9]$/i.test(key)) {
      mainVk = key.toUpperCase().charCodeAt(0);
    } else {
      throw new Error(`Unsupported Windows Virtual-Key: "${key}"`);
    }
  }
  vks.push(mainVk);
  return vks;
}

/**
 * Compile any shortcut or macro into layout-proof Win32 SendInput / Unicode / Wheel steps.
 * Completely eliminates .NET SendKeys issues on Brazilian ABNT2 keyboards (`AltGr+Q` for `/`, dead keys, Alt menu activation).
 */
function compileWindowsShortcut(shortcut, repeat = 1) {
  const rawUntrimmed = String(shortcut || '').replace(/^\s+/, '');

  // 1) Literal text typing via Win32 Unicode SendInput (100% immune to ABNT2 dead keys & AltGr+Q!)
  if (/^type:/i.test(rawUntrimmed)) {
    const text = rawUntrimmed.replace(/^type:/i, '');
    if (text.startsWith('/') && text.length > 1) {
      return {
        mode: 'macro',
        steps: [
          { kind: 'text', text: '/', delayMs: 45 },
          { kind: 'text', text: text.slice(1), delayMs: 0 }
        ]
      };
    }
    return {
      mode: 'macro',
      steps: [{ kind: 'text', text, delayMs: 0 }]
    };
  }

  const raw = rawUntrimmed.trim();

  // 2) Focus-only pseudo-shortcut (brings Antigravity to front cleanly without sending keys)
  if (!raw || /^focus(only)?$/i.test(raw)) {
    return { mode: 'focus', repeat: 1 };
  }

  // 3) Command Palette filter / execute (`Ctrl+Shift+P` -> Unicode query -> optional `Enter`)
  if (/^palette(enter)?:/i.test(raw)) {
    const pressEnter = /^paletteenter:/i.test(raw);
    const query = raw.replace(/^palette(enter)?:/i, '').trim();
    const steps = [
      { kind: 'vk', vks: [0x11, 0x10, 0x50], delayMs: 110 }, // Ctrl+Shift+P
      { kind: 'text', text: query, delayMs: pressEnter ? 45 : 0 }
    ];
    if (pressEnter) {
      steps.push({ kind: 'vk', vks: [0x0d], delayMs: 0 }); // Enter
    }
    return { mode: 'macro', steps };
  }

  // 4) Slash command with automatic Enter (`Slash:/compact`)
  if (/^slash:/i.test(raw)) {
    const text = raw.replace(/^slash:/i, '').trim();
    const steps = [];
    if (text.startsWith('/') && text.length > 1) {
      steps.push({ kind: 'text', text: '/', delayMs: 45 });
      steps.push({ kind: 'text', text: text.slice(1), delayMs: 45 });
    } else {
      steps.push({ kind: 'text', text, delayMs: 45 });
    }
    steps.push({ kind: 'vk', vks: [0x0d], delayMs: 0 }); // Enter
    return { mode: 'macro', steps };
  }

  // 5) Multi-step sequence (`Seq:Alt+Enter,60ms,Alt+F5` or `Seq:Ctrl+M,200ms,Enter`)
  if (/^seq:/i.test(raw)) {
    const tokens = raw
      .replace(/^seq:/i, '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const steps = [];
    for (let i = 0; i < tokens.length; i++) {
      const delayMatch = /^(\d+)ms$/i.exec(tokens[i]);
      if (delayMatch) {
        if (steps.length > 0) steps[steps.length - 1].delayMs = Number(delayMatch[1]);
        continue;
      }
      const sub = compileWindowsShortcut(tokens[i], 1);
      if (sub.mode === 'vk') {
        steps.push({ kind: 'vk', vks: sub.vks, delayMs: 50 });
      } else if (sub.mode === 'macro' && Array.isArray(sub.steps)) {
        for (const st of sub.steps) steps.push({ ...st });
      } else if (sub.mode === 'wheel') {
        steps.push({ kind: 'wheel', wheelDelta: sub.wheelDelta, delayMs: 40 });
      }
    }
    if (!steps.length) throw new Error(`Empty sequence shortcut: "${shortcut}"`);
    steps[steps.length - 1].delayMs = 0;
    return { mode: 'macro', steps };
  }

  // 6) Mouse wheel & hardware Virtual-Key combinations
  const count = Math.max(1, Math.min(8, Math.abs(Math.round(repeat)) || 1));
  const { modifiers, key } = parseShortcut(raw);
  if (key === 'wheelup') {
    return { mode: 'wheel', wheelDelta: 120 * 3 * count, repeat: 1 };
  }
  if (key === 'wheeldown') {
    return { mode: 'wheel', wheelDelta: -120 * 3 * count, repeat: 1 };
  }

  // Single printable character without modifiers (e.g. 'y' or 'n' for CLI prompts) -> Unicode text
  if (modifiers.size === 0 && key.length === 1 && !WIN_KEY_MAP[key]) {
    return {
      mode: 'macro',
      steps: [{ kind: 'text', text: key.repeat(count), delayMs: 0 }]
    };
  }

  return { mode: 'vk', vks: toWindowsVirtualKeys(raw), repeat: count };
}

function toMacOsascript(shortcut, options = {}) {
  const rawUntrimmed = String(shortcut || '').replace(/^\s+/, '');
  const raw = /^type:/i.test(rawUntrimmed) ? rawUntrimmed : rawUntrimmed.trim();
  let keyCmd = '';

  if (!raw || /^focus(only)?$/i.test(raw)) {
    keyCmd = '';
  } else if (/^palette(enter)?:/i.test(raw)) {
    const pressEnter = /^paletteenter:/i.test(raw);
    const query = raw.replace(/^palette(enter)?:/i, '').trim().replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const seq = [
      'tell application "System Events" to keystroke "p" using {command down, shift down}',
      'delay 0.1',
      `tell application "System Events" to keystroke "${query}"`
    ];
    if (pressEnter) seq.push('delay 0.05', 'tell application "System Events" to key code 36');
    keyCmd = seq.join('\n');
  } else if (/^slash:/i.test(raw)) {
    const text = raw.replace(/^slash:/i, '').trim().replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    keyCmd = [
      `tell application "System Events" to keystroke "${text}"`,
      'delay 0.05',
      'tell application "System Events" to key code 36'
    ].join('\n');
  } else if (/^type:/i.test(raw)) {
    const text = raw.replace(/^type:/i, '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    if (text.startsWith('/') && text.length > 1) {
      keyCmd = [
        'tell application "System Events" to keystroke "/"',
        'delay 0.05',
        `tell application "System Events" to keystroke "${text.slice(1)}"`
      ].join('\n');
    } else {
      keyCmd = `tell application "System Events" to keystroke "${text}"`;
    }
  } else if (/^seq:/i.test(raw)) {
    const tokens = raw
      .replace(/^seq:/i, '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const lines = [];
    for (let i = 0; i < tokens.length; i++) {
      const delayMatch = /^(\d+)ms$/i.exec(tokens[i]);
      if (delayMatch) {
        lines.push(`delay ${(Number(delayMatch[1]) / 1000).toFixed(2)}`);
        continue;
      }
      if (lines.length > 0 && !lines[lines.length - 1].startsWith('delay ')) {
        lines.push('delay 0.05');
      }
      lines.push(toMacOsascript(tokens[i], { autoFocus: false }));
    }
    if (!lines.length) throw new Error(`Empty sequence shortcut: "${shortcut}"`);
    keyCmd = lines.join('\n');
  } else {
    const { modifiers, key } = parseShortcut(raw);
    if (!key) throw new Error(`Invalid shortcut: "${shortcut}"`);

    const modList = [];
    if (modifiers.has('ctrl')) modList.push('control down');
    if (modifiers.has('shift')) modList.push('shift down');
    if (modifiers.has('alt')) modList.push('option down');
    if (modifiers.has('cmd')) modList.push('command down');

    const usingClause = modList.length > 0 ? ` using {${modList.join(', ')}}` : '';
    const repeatCount = Math.max(1, Math.min(8, Math.abs(Math.round(options.repeat || 1)) || 1));

    if (key === 'wheelup' || key === 'wheeldown') {
      const wheelKeyCode = key === 'wheelup' ? 116 : 121;
      keyCmd = `tell application "System Events" to key code ${wheelKeyCode}`;
    } else if (key === 'backtick') {
      keyCmd = `tell application "System Events" to keystroke "\`"${usingClause}`;
    } else {
      const keyCode = MAC_KEY_CODE_MAP[key];
      if (keyCode !== undefined) {
        keyCmd = `tell application "System Events" to key code ${keyCode}${usingClause}`;
      } else if (key.length === 1) {
        const escaped = key.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        keyCmd = `tell application "System Events" to keystroke "${escaped}"${usingClause}`;
      } else {
        throw new Error(`Unsupported macOS key: "${key}"`);
      }
    }

    if (repeatCount > 1 && keyCmd) {
      keyCmd = `repeat ${repeatCount} times\n  ${keyCmd}\nend repeat`;
    }
  }

  if (!options.autoFocus) {
    return keyCmd;
  }

  const appName = String(options.windowTarget || 'Antigravity').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const lines = [];
  if (options.returnFocus) {
    lines.push('tell application "System Events" to set prevApp to name of first application process whose frontmost is true');
  }
  lines.push(`if application "${appName}" is running then`);
  lines.push(`  tell application "${appName}" to activate`);
  lines.push('  delay 0.05');
  lines.push('end if');
  if (keyCmd) {
    lines.push(keyCmd);
  }
  if (options.returnFocus) {
    lines.push('delay 0.08');
    lines.push('if prevApp is not "" then tell application prevApp to activate');
  }
  return lines.join('\n');
}

/**
 * Persistent 64-bit PowerShell Win32 SendInput + EnumWindows worker on Windows (`lib/win-keystroke-worker.ps1`):
 * - Spawns native 64-bit PowerShell via `Sysnative` even from 32-bit Ulanzi Studio Node.js
 * - Uses AttachThreadInput + SetForegroundWindow (never taps Alt/VK_MENU so Electron's menu bar never steals focus)
 * - Finds Antigravity by ProcessName first via EnumWindows (ignores UlanziDeck, Explorer, browsers, and terminals)
 * - Uses hardware SendInput + KEYEVENTF_UNICODE (100% immune to Brazilian ABNT2 `AltGr+Q` `/` issues and dead keys)
 */
class WinKeystrokeWorker {
  constructor() {
    this.proc = null;
    this.ready = false;
    this.seq = 0;
    this.pending = new Map();
    this._writeQueue = [];
    this._stdoutBuf = '';
  }

  ensureStarted() {
    if (this.proc && !this.proc.killed) return;

    this.ready = false;
    this._stdoutBuf = '';
    this._writeQueue = [];
    this.proc = spawn(
      resolveWindowsPowerShellExe(),
      ['-NoProfile', '-NoLogo', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', WORKER_PS1_PATH],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );

    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', (chunk) => {
      const msg = String(chunk || '').trim();
      if (msg) console.error('[Antigravity WinWorker]', msg);
    });

    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this._stdoutBuf += chunk;
      let nl;
      while ((nl = this._stdoutBuf.indexOf('\n')) !== -1) {
        const line = this._stdoutBuf.slice(0, nl).trim();
        this._stdoutBuf = this._stdoutBuf.slice(nl + 1);
        if (!line) continue;
        if (line === 'READY') {
          this.ready = true;
          while (this._writeQueue.length > 0 && this.proc && !this.proc.killed) {
            this.proc.stdin.write(this._writeQueue.shift());
          }
          continue;
        }
        try {
          const msg = JSON.parse(line);
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            clearTimeout(entry.timer);
            if (msg.ok) entry.resolve(msg);
            else entry.reject(new Error(msg.error || 'SendInput failed'));
          }
        } catch {
          // Ignore non-JSON banner lines
        }
      }
    });

    this.proc.on('exit', () => {
      this.proc = null;
      this.ready = false;
      this._writeQueue = [];
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('PowerShell keystroke worker exited'));
      }
      this.pending.clear();
    });
  }

  dispatch(payload, timeoutMs = 4500) {
    this.ensureStarted();
    const effectiveTimeout = this.ready ? timeoutMs : Math.max(timeoutMs, 60000);
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Keystroke worker timed out'));
      }, effectiveTimeout);

      this.pending.set(id, { resolve, reject, timer });
      const jsonLine = JSON.stringify({ id, ...payload }) + '\n';
      if (this.ready && this.proc && !this.proc.killed) {
        this.proc.stdin.write(jsonLine);
      } else {
        this._writeQueue.push(jsonLine);
      }
    });
  }

  stop() {
    this._writeQueue = [];
    if (this.proc && !this.proc.killed) {
      this.proc.kill();
      this.proc = null;
    }
  }
}

let sharedWinWorker = null;

function warmUpKeystrokeWorker(platform = process.platform) {
  if (platform === 'win32') {
    if (!sharedWinWorker) sharedWinWorker = new WinKeystrokeWorker();
    sharedWinWorker.ensureStarted();
  }
}

function stopKeystrokeWorker() {
  if (sharedWinWorker) {
    sharedWinWorker.stop();
    sharedWinWorker = null;
  }
}

/**
 * Send a keyboard shortcut or macro to Antigravity on Windows or macOS.
 * @param {string} shortcut e.g. 'Alt+Enter', 'Ctrl+N', 'Type:/plan ', 'Focus'
 * @param {{ autoFocus?: boolean, returnFocus?: boolean, windowTarget?: string, platform?: string, repeat?: number }} [options]
 */
function sendShortcut(shortcut, options = {}) {
  const platform = options.platform || process.platform;
  const autoFocus = options.autoFocus !== false;
  const returnFocus = Boolean(options.returnFocus);
  const windowTarget = options.windowTarget || 'Antigravity';
  const repeat = options.repeat || 1;

  if (platform === 'win32') {
    const compiled = compileWindowsShortcut(shortcut, repeat);
    if (!sharedWinWorker) sharedWinWorker = new WinKeystrokeWorker();
    return sharedWinWorker.dispatch({
      ...compiled,
      autoFocus,
      returnFocus,
      windowTarget
    });
  }

  if (platform === 'darwin') {
    const script = toMacOsascript(shortcut, { autoFocus, returnFocus, windowTarget, repeat });
    return new Promise((resolve, reject) => {
      execFile('osascript', ['-e', script], (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve({ ok: true, focused: true, stdout });
      });
    });
  }

  return Promise.reject(new Error(`Unsupported platform: ${platform}`));
}

module.exports = {
  parseShortcut,
  toWindowsSendKeys,
  toWindowsVirtualKeys,
  compileWindowsShortcut,
  toMacOsascript,
  warmUpKeystrokeWorker,
  stopKeystrokeWorker,
  sendShortcut
};
