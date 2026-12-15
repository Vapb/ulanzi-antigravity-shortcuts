'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { WsClient } = require('./ws-client');

const PLUGIN_ROOT = path.resolve(__dirname, '..');
const RUNTIME_DIR = path.join(PLUGIN_ROOT, 'assets', 'runtime');

function parseRuntimeArgs(argv = process.argv.slice(2), env = process.env) {
  let host = env.ULANZI_HOST || '127.0.0.1';
  let port = Number(env.ULANZI_PORT) || 3906;
  let language = env.ULANZI_LANG || 'pt-BR';
  let uuid = env.ULANZI_UUID || 'com.ulanzi.ulanzideck.antigravity';

  if (env.ULANZI_WS_URL) {
    try {
      const parsed = new URL(env.ULANZI_WS_URL);
      host = parsed.hostname || host;
      port = Number(parsed.port) || port;
    } catch {}
  }

  let positionalIdx = 0;
  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || '');
    if ((arg === '-port' || arg === '--port') && argv[i + 1]) {
      port = Number(argv[++i]) || port;
    } else if ((arg === '-address' || arg === '--host' || arg === '-host') && argv[i + 1]) {
      host = argv[++i];
    } else if ((arg === '-pluginUUID' || arg === '--uuid' || arg === '-uuid') && argv[i + 1]) {
      uuid = argv[++i];
    } else if ((arg === '-language' || arg === '--lang') && argv[i + 1]) {
      language = argv[++i];
    } else if (!arg.startsWith('-')) {
      // Ulanzi Studio invokes: `node plugin.js <host> <port> <lang> <appVersion>`
      if (positionalIdx === 0 && (/^(\d{1,3}\.){3}\d{1,3}$/.test(arg) || arg === 'localhost')) {
        host = arg;
      } else if (positionalIdx <= 1 && /^\d+$/.test(arg)) {
        port = Number(arg);
      } else if (arg.startsWith('com.')) {
        uuid = arg;
      } else if (/^[a-z]{2}([_-][A-Z]{2})?$/i.test(arg)) {
        language = arg;
      }
      positionalIdx++;
    }
  }

  return {
    host,
    port,
    language,
    uuid,
    wsUrl: `ws://${host}:${port}`
  };
}

function extractDialTicks(msg, param) {
  // Real Ulanzi D200X hardware sends `rotateEvent: "right" | "left" | "hold-right" | "hold-left"`
  const rotEv = String((msg && msg.rotateEvent) || (param && param.rotateEvent) || '').toLowerCase();
  if (rotEv === 'right' || rotEv === 'hold-right') return 1;
  if (rotEv === 'left' || rotEv === 'hold-left') return -1;

  const candidates = [
    msg && msg.ticks,
    param && param.ticks,
    msg && msg.payload && msg.payload.ticks,
    msg && msg.steps,
    param && param.steps,
    msg && msg.delta,
    param && param.delta
  ];

  for (const val of candidates) {
    if (typeof val === 'number' && !Number.isNaN(val) && val !== 0) {
      return val;
    }
    if (typeof val === 'string' && val.trim() !== '' && !Number.isNaN(Number(val)) && Number(val) !== 0) {
      return Number(val);
    }
  }

  const dirRaw = (param && param.direction) !== undefined ? param.direction : (msg && msg.direction);
  if (dirRaw !== undefined) {
    const d = String(dirRaw).toLowerCase();
    if (d === 'left' || d === 'ccw' || d === 'up' || d === '-1' || d === 'counterclockwise') return -1;
    if (d === 'right' || d === 'cw' || d === 'down' || d === '1' || d === 'clockwise') return 1;
  }

  return 0;
}

function encodeContext(msg) {
  if (!msg) return '';
  if (typeof msg === 'string') return msg;
  if (msg.context) return String(msg.context);
  const uuid = msg.action || msg.uuid || '';
  const key = msg.key !== undefined ? msg.key : '0';
  const actionid = msg.actionid !== undefined ? msg.actionid : '0';
  return `${uuid}___${key}___${actionid}`;
}

function decodeContext(context) {
  if (!context || typeof context !== 'string') {
    return { uuid: '', key: '0', actionid: '0' };
  }
  const parts = context.split('___');
  return {
    uuid: parts[0] || '',
    key: parts[1] !== undefined ? parts[1] : '0',
    actionid: parts[2] !== undefined ? parts[2] : '0'
  };
}

/**
 * Protocol adapter matching Ulanzi Studio v2.1+ (Qt QPixmapCache runtime PNG paths,
 * `setactive` acknowledgement, and D200X `rotateEvent`).
 */
class UlanziPluginAdapter extends EventEmitter {
  constructor(options = {}) {
    super();
    const runtime = parseRuntimeArgs(options.argv, options.env);
    this.uuid = options.uuid || runtime.uuid;
    this.wsUrl = options.wsUrl || runtime.wsUrl;
    this.language = runtime.language;
    this.autoReconnect = options.autoReconnect !== false;
    this.runtimeDir = options.runtimeDir || RUNTIME_DIR;
    this.ws = null;
    this._reconnectDelay = 1500;
    this._reconnectTimer = null;
    this._stopped = false;
    this._protocolMode = 'ulanzi-cmd';
    this._runtimeFiles = new Map(); // context -> { file, hash }

    this._initRuntimeDir();
  }

  _initRuntimeDir() {
    try {
      fs.mkdirSync(this.runtimeDir, { recursive: true });
      for (const file of fs.readdirSync(this.runtimeDir)) {
        if (file.endsWith('.png')) {
          try {
            fs.unlinkSync(path.join(this.runtimeDir, file));
          } catch {}
        }
      }
    } catch {}
  }

  start() {
    this._stopped = false;
    this._connect();
  }

  stop() {
    this._stopped = true;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  _connect() {
    if (this._stopped) return;
    this.ws = new WsClient(this.wsUrl);

    this.ws.on('open', () => {
      this._reconnectDelay = 1500;
      this.ws.sendJson({
        uuid: this.uuid,
        cmd: 'connected',
        code: 0
      });
      this.emit('connected');
    });

    this.ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      this._routeMessage(msg);
    });

    this.ws.on('error', (err) => {
      this.emit('error', err);
    });

    this.ws.on('close', () => {
      this.emit('disconnected');
      if (!this._stopped && this.autoReconnect) {
        const delay = this._reconnectDelay;
        this._reconnectDelay = Math.min(this._reconnectDelay * 2, 10000);
        this._reconnectTimer = setTimeout(() => this._connect(), delay);
      }
    });

    this.ws.connect();
  }

  _routeMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.event && !msg.cmd) {
      this._protocolMode = 'ulanzi-event';
    } else if (msg.cmd) {
      this._protocolMode = 'ulanzi-cmd';
    }

    const type = String(msg.cmd || msg.event || '').toLowerCase();
    const context = encodeContext(msg);
    const decoded = decodeContext(context);
    const actionUuid = msg.action || decoded.uuid || msg.uuid || '';
    const param = msg.param || (msg.payload && msg.payload.settings) || msg.payload || {};

    if (type === 'connected') {
      if (msg.code === undefined) {
        this.ws.sendJson({ uuid: this.uuid, cmd: 'connected', code: 0 });
      }
      return;
    }

    // Ulanzi Studio page/profile activation handshake
    if (type === 'setactive') {
      if (msg.active === true && this.ws && this.ws.connected) {
        this.ws.sendJson({
          uuid: msg.uuid || this.uuid,
          cmd: 'setactive',
          code: 0,
          active: true,
          key: msg.key,
          actionid: msg.actionid
        });
      }
      this.emit('setActive', {
        type,
        actionUuid,
        context,
        key: msg.key,
        actionid: msg.actionid,
        active: msg.active
      });
      return;
    }

    // Preserve numeric/original key & actionid types for Ulanzi Studio statelist matching
    const rawKey = msg.key !== undefined ? msg.key : decoded.key;
    const rawActionId = msg.actionid !== undefined ? msg.actionid : decoded.actionid;

    const normalized = {
      type,
      actionUuid,
      context,
      key: rawKey,
      actionid: rawActionId,
      param,
      raw: msg
    };

    if (type === 'add' || type === 'willappear') {
      if (Array.isArray(msg.param)) {
        for (const item of msg.param) {
          if (!item || typeof item !== 'object') continue;
          const itemUuid = item.action || item.uuid || actionUuid;
          const itemCtx = encodeContext({
            uuid: itemUuid,
            key: item.key !== undefined ? item.key : rawKey,
            actionid: item.actionid !== undefined ? item.actionid : rawActionId,
            context: item.context
          });
          this.emit('add', {
            type,
            actionUuid: itemUuid,
            context: itemCtx,
            key: item.key !== undefined ? item.key : rawKey,
            actionid: item.actionid !== undefined ? item.actionid : rawActionId,
            param: item.param || {},
            raw: item
          });
        }
      } else {
        this.emit('add', normalized);
      }
    } else if (
      type === 'dialrotate' ||
      type === 'didreceivedialrotate' ||
      type === 'rotate' ||
      type === 'knobrotate' ||
      type === 'encoderrotate'
    ) {
      normalized.ticks = extractDialTicks(msg, param) || 1;
      normalized.pressed = Boolean(
        (param && param.pressed) ||
          (msg.payload && msg.payload.pressed) ||
          msg.pressed ||
          String(msg.rotateEvent || '').startsWith('hold-')
      );
      this.emit('dialRotate', normalized);
    } else if (type === 'dialdown' || type === 'didreceivedialdown' || type === 'knobdown') {
      this.emit('dialDown', normalized);
    } else if (type === 'dialup' || type === 'didreceivedialup' || type === 'knobup') {
      this.emit('dialUp', normalized);
    } else if (type === 'dialpress' || type === 'knobpress' || type === 'tap' || type === 'touchtap') {
      this.emit('dialPress', normalized);
    } else if (type === 'run') {
      const ticks = extractDialTicks(msg, param);
      if (ticks !== 0) {
        normalized.ticks = ticks;
        normalized.pressed = Boolean(
          (param && param.pressed) ||
            (msg.payload && msg.payload.pressed) ||
            msg.pressed ||
            String(msg.rotateEvent || (param && param.rotateEvent) || '').toLowerCase().startsWith('hold-')
        );
        this.emit('dialRotate', normalized);
      } else {
        this.emit('run', normalized);
      }
    } else if (type === 'keydown') {
      this.emit('keyDown', normalized);
    } else if (type === 'keyup') {
      this.emit('keyUp', normalized);
    } else if (type === 'clear' || type === 'willdisappear') {
      this.emit('clear', normalized);
    } else if (
      type === 'paramfromapp' ||
      type === 'paramfromplugin' ||
      type === 'didreceivesettings' ||
      type === 'sendtoplugin'
    ) {
      this.emit('settings', normalized);
    } else {
      this.emit('rawMessage', normalized);
    }
  }

  /**
   * Push a rendered PNG Buffer (or base64 data URI) to a Ulanzi Deck key/knob.
   * Uses `type: 2` (`assets/runtime/k_<id>_<hash>.png`) just like verified Ulanzi Studio Qt plugins
   * so Qt's QPixmapCache always displays crisp updated icons immediately.
   */
  setKeyPngBuffer(context, pngInput, options = {}) {
    if (!this.ws || !this.ws.connected) return false;
    const pngBuf = Buffer.isBuffer(pngInput)
      ? pngInput
      : Buffer.from(String(pngInput).replace(/^data:image\/[a-z+]+;base64,/i, ''), 'base64');

    const decoded = decodeContext(context);
    const actionUuid = options.actionUuid || decoded.uuid;
    const key = options.key !== undefined ? options.key : ( /^\d+$/.test(decoded.key) ? Number(decoded.key) : decoded.key );
    const actionid = options.actionid !== undefined ? options.actionid : decoded.actionid;
    const forcePush = Boolean(options.forcePush);

    if (this._protocolMode === 'ulanzi-event') {
      const dataUri = `data:image/png;base64,${pngBuf.toString('base64')}`;
      return this.ws.sendJson({
        event: 'setImage',
        context,
        payload: { isDefault: false, image: dataUri }
      });
    }

    const hash = crypto.createHash('md5').update(pngBuf).digest('hex').slice(0, 8);
    const prev = this._runtimeFiles.get(context);
    if (!forcePush && prev && prev.hash === hash && prev.file) {
      return true;
    }

    const safeId = crypto.createHash('md5').update(context).digest('hex').slice(0, 10);
    const suffix = forcePush ? `${hash}_${Date.now() % 1000}` : hash;
    const filename = `k_${safeId}_${suffix}.png`;
    const fullPath = path.join(this.runtimeDir, filename);

    try {
      fs.mkdirSync(this.runtimeDir, { recursive: true });
      fs.writeFileSync(fullPath, pngBuf);
    } catch {
      // Fallback to inline type 1 base64 if disk write ever fails
      return this.ws.sendJson({
        uuid: this.uuid,
        cmd: 'state',
        param: {
          statelist: [
            {
              uuid: actionUuid,
              key,
              actionid,
              type: 1,
              state: options.stateIndex || 0,
              data: pngBuf.toString('base64')
            }
          ]
        }
      });
    }

    this._runtimeFiles.set(context, { file: filename, hash });

    const sent = this.ws.sendJson({
      uuid: this.uuid,
      cmd: 'state',
      param: {
        statelist: [
          {
            uuid: actionUuid,
            actionid,
            key,
            type: 2,
            path: `assets/runtime/${filename}`
          }
        ]
      }
    });

    if (prev && prev.file && prev.file !== filename) {
      const oldPath = path.join(this.runtimeDir, prev.file);
      setTimeout(() => {
        try {
          fs.unlinkSync(oldPath);
        } catch {}
      }, 1500);
    }

    return sent;
  }

  setBaseDataIcon(context, dataUri, stateIndex = 0) {
    return this.setKeyPngBuffer(context, dataUri, { stateIndex });
  }

  cleanupContextFile(context) {
    const prev = this._runtimeFiles.get(context);
    if (prev && prev.file) {
      try {
        fs.unlinkSync(path.join(this.runtimeDir, prev.file));
      } catch {}
      this._runtimeFiles.delete(context);
    }
  }
}

module.exports = {
  parseRuntimeArgs,
  extractDialTicks,
  encodeContext,
  decodeContext,
  UlanziPluginAdapter
};
