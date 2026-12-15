'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PLUGIN_DIR = path.join(__dirname, 'com.ulanzi.antigravity.ulanziPlugin');
const HOOK_SCRIPT = path.join(PLUGIN_DIR, 'hooks', 'agy-ulanzi-hook.js');
const { renderActionIcon, ICON_SIZE, formatShortcutBadge } = require(path.join(PLUGIN_DIR, 'lib', 'png-renderer'));
const {
  toWindowsSendKeys,
  toWindowsVirtualKeys,
  compileWindowsShortcut,
  toMacOsascript,
  sendShortcut,
  stopKeystrokeWorker
} = require(path.join(PLUGIN_DIR, 'lib', 'keystroke'));
const {
  parseRuntimeArgs,
  extractDialTicks,
  encodeContext,
  decodeContext
} = require(path.join(PLUGIN_DIR, 'lib', 'ulanzi-adapter'));
const { formatElapsed } = require(path.join(PLUGIN_DIR, 'lib', 'hook-bridge'));
const { createPluginInstance, PLUGIN_UUID } = require(path.join(PLUGIN_DIR, 'plugin'));
const { configureGlobalHooks, HOOK_KEY } = require(path.join(__dirname, 'configure-hooks'));

const ACTION_SHORTS = [
  'status',
  'approve',
  'reject',
  'stop',
  'voice',
  'planfast',
  'acceptdiff',
  'newchat',
  'terminal',
  'sidepanel',
  'model',
  'knob'
];

function assertValidPng196(buf, label) {
  assert.strictEqual(buf.slice(0, 8).toString('hex'), '89504e470d0a1a0a', `${label}: PNG signature`);
  assert.strictEqual(buf.readUInt32BE(16), ICON_SIZE, `${label}: width 196`);
  assert.strictEqual(buf.readUInt32BE(20), ICON_SIZE, `${label}: height 196`);
}

function generateInspectorEntryPages() {
  const piDir = path.join(PLUGIN_DIR, 'pi');
  fs.mkdirSync(piDir, { recursive: true });

  for (const shortName of ACTION_SHORTS) {
    const uuid = `com.ulanzi.ulanzideck.antigravity.${shortName}`;
    const html = [
      '<!DOCTYPE html>',
      '<html lang="pt-BR">',
      '<head>',
      '  <meta charset="UTF-8" />',
      `  <title>${uuid}</title>`,
      '  <link rel="stylesheet" href="inspector.css" />',
      '</head>',
      '<body>',
      `  <script>window.AGY_ACTION_UUID = "${uuid}";</script>`,
      '  <script src="inspector.js"></script>',
      '</body>',
      '</html>',
      ''
    ].join('\n');
    fs.writeFileSync(path.join(piDir, `${shortName}.html`), html, 'utf8');
  }
}

function generateAndVerifyAssets() {
  const assetsDir = path.join(PLUGIN_DIR, 'assets');
  const runtimeDir = path.join(assetsDir, 'runtime');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.writeFileSync(path.join(runtimeDir, '.gitkeep'), '', 'utf8');

  const specs = [
    { file: 'plugin-icon.png', kind: 'brand', opts: { showBadge: false } },
    { file: 'category-icon.png', kind: 'brand', opts: { showBadge: false } },
    { file: 'approve.png', kind: 'approve', opts: { active: false, shortcut: 'Alt+Enter' } },
    { file: 'approve-active.png', kind: 'approve', opts: { active: true, shortcut: 'Alt+Enter' } },
    { file: 'reject.png', kind: 'reject', opts: { active: false, shortcut: 'Alt+Shift+Enter' } },
    { file: 'reject-active.png', kind: 'reject', opts: { active: true, shortcut: 'Alt+Shift+Enter' } },
    { file: 'voice.png', kind: 'voice', opts: { active: false, shortcut: 'Ctrl+M' } },
    { file: 'voice-active.png', kind: 'voice', opts: { active: true, shortcut: 'Ctrl+M' } },
    { file: 'knob.png', kind: 'knob', opts: { active: false, shortcut: 'CLICK:PLAN', dialAngle: -90 } },
    { file: 'knob-chats.png', kind: 'knob-chats', opts: { active: false, shortcut: 'ALT+UP/DN', dialAngle: -46 } },
    { file: 'terminal.png', kind: 'terminal', opts: { active: false, shortcut: 'Ctrl+J' } },
    { file: 'terminal-active.png', kind: 'terminal', opts: { active: true, shortcut: 'Ctrl+J' } },
    { file: 'sidepanel.png', kind: 'sidepanel', opts: { active: false, shortcut: 'Ctrl+B' } },
    { file: 'sidepanel-active.png', kind: 'sidepanel', opts: { active: true, shortcut: 'Ctrl+B' } },
    { file: 'model.png', kind: 'model', opts: { active: false, shortcut: 'Ctrl+/' } },
    { file: 'model-active.png', kind: 'model', opts: { active: true, shortcut: 'Ctrl+/' } },
    { file: 'newchat.png', kind: 'newchat', opts: { active: false, shortcut: 'Ctrl+N' } },
    { file: 'newchat-active.png', kind: 'newchat', opts: { active: true, shortcut: 'Ctrl+N' } },
    { file: 'stop.png', kind: 'stop', opts: { active: false, shortcut: 'Esc' } },
    { file: 'stop-active.png', kind: 'stop', opts: { active: true, shortcut: 'Esc' } },
    { file: 'planfast-fast.png', kind: 'planfast-fast', opts: { active: false, shortcut: 'Type:/plan ' } },
    { file: 'planfast-plan.png', kind: 'planfast-plan', opts: { active: false, shortcut: 'Type:/plan ' } },
    { file: 'acceptdiff.png', kind: 'acceptdiff', opts: { active: false, shortcut: 'Alt+Enter' } },
    { file: 'acceptdiff-active.png', kind: 'acceptdiff', opts: { active: true, shortcut: 'Alt+Enter' } },
    { file: 'status-idle.png', kind: 'status-idle', opts: { active: false, shortcut: 'READY' } },
    { file: 'status-working.png', kind: 'status-working', opts: { active: false, shortcut: '01:24', statusText: 'WORKING', spinnerAngle: 45 } },
    { file: 'status-approval.png', kind: 'status-approval', opts: { active: true, alertRing: true, shortcut: 'CMD?', statusText: 'APPROVAL!' } },
    { file: 'status-done.png', kind: 'status-done', opts: { active: false, shortcut: '01:24', statusText: 'DONE!' } }
  ];

  const forceRegen = process.argv.includes('--regen');
  for (const s of specs) {
    const targetPath = path.join(assetsDir, s.file);
    const png =
      !forceRegen && fs.existsSync(targetPath)
        ? fs.readFileSync(targetPath)
        : renderActionIcon(s.kind, s.opts);
    assertValidPng196(png, s.file);
    if (forceRegen || !fs.existsSync(targetPath)) {
      fs.writeFileSync(targetPath, png);
    }
  }

  // Always exercise live PNG vector rendering for the new Workflow Dial themes too
  assertValidPng196(renderActionIcon('knob-plan', { shortcut: 'CLK: /PLAN', dialAngle: -90 }), 'knob-plan');
  assertValidPng196(renderActionIcon('knob-boost', { shortcut: 'CLK:/BOOST', dialAngle: -62 }), 'knob-boost');
  assertValidPng196(renderActionIcon('knob-goal', { shortcut: 'CLK: /GOAL', dialAngle: -34 }), 'knob-goal');

  assert.strictEqual(formatElapsed(84000), '01:24');
  assert.strictEqual(formatShortcutBadge('CMD?'), 'CMD?');
  console.log(`✓ Generated & verified 28 PNG icons (${ICON_SIZE}x${ICON_SIZE}) & 12 PI HTML pages`);
}

function verifyManifestAndLocales() {
  const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'manifest.json'), 'utf8'));
  const enJson = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'en.json'), 'utf8'));
  const ptJson = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'pt_PT.json'), 'utf8'));

  assert.strictEqual(manifest.UUID, PLUGIN_UUID);
  assert.strictEqual(manifest.UUID, 'com.ulanzi.ulanzideck.antigravity');
  assert.strictEqual(manifest.Type, 'JavaScript');
  assert.strictEqual(manifest.PrivateAPI, true);
  assert.strictEqual(manifest.Software.MinVersion, '2.1.0');
  assert.strictEqual(manifest.Actions.length, 12);
  assert.strictEqual(enJson.Actions.length, 12);
  assert.strictEqual(ptJson.Actions.length, 12);
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, manifest.CategoryIcon)), 'CategoryIcon exists');

  for (const action of manifest.Actions) {
    assert.ok(action.UUID.startsWith('com.ulanzi.ulanzideck.antigravity.'));
    assert.ok(fs.existsSync(path.join(PLUGIN_DIR, action.PropertyInspectorPath)), `${action.PropertyInspectorPath} exists`);
    assert.ok(fs.existsSync(path.join(PLUGIN_DIR, action.Icon)), `${action.Icon} exists`);
  }
  console.log('✓ manifest.json, en.json & pt_PT.json strictly match Ulanzi Studio v2.1+ schema');
}

function verifyHooksConfigInstaller() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ulanzi-agy-hooks-'));
  const tmpHooksJson = path.join(tmpDir, 'hooks.json');

  fs.writeFileSync(tmpHooksJson, JSON.stringify({ 'my-existing-hook': { enabled: true } }, null, 2));
  configureGlobalHooks({ hooksJsonPath: tmpHooksJson, installedPluginDir: PLUGIN_DIR });
  const merged = JSON.parse(fs.readFileSync(tmpHooksJson, 'utf8'));

  assert.ok(merged['my-existing-hook']);
  assert.strictEqual(merged[HOOK_KEY].PreInvocation[0].type, 'command');
  assert.strictEqual(merged[HOOK_KEY].PreToolUse, undefined, 'PreToolUse omitted so tools are never gated');
  assert.strictEqual(merged[HOOK_KEY].PostToolUse[0].matcher, '*');

  configureGlobalHooks({ hooksJsonPath: tmpHooksJson, uninstall: true });
  const afterUninstall = JSON.parse(fs.readFileSync(tmpHooksJson, 'utf8'));
  assert.strictEqual(afterUninstall[HOOK_KEY], undefined);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('✓ configure-hooks.js verified');
}

function verifyKeystrokeAndD200xRotate() {
  assert.deepStrictEqual(toWindowsVirtualKeys('Ctrl+`'), [0x11, 0xc0]);
  assert.deepStrictEqual(toWindowsVirtualKeys('Alt+Enter'), [0x12, 0x0d]);
  assert.deepStrictEqual(toWindowsVirtualKeys('Alt+Shift+Enter'), [0x10, 0x12, 0x0d]);
  assert.deepStrictEqual(toWindowsVirtualKeys('Ctrl+/'), [0x11, 0xbf]);
  assert.deepStrictEqual(compileWindowsShortcut('Focus'), { mode: 'focus', repeat: 1 });
  assert.deepStrictEqual(compileWindowsShortcut('Alt+Enter'), {
    mode: 'vk',
    vks: [0x12, 0x0d],
    repeat: 1
  });
  assert.deepStrictEqual(compileWindowsShortcut('Type:/plan '), {
    mode: 'macro',
    steps: [
      { kind: 'text', text: '/', delayMs: 45 },
      { kind: 'text', text: 'plan ', delayMs: 0 }
    ]
  });
  assert.deepStrictEqual(compileWindowsShortcut('Slash:/compact'), {
    mode: 'macro',
    steps: [
      { kind: 'text', text: '/', delayMs: 45 },
      { kind: 'text', text: 'compact', delayMs: 45 },
      { kind: 'vk', vks: [0x0d], delayMs: 0 }
    ]
  });
  assert.strictEqual(formatShortcutBadge('Alt+Shift+Enter'), 'ALT+SH+ENT');
  assert.strictEqual(formatShortcutBadge('Focus'), 'FOCUS APP');
  assert.strictEqual(toWindowsSendKeys('Alt+Enter'), '%{ENTER}');
  assert.ok(toMacOsascript('Palette:Model', { autoFocus: true }).includes('keystroke "Model"'));

  // Real D200X rotateEvent values
  assert.strictEqual(extractDialTicks({ rotateEvent: 'right' }, {}), 1);
  assert.strictEqual(extractDialTicks({ rotateEvent: 'left' }, {}), -1);
  assert.strictEqual(extractDialTicks({ rotateEvent: 'hold-right' }, {}), 1);
  assert.strictEqual(extractDialTicks({ rotateEvent: 'hold-left' }, {}), -1);
  assert.strictEqual(parseRuntimeArgs(['127.0.0.1', '3906'], {}).port, 3906);
  assert.strictEqual(decodeContext(encodeContext({ uuid: 'u', key: 1, actionid: 2 })).actionid, '2');
  console.log('✓ Keystroke compiler (Win32 SendInput + Unicode + ABNT2) & D200X rotateEvent verified');
}

async function verifyWin32WorkerCompilation() {
  if (process.platform !== 'win32') return;
  try {
    const res = await sendShortcut('Focus', {
      autoFocus: true,
      windowTarget: '__UlanziAntigravityNonExistentWindowTest__'
    });
    assert.strictEqual(res.ok, true, 'Win32 AgyWin32 C# worker compiled and responded');
    assert.strictEqual(res.focused, false, 'Non-existent window safely reported focused:false');
    console.log('✓ Live Windows PowerShell C# SendInput/EnumWindows worker compiled & verified');
  } finally {
    stopKeystrokeWorker();
  }
}

function runHookCliScript(bridgePort, payloadObj) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [HOOK_SCRIPT], {
      env: { ...process.env, ULANZI_AGY_BRIDGE_PORT: String(bridgePort) },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => (stdout += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Hook exited ${code}`));
      resolve(stdout);
    });
    child.stdin.write(JSON.stringify(payloadObj));
    child.stdin.end();
  });
}

function createServerFrame(obj) {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  }
  return Buffer.concat([header, payload]);
}

function parseClientFrames(buffer, onJson) {
  let offset = 0;
  while (buffer.length - offset >= 2) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let pos = offset + 2;

    if (len === 126) {
      if (buffer.length < pos + 2) break;
      len = buffer.readUInt16BE(pos);
      pos += 2;
    } else if (len === 127) {
      if (buffer.length < pos + 8) break;
      len = buffer.readUInt32BE(pos + 4);
      pos += 8;
    }

    let mask = null;
    if (masked) {
      if (buffer.length < pos + 4) break;
      mask = buffer.slice(pos, pos + 4);
      pos += 4;
    }

    if (buffer.length < pos + len) break;
    const data = Buffer.from(buffer.slice(pos, pos + len));
    if (masked && mask) {
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
    }
    offset = pos + len;

    if (opcode === 0x01) {
      onJson(JSON.parse(data.toString('utf8')));
    }
  }
  return buffer.slice(offset);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function verifyLiveHooksAndQtRuntimeDelivery() {
  return new Promise((resolve, reject) => {
    const receivedFromPlugin = [];
    const dispatchedCalls = [];
    let clientSocket = null;
    let plugin = null;

    const server = http.createServer();
    server.on('upgrade', (req, socket) => {
      clientSocket = socket;
      const accept = crypto
        .createHash('sha1')
        .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64');

      socket.write(
        [
          'HTTP/1.1 101 Switching Protocols',
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Accept: ${accept}`,
          '',
          ''
        ].join('\r\n')
      );

      let recvBuf = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        recvBuf = Buffer.concat([recvBuf, chunk]);
        recvBuf = parseClientFrames(recvBuf, (msg) => {
          receivedFromPlugin.push(msg);
          onPluginMessage(msg);
        });
      });
    });

    let stage = 0;
    function sendToPlugin(obj) {
      clientSocket.write(createServerFrame(obj));
    }

    async function runLiveScenario() {
      try {
        // Verify Qt QPixmapCache `type: 2, path: "assets/runtime/k_...png"` state payload
        const firstState = receivedFromPlugin.find((m) => m.cmd === 'state');
        assert.strictEqual(firstState.uuid, PLUGIN_UUID);
        const item0 = firstState.param.statelist[0];
        assert.strictEqual(item0.type, 2);
        assert.ok(item0.path.startsWith('assets/runtime/k_'));
        assertValidPng196(fs.readFileSync(path.join(PLUGIN_DIR, item0.path)), 'runtime PNG file');

        // Verify `setactive` ACK echo
        sendToPlugin({ cmd: 'setactive', uuid: 'com.ulanzi.ulanzideck.antigravity.approve', key: 0, actionid: '501', active: true });
        await sleep(160);
        assert.ok(receivedFromPlugin.some((m) => m.cmd === 'setactive' && m.code === 0 && m.active === true), 'setactive ACK echoed');

        const bridgePort = plugin.hookBridge.boundPort;
        await runHookCliScript(bridgePort, {
          hookEventName: 'PreInvocation',
          conversationId: 'conv-qt-test',
          invocationNum: 0
        });
        assert.strictEqual(plugin.hookBridge.state, 'working');
        await sleep(110);

        const countApproveBefore = receivedFromPlugin.filter(
          (m) => m.cmd === 'state' && m.param.statelist[0].uuid === 'com.ulanzi.ulanzideck.antigravity.approve'
        ).length;

        await runHookCliScript(bridgePort, {
          hookEventName: 'PreToolUse',
          conversationId: 'conv-qt-test',
          toolCall: { id: 't1', name: 'run_command', args: { CommandLine: 'pnpm install', BypassSandbox: true } }
        });

        await sleep(220);
        assert.strictEqual(plugin.hookBridge.state, 'waiting_approval');
        const countApproveAfter = receivedFromPlugin.filter(
          (m) => m.cmd === 'state' && m.param.statelist[0].uuid === 'com.ulanzi.ulanzideck.antigravity.approve'
        ).length;
        assert.ok(countApproveAfter >= countApproveBefore + 2, 'APPROVE blinks autonomously via type:2 runtime PNGs');

        // Simulate D200X keydown -> keyup -> trailing run on Approve (must deduplicate to 1 execution!)
        sendToPlugin({ cmd: 'keydown', uuid: 'com.ulanzi.ulanzideck.antigravity.approve', key: 0, actionid: '501' });
        await sleep(20);
        sendToPlugin({ cmd: 'keyup', uuid: 'com.ulanzi.ulanzideck.antigravity.approve', key: 0, actionid: '501' });
        sendToPlugin({ cmd: 'run', uuid: 'com.ulanzi.ulanzideck.antigravity.approve', key: 0, actionid: '501' });
        await sleep(60);
        assert.strictEqual(dispatchedCalls.length, 1, 'keydown+keyup+run deduplicated to exactly 1 keystroke');
        const expectedApproveKey = process.platform === 'darwin' ? 'Opt+Enter' : 'Alt+Enter';
        assert.strictEqual(dispatchedCalls[0].shortcut, expectedApproveKey, 'Approve uses official Alt+Enter / Opt+Enter');

        // Verify legacy v1 saved buttons migrate automatically to Antigravity 2.0 v2 defaults!
        const migratedModel = plugin.resolveConfig(
          'com.ulanzi.ulanzideck.antigravity.model',
          'com.ulanzi.ulanzideck.antigravity.model___9___599',
          { shortcut: 'Palette:Model' } // no schemaVersion -> v1 legacy!
        );
        assert.strictEqual(migratedModel.shortcut, process.platform === 'darwin' ? 'Cmd+/' : 'Ctrl+/');

        const customModelV2 = plugin.resolveConfig(
          'com.ulanzi.ulanzideck.antigravity.model',
          'com.ulanzi.ulanzideck.antigravity.model___10___600',
          { schemaVersion: 2, shortcut: 'Palette:Model' } // explicit v2 user choice -> preserved!
        );
        assert.strictEqual(customModelV2.shortcut, 'Palette:Model');

        // Verify Voice Mode 1: Single-Click Toggle (default — never fires again on keyUp!)
        sendToPlugin({
          cmd: 'add',
          uuid: 'com.ulanzi.ulanzideck.antigravity.voice',
          key: 4,
          actionid: '505',
          param: { voiceMode: 'toggle', autoFocus: true }
        });
        await sleep(50);

        const voiceCtx = 'com.ulanzi.ulanzideck.antigravity.voice___4___505';
        const expectedVoiceKey = process.platform === 'darwin' ? 'Cmd+M' : 'Ctrl+M';

        // Toggle Click 1: Ulanzi sends `run` on press, then `keyup` 250ms later on release
        sendToPlugin({ cmd: 'run', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        await sleep(250);
        sendToPlugin({ cmd: 'keyup', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        await sleep(60);

        assert.strictEqual(dispatchedCalls.length, 2, 'Toggle click 1 (run + keyup) fired shortcut ONLY ONCE');
        assert.strictEqual(dispatchedCalls[1].shortcut, expectedVoiceKey);
        assert.strictEqual(dispatchedCalls[1].opts.autoFocus, true, 'autoFocus preserved on Voice');
        assert.strictEqual(plugin.contexts.get(voiceCtx).runtime.isListening, true, 'Voice stays LISTENING after releasing button');

        // Toggle Click 2: Ulanzi sends `keydown` + `run` on press, then `keyup` 250ms later on release
        sendToPlugin({ cmd: 'keydown', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        await sleep(10);
        sendToPlugin({ cmd: 'run', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        await sleep(250);
        sendToPlugin({ cmd: 'keyup', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        await sleep(60);

        assert.strictEqual(dispatchedCalls.length, 3, 'Toggle click 2 (keydown + run + keyup) fired shortcut ONLY ONCE');
        assert.strictEqual(plugin.contexts.get(voiceCtx).runtime.isListening, false, 'Voice toggled OFF on 2nd click');

        // Verify Voice Mode 2: Push-to-Talk (`voiceMode: 'ptt'` + `autoSubmitOnStop: true`)
        sendToPlugin({
          cmd: 'paramfromplugin',
          uuid: 'com.ulanzi.ulanzideck.antigravity.voice',
          key: 4,
          actionid: '505',
          param: { voiceMode: 'ptt', autoFocus: true, autoSubmitOnStop: true }
        });
        await sleep(40);

        // User holds button down (`keydown` + `run` arrive on press) -> must start ONCE and stay LISTENING while held!
        sendToPlugin({ cmd: 'keydown', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        sendToPlugin({ cmd: 'run', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        await sleep(180);
        assert.strictEqual(dispatchedCalls.length, 4, 'PTT hold started recording ONCE despite keydown+run');
        assert.strictEqual(plugin.contexts.get(voiceCtx).runtime.isListening, true, 'PTT is LISTENING while button is held');

        // User releases button (`keyup` + optional trailing `run`) -> stops recording & auto-submits!
        sendToPlugin({ cmd: 'keyup', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        sendToPlugin({ cmd: 'run', uuid: 'com.ulanzi.ulanzideck.antigravity.voice', key: 4, actionid: '505' });
        await sleep(60);
        assert.strictEqual(dispatchedCalls.length, 5, 'PTT release stopped recording ONCE');
        assert.strictEqual(dispatchedCalls[4].shortcut, `Seq:${expectedVoiceKey},200ms,Enter`);
        assert.strictEqual(plugin.contexts.get(voiceCtx).runtime.isListening, false, 'PTT returned to IDLE on release');

        // Verify Smart Knob Workflows Carousel (`/plan`, `/boost`, `/goal`, `/grill-me`, `/compact`...)
        sendToPlugin({
          cmd: 'add',
          uuid: 'com.ulanzi.ulanzideck.antigravity.knob',
          key: 5,
          actionid: '506',
          param: {} // defaults to `workflows` profile starting at index 0 (`/plan`)
        });
        await sleep(50);
        const knobCtx = 'com.ulanzi.ulanzideck.antigravity.knob___5___506';
        assert.strictEqual(plugin.contexts.get(knobCtx).runtime.workflowIdx, 0);

        // 1) Rotate right (`rotateEvent: "right"`) -> moves from `/plan` (0) to `/boost` (1) WITHOUT dispatching any keystroke!
        sendToPlugin({
          cmd: 'dialrotate',
          uuid: 'com.ulanzi.ulanzideck.antigravity.knob',
          key: 5,
          actionid: '506',
          rotateEvent: 'right'
        });
        await sleep(50);
        assert.strictEqual(plugin.contexts.get(knobCtx).runtime.workflowIdx, 1, 'Rotated to /boost');
        assert.strictEqual(dispatchedCalls.length, 5, 'Rotating workflow carousel does not dispatch keystrokes prematurely');

        // 2) Short-click Knob -> inserts `Type:/boost ` into Antigravity chat!
        sendToPlugin({ cmd: 'dialdown', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(15);
        sendToPlugin({ cmd: 'dialup', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(60);
        assert.strictEqual(dispatchedCalls.length, 6);
        assert.strictEqual(dispatchedCalls[5].shortcut, 'Type:/boost ');

        // 3) Long-press Knob (>55ms) -> inserts `Type:/boost ` AND opens Voice Recording (`Ctrl+M` / `Cmd+M`)!
        sendToPlugin({ cmd: 'dialdown', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(80);
        sendToPlugin({ cmd: 'dialup', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(220);
        assert.strictEqual(dispatchedCalls.length, 8, 'Hold on workflow knob inserted mode + triggered native Voice Mic!');
        assert.strictEqual(dispatchedCalls[6].shortcut, 'Type:/boost ');
        assert.strictEqual(dispatchedCalls[7].shortcut, expectedVoiceKey);

        // 4) Rotate 3 steps clockwise to `/compact` (index 4) and short-click -> executes `Slash:/compact` (with Enter)!
        //    Also verify `planfast` button mirrors the Knob's selected workflow live!
        sendToPlugin({
          cmd: 'add',
          uuid: 'com.ulanzi.ulanzideck.antigravity.planfast',
          key: 6,
          actionid: '507',
          param: {}
        });
        await sleep(40);
        const planFastStatesBefore = receivedFromPlugin.filter(
          (m) => m.cmd === 'state' && m.param.statelist[0].uuid === 'com.ulanzi.ulanzideck.antigravity.planfast'
        ).length;

        for (let r = 0; r < 3; r++) {
          sendToPlugin({ cmd: 'dialrotate', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506', rotateEvent: 'right' });
        }
        await sleep(95);
        assert.strictEqual(plugin.contexts.get(knobCtx).runtime.workflowIdx, 4, 'Rotated to /compact');
        const planFastStatesAfter = receivedFromPlugin.filter(
          (m) => m.cmd === 'state' && m.param.statelist[0].uuid === 'com.ulanzi.ulanzideck.antigravity.planfast'
        ).length;
        assert.ok(planFastStatesAfter > planFastStatesBefore, 'Rotating workflow knob synced new PNG state to planfast key');

        sendToPlugin({ cmd: 'dialdown', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(15);
        sendToPlugin({ cmd: 'dialup', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(60);
        assert.strictEqual(dispatchedCalls.length, 9);
        assert.strictEqual(dispatchedCalls[8].shortcut, 'Slash:/compact');

        // 5) Simulate Ulanzi Studio Qt sending `run` on knob press + `keyup` 120ms later on release -> must NOT double-fire!
        await sleep(95);
        sendToPlugin({ cmd: 'run', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(120);
        sendToPlugin({ cmd: 'keyup', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(60);
        assert.strictEqual(dispatchedCalls.length, 10, 'Knob run+keyup deduplicated to a single action');

        // 6) Verify 3-in-1 (`tri`) profile: D200X push-and-turn (`hold-right`) & hold-click switch Scroll -> Chats -> Workflows!
        sendToPlugin({
          cmd: 'paramfromplugin',
          uuid: 'com.ulanzi.ulanzideck.antigravity.knob',
          key: 5,
          actionid: '506',
          param: { knobProfile: 'tri' }
        });
        await sleep(40);
        assert.strictEqual(plugin.contexts.get(knobCtx).runtime.knobLayer, 'scroll');
        sendToPlugin({ cmd: 'run', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506', rotateEvent: 'hold-right' });
        await sleep(40);
        assert.strictEqual(plugin.contexts.get(knobCtx).runtime.knobLayer, 'chats', 'hold-right switched to chats');
        sendToPlugin({ cmd: 'dialdown', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(80);
        sendToPlugin({ cmd: 'dialup', uuid: 'com.ulanzi.ulanzideck.antigravity.knob', key: 5, actionid: '506' });
        await sleep(40);
        assert.strictEqual(plugin.contexts.get(knobCtx).runtime.knobLayer, 'workflows', 'long-press switched to workflows');

        await runHookCliScript(bridgePort, {
          hookEventName: 'Stop',
          conversationId: 'conv-qt-test',
          terminationReason: 'NO_TOOL_CALL'
        });
        assert.strictEqual(plugin.hookBridge.state, 'done');

        plugin.stop();
        if (clientSocket) clientSocket.destroy();
        server.close(() => {
          console.log('✓ Ulanzi Studio Qt runtime PNG delivery, setactive ACK, deduplication & Live Hooks verified');
          resolve();
        });
      } catch (err) {
        cleanupAndFail(err);
      }
    }

    function onPluginMessage(msg) {
      try {
        if (stage === 0 && msg.cmd === 'connected') {
          stage = 1;
          sendToPlugin({ code: 0, cmd: 'connected', uuid: PLUGIN_UUID });
          sendToPlugin({ cmd: 'add', uuid: 'com.ulanzi.ulanzideck.antigravity.approve', key: 0, actionid: '501', param: {} });
          sendToPlugin({ cmd: 'add', uuid: 'com.ulanzi.ulanzideck.antigravity.reject', key: 1, actionid: '502', param: {} });
          sendToPlugin({ cmd: 'add', uuid: 'com.ulanzi.ulanzideck.antigravity.stop', key: 2, actionid: '503', param: {} });
          sendToPlugin({ cmd: 'add', uuid: 'com.ulanzi.ulanzideck.antigravity.status', key: 3, actionid: '504', param: {} });
          return;
        }
        const stateUpdates = receivedFromPlugin.filter((m) => m.cmd === 'state');
        if (stage === 1 && stateUpdates.length >= 4) {
          stage = 2;
          runLiveScenario();
        }
      } catch (err) {
        cleanupAndFail(err);
      }
    }

    function cleanupAndFail(err) {
      if (plugin) plugin.stop();
      if (clientSocket) clientSocket.destroy();
      server.close(() => reject(err));
    }

    server.listen(0, '127.0.0.1', async () => {
      const { port } = server.address();
      plugin = createPluginInstance({
        wsUrl: `ws://127.0.0.1:${port}`,
        bridgePort: 0,
        approvalDetectMs: 60,
        alertPulseMs: 55,
        clockTickMs: 70,
        doneHoldMs: 500,
        longPressMs: 55,
        autoReconnect: false,
        warmWorker: false,
        dispatchShortcut: async (shortcut, opts) => {
          dispatchedCalls.push({ shortcut, opts });
          return { ok: true, focused: true };
        }
      });
      await plugin.start();
    });
  });
}

(async () => {
  try {
    generateInspectorEntryPages();
    generateAndVerifyAssets();
    verifyManifestAndLocales();
    verifyHooksConfigInstaller();
    verifyKeystrokeAndD200xRotate();
    await verifyWin32WorkerCompilation();
    await verifyLiveHooksAndQtRuntimeDelivery();
    console.log('\nAll Ulanzi Studio Qt compatibility & Live Hook checks passed!');
  } catch (err) {
    console.error('Verification failed:', err);
    process.exit(1);
  }
})();
