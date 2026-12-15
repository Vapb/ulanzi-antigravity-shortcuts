'use strict';

const net = require('net');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * Zero-dependency RFC-6455 WebSocket client for Ulanzi Studio (127.0.0.1:3906).
 */
class WsClient extends EventEmitter {
  constructor(url = 'ws://127.0.0.1:3906') {
    super();
    const parsed = new URL(url);
    this.url = url;
    this.host = parsed.hostname || '127.0.0.1';
    this.port = Number(parsed.port) || 3906;
    this.path = (parsed.pathname || '/') + (parsed.search || '');
    this.socket = null;
    this.connected = false;
    this._buffer = Buffer.alloc(0);
    this._handshakeDone = false;
    this._expectedAccept = '';
    this._fragments = [];
    this._fragmentOpcode = null;
  }

  connect() {
    if (this.socket) {
      this.close();
    }

    const key = crypto.randomBytes(16).toString('base64');
    this._expectedAccept = crypto
      .createHash('sha1')
      .update(key + WS_GUID)
      .digest('base64');

    this._buffer = Buffer.alloc(0);
    this._handshakeDone = false;
    this._fragments = [];
    this._fragmentOpcode = null;

    this.socket = net.createConnection({ host: this.host, port: this.port }, () => {
      const headers = [
        `GET ${this.path} HTTP/1.1`,
        `Host: ${this.host}:${this.port}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`,
        'Sec-WebSocket-Version: 13',
        '',
        ''
      ].join('\r\n');
      this.socket.write(headers);
    });

    this.socket.on('data', (chunk) => this._onData(chunk));
    this.socket.on('error', (err) => this.emit('error', err));
    this.socket.on('close', (hadError) => {
      const wasConnected = this.connected;
      this.connected = false;
      this._handshakeDone = false;
      this.emit('close', { hadError, wasConnected });
    });
  }

  send(data) {
    if (!this.connected || !this.socket || this.socket.destroyed) {
      return false;
    }
    const payload = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
    const opcode = Buffer.isBuffer(data) ? 0x02 : 0x01;
    this._sendFrame(opcode, payload);
    return true;
  }

  sendJson(obj) {
    return this.send(JSON.stringify(obj));
  }

  close(code = 1000, reason = '') {
    if (this.socket && !this.socket.destroyed) {
      if (this.connected) {
        const reasonBuf = Buffer.from(reason, 'utf8');
        const payload = Buffer.alloc(2 + reasonBuf.length);
        payload.writeUInt16BE(code, 0);
        reasonBuf.copy(payload, 2);
        this._sendFrame(0x08, payload);
      }
      this.socket.end();
      this.socket.destroy();
    }
    this.connected = false;
    this._handshakeDone = false;
  }

  _onData(chunk) {
    this._buffer = Buffer.concat([this._buffer, chunk]);

    if (!this._handshakeDone) {
      const headerEnd = this._buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return;

      const rawHeaders = this._buffer.slice(0, headerEnd).toString('utf8');
      this._buffer = this._buffer.slice(headerEnd + 4);

      const lines = rawHeaders.split('\r\n');
      const statusLine = lines[0] || '';
      if (!statusLine.includes('101')) {
        this.emit('error', new Error(`WebSocket handshake failed: ${statusLine}`));
        this.close();
        return;
      }

      const acceptLine = lines.find((l) => l.toLowerCase().startsWith('sec-websocket-accept:'));
      const acceptVal = acceptLine ? acceptLine.split(':')[1].trim() : '';
      if (acceptVal !== this._expectedAccept) {
        this.emit('error', new Error('Invalid Sec-WebSocket-Accept header'));
        this.close();
        return;
      }

      this._handshakeDone = true;
      this.connected = true;
      this.emit('open');
    }

    this._parseFrames();
  }

  _parseFrames() {
    while (this._buffer.length >= 2) {
      const b0 = this._buffer[0];
      const b1 = this._buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this._buffer.length < offset + 2) return;
        payloadLen = this._buffer.readUInt16BE(offset);
        offset += 2;
      } else if (payloadLen === 127) {
        if (this._buffer.length < offset + 8) return;
        const high = this._buffer.readUInt32BE(offset);
        const low = this._buffer.readUInt32BE(offset + 4);
        payloadLen = high * 0x100000000 + low;
        offset += 8;
      }

      let maskKey = null;
      if (masked) {
        if (this._buffer.length < offset + 4) return;
        maskKey = this._buffer.slice(offset, offset + 4);
        offset += 4;
      }

      if (this._buffer.length < offset + payloadLen) return;

      let payload = this._buffer.slice(offset, offset + payloadLen);
      this._buffer = this._buffer.slice(offset + payloadLen);

      if (masked && maskKey) {
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i % 4];
        }
      }

      this._handleFrame(fin, opcode, payload);
    }
  }

  _handleFrame(fin, opcode, payload) {
    if (opcode === 0x08) {
      this.close();
      return;
    }
    if (opcode === 0x09) {
      this._sendFrame(0x0a, payload);
      return;
    }
    if (opcode === 0x0a) {
      return;
    }

    if (opcode === 0x00) {
      this._fragments.push(payload);
      if (fin) {
        const full = Buffer.concat(this._fragments);
        const origOpcode = this._fragmentOpcode;
        this._fragments = [];
        this._fragmentOpcode = null;
        this._emitMessage(origOpcode, full);
      }
      return;
    }

    if (!fin) {
      this._fragmentOpcode = opcode;
      this._fragments = [payload];
      return;
    }

    this._emitMessage(opcode, payload);
  }

  _emitMessage(opcode, payload) {
    if (opcode === 0x01) {
      this.emit('message', payload.toString('utf8'));
    } else if (opcode === 0x02) {
      this.emit('message', payload);
    }
  }

  _sendFrame(opcode, payload) {
    if (!this.socket || this.socket.destroyed) return;

    const len = payload.length;
    let headerLen = 2;
    if (len >= 126 && len <= 65535) headerLen += 2;
    else if (len > 65535) headerLen += 8;

    const maskKey = crypto.randomBytes(4);
    const frame = Buffer.alloc(headerLen + 4 + len);

    frame[0] = 0x80 | (opcode & 0x0f);
    let offset = 2;

    if (len < 126) {
      frame[1] = 0x80 | len;
    } else if (len <= 65535) {
      frame[1] = 0x80 | 126;
      frame.writeUInt16BE(len, 2);
      offset = 4;
    } else {
      frame[1] = 0x80 | 127;
      frame.writeUInt32BE(Math.floor(len / 0x100000000), 2);
      frame.writeUInt32BE(len >>> 0, 6);
      offset = 10;
    }

    maskKey.copy(frame, offset);
    offset += 4;

    for (let i = 0; i < len; i++) {
      frame[offset + i] = payload[i] ^ maskKey[i % 4];
    }

    this.socket.write(frame);
  }
}

module.exports = { WsClient };
