'use strict';

/**
 * POC Live Terminal Demo (`node poc-live-demo.js`)
 * Spins up a simulated Ulanzi Studio Deck console in the terminal, connects the real
 * `plugin.js` + `hook-bridge.js`, and replays a full realistic Antigravity coding turn
 * via real `agy-ulanzi-hook.js` invocations so you can inspect every frame sent to the Deck.
 */

const http = require('http');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');

const PLUGIN_DIR = path.join(__dirname, 'com.ulanzi.antigravity.ulanziPlugin');
const HOOK_SCRIPT = path.join(PLUGIN_DIR, 'hooks', 'agy-ulanzi-hook.js');
const { createPluginInstance, PLUGIN_UUID } = require(path.join(PLUGIN_DIR, 'plugin'));

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function sendHook(bridgePort, payload) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [HOOK_SCRIPT], {
      env: { ...process.env, ULANZI_AGY_BRIDGE_PORT: String(bridgePort) },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    child.on('error', reject);
    child.on('close', () => resolve());
    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

function createServerFrame(obj) {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  const header = payload.length < 126
    ? Buffer.from([0x81, payload.length])
    : Buffer.from([0x81, 126, (payload.length >> 8) & 0xff, payload.length & 0xff]);
  return Buffer.concat([header, payload]);
}

function parseClientFrames(buffer, onJson) {
  let offset = 0;
  while (buffer.length - offset >= 2) {
    const b1 = buffer[offset + 1];
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let pos = offset + 2;
    if (len === 126) {
      if (buffer.length < pos + 2) break;
      len = buffer.readUInt16BE(pos);
      pos += 2;
    }
    const mask = masked ? buffer.slice(pos, pos + 4) : null;
    if (masked) pos += 4;
    if (buffer.length < pos + len) break;
    const data = Buffer.from(buffer.slice(pos, pos + len));
    if (masked && mask) {
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
    }
    offset = pos + len;
    if ((buffer[offset - len - (masked ? 6 : 2)] & 0x0f) === 0x01 || true) {
      try { onJson(JSON.parse(data.toString('utf8'))); } catch {}
    }
  }
  return buffer.slice(offset);
}

(async () => {
  console.log('=== Ulanzi Antigravity Deck — Real Backend POC ===\n');
  let deckSocket = null;
  const keyNames = {
    '0': 'APPROVE',
    '1': 'REJECT ',
    '2': 'STOP   ',
    '3': 'STATUS '
  };

  const server = http.createServer();
  server.on('upgrade', (req, socket) => {
    deckSocket = socket;
    const accept = crypto
      .createHash('sha1')
      .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');
    socket.write(
      ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n')
    );

    let buf = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      buf = parseClientFrames(buf, (msg) => {
        if (msg.cmd === 'connected') {
          socket.write(createServerFrame({ code: 0, cmd: 'connected', uuid: PLUGIN_UUID }));
          socket.write(createServerFrame({ cmd: 'add', uuid: 'com.ulanzi.ulanzistudio.antigravity.approve', key: '0', actionid: '1', param: {} }));
          socket.write(createServerFrame({ cmd: 'add', uuid: 'com.ulanzi.ulanzistudio.antigravity.reject', key: '1', actionid: '2', param: {} }));
          socket.write(createServerFrame({ cmd: 'add', uuid: 'com.ulanzi.ulanzistudio.antigravity.stop', key: '2', actionid: '3', param: {} }));
          socket.write(createServerFrame({ cmd: 'add', uuid: 'com.ulanzi.ulanzistudio.antigravity.status', key: '3', actionid: '4', param: {} }));
        } else if (msg.cmd === 'state') {
          const item = msg.param.statelist[0];
          const snap = plugin.hookBridge.getSnapshot();
          console.log(
            `  [LCD Key ${item.key} ${keyNames[item.key]}] state=${item.state} | PNG=${Math.round(Buffer.from(item.data, 'base64').length / 1024)}KB | Bridge=${snap.state.toUpperCase()} (${snap.activity} ${snap.elapsedFormatted})`
          );
        }
      });
    });
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const wsPort = server.address().port;

  const plugin = createPluginInstance({
    wsUrl: `ws://127.0.0.1:${wsPort}`,
    bridgePort: 0,
    approvalDetectMs: 120,
    alertPulseMs: 180,
    clockTickMs: 250,
    autoReconnect: false,
    warmWorker: false,
    dispatchShortcut: async (sc) => {
      console.log(`  >>> [OS Keystroke Dispatched to Antigravity]: ${sc}`);
      return { ok: true, focused: true };
    }
  });

  await plugin.start();
  await sleep(150);
  const bPort = plugin.hookBridge.boundPort;

  console.log('\n1) Antigravity starts turn (Hook: PreInvocation)...');
  await sendHook(bPort, { hookEventName: 'PreInvocation', conversationId: 'poc-1', invocationNum: 0 });
  await sleep(320);

  console.log('\n2) Antigravity requests unsandboxed command (Hook: PreToolUse BypassSandbox=true)...');
  await sendHook(bPort, {
    hookEventName: 'PreToolUse',
    conversationId: 'poc-1',
    toolCall: { id: 't1', name: 'run_command', args: { CommandLine: 'pnpm install', BypassSandbox: true } }
  });
  await sleep(520);

  console.log('\n3) User presses physical [APPROVE] key on Ulanzi Deck...');
  deckSocket.write(createServerFrame({ cmd: 'run', uuid: 'com.ulanzi.ulanzistudio.antigravity.approve', key: '0', actionid: '1', param: {} }));
  await sleep(260);

  console.log('\n4) Antigravity finishes task (Hook: Stop NO_TOOL_CALL)...');
  await sendHook(bPort, { hookEventName: 'Stop', conversationId: 'poc-1', terminationReason: 'NO_TOOL_CALL' });
  await sleep(150);

  plugin.stop();
  if (deckSocket) deckSocket.destroy();
  server.close(() => {
    console.log('\n=== POC Completed Successfully ===');
  });
})();
