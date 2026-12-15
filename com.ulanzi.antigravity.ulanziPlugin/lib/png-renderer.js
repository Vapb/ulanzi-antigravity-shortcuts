'use strict';

const zlib = require('zlib');

const ICON_SIZE = 196;

// Precomputed CRC32 lookup table for PNG chunk integrity
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function blendPixel(rgba, width, height, x, y, r, g, b, a) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;

  const idx = (iy * width + ix) * 4;
  const srcA = a / 255;
  if (srcA <= 0) return;
  const dstA = rgba[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;

  rgba[idx] = Math.round((r * srcA + rgba[idx] * dstA * (1 - srcA)) / outA);
  rgba[idx + 1] = Math.round((g * srcA + rgba[idx + 1] * dstA * (1 - srcA)) / outA);
  rgba[idx + 2] = Math.round((b * srcA + rgba[idx + 2] * dstA * (1 - srcA)) / outA);
  rgba[idx + 3] = Math.round(outA * 255);
}

function fillGradientRoundedRect(rgba, width, height, x, y, w, h, radius, topColor, bottomColor) {
  for (let py = y; py < y + h; py++) {
    const t = Math.max(0, Math.min(1, (py - y) / Math.max(1, h - 1)));
    const r = Math.round(topColor[0] + (bottomColor[0] - topColor[0]) * t);
    const g = Math.round(topColor[1] + (bottomColor[1] - topColor[1]) * t);
    const b = Math.round(topColor[2] + (bottomColor[2] - topColor[2]) * t);
    const a = Math.round(topColor[3] + (bottomColor[3] - topColor[3]) * t);

    for (let px = x; px < x + w; px++) {
      const dx = Math.max(x + radius - px, 0, px - (x + w - 1 - radius));
      const dy = Math.max(y + radius - py, 0, py - (y + h - 1 - radius));
      const dist = Math.hypot(dx, dy);
      if (dist <= radius + 0.6) {
        const aa = dist <= radius - 0.5 ? 1 : Math.max(0, 1 - (dist - (radius - 0.5)) / 1.1);
        blendPixel(rgba, width, height, px, py, r, g, b, Math.round(a * aa));
      }
    }
  }
}

function strokeRoundedRect(rgba, width, height, x, y, w, h, radius, thickness, color) {
  const [r, g, b, a] = color;
  const half = thickness / 2;
  for (let py = Math.max(0, y - 2); py < Math.min(height, y + h + 2); py++) {
    for (let px = Math.max(0, x - 2); px < Math.min(width, x + w + 2); px++) {
      const innerX = Math.max(x + radius, Math.min(x + w - 1 - radius, px));
      const innerY = Math.max(y + radius, Math.min(y + h - 1 - radius, py));
      let dist;
      const inCornerX = px < x + radius || px > x + w - 1 - radius;
      const inCornerY = py < y + radius || py > y + h - 1 - radius;
      if (inCornerX && inCornerY) {
        dist = Math.abs(Math.hypot(px - innerX, py - innerY) - radius);
      } else {
        const edgeDist = Math.min(
          Math.abs(px - x),
          Math.abs(px - (x + w - 1)),
          Math.abs(py - y),
          Math.abs(py - (y + h - 1))
        );
        const inside = px >= x && px <= x + w - 1 && py >= y && py <= y + h - 1;
        dist = inside ? edgeDist : edgeDist;
        if (!inside && (px < x - half - 1 || px > x + w + half || py < y - half - 1 || py > y + h + half)) {
          continue;
        }
      }
      if (dist <= half + 0.6) {
        const aa = dist <= half - 0.4 ? 1 : Math.max(0, 1 - (dist - (half - 0.4)) / 1.0);
        blendPixel(rgba, width, height, px, py, r, g, b, Math.round(a * aa));
      }
    }
  }
}

function fillCircle(rgba, width, height, cx, cy, radius, color) {
  const [r, g, b, a] = color;
  const minX = Math.max(0, Math.floor(cx - radius - 1));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius + 1));
  const minY = Math.max(0, Math.floor(cy - radius - 1));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius + 1));

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const dist = Math.hypot(px - cx, py - cy);
      if (dist <= radius + 0.7) {
        const aa = dist <= radius - 0.5 ? 1 : Math.max(0, 1 - (dist - (radius - 0.5)) / 1.2);
        blendPixel(rgba, width, height, px, py, r, g, b, Math.round(a * aa));
      }
    }
  }
}

function drawCircleRing(rgba, width, height, cx, cy, radius, thickness, color) {
  const [r, g, b, a] = color;
  const half = thickness / 2;
  const minX = Math.max(0, Math.floor(cx - radius - half - 1));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius + half + 1));
  const minY = Math.max(0, Math.floor(cy - radius - half - 1));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius + half + 1));

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const dist = Math.abs(Math.hypot(px - cx, py - cy) - radius);
      if (dist <= half + 0.7) {
        const aa = dist <= half - 0.5 ? 1 : Math.max(0, 1 - (dist - (half - 0.5)) / 1.2);
        blendPixel(rgba, width, height, px, py, r, g, b, Math.round(a * aa));
      }
    }
  }
}

function drawCircleArc(rgba, width, height, cx, cy, radius, thickness, startDeg, endDeg, color) {
  const [r, g, b, a] = color;
  const half = thickness / 2;
  const minX = Math.max(0, Math.floor(cx - radius - half - 1));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius + half + 1));
  const minY = Math.max(0, Math.floor(cy - radius - half - 1));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius + half + 1));

  const norm = (deg) => ((deg % 360) + 360) % 360;
  const s = norm(startDeg);
  const e = norm(endDeg);

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const dist = Math.abs(Math.hypot(px - cx, py - cy) - radius);
      if (dist <= half + 0.7) {
        let angle = (Math.atan2(py - cy, px - cx) * 180) / Math.PI;
        angle = norm(angle);
        const inArc = s <= e ? (angle >= s && angle <= e) : (angle >= s || angle <= e);
        if (inArc) {
          const aa = dist <= half - 0.5 ? 1 : Math.max(0, 1 - (dist - (half - 0.5)) / 1.2);
          blendPixel(rgba, width, height, px, py, r, g, b, Math.round(a * aa));
        }
      }
    }
  }
}

function drawThickLine(rgba, width, height, x0, y0, x1, y1, thickness, color) {
  const [r, g, b, a] = color;
  const half = thickness / 2;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1) - half - 1));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1) + half + 1));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1) - half - 1));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1) + half + 1));

  const vx = x1 - x0;
  const vy = y1 - y0;
  const lenSq = vx * vx + vy * vy || 1;

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      let t = ((px - x0) * vx + (py - y0) * vy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const projX = x0 + t * vx;
      const projY = y0 + t * vy;
      const dist = Math.hypot(px - projX, py - projY);
      if (dist <= half + 0.7) {
        const aa = dist <= half - 0.5 ? 1 : Math.max(0, 1 - (dist - (half - 0.5)) / 1.2);
        blendPixel(rgba, width, height, px, py, r, g, b, Math.round(a * aa));
      }
    }
  }
}

// Built-in 5x7 uppercase bitmap font for zero-dependency crisp button labels
const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
  '`': ['01000', '00100', '00010', '00000', '00000', '00000', '00000'],
  "'": ['00100', '00100', '00100', '00000', '00000', '00000', '00000'],
  '>': ['10000', '01000', '00100', '00010', '00100', '01000', '10000'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

function measureBitmapText(text, scale = 2, letterSpacing = 1) {
  const clean = String(text || '').toUpperCase();
  if (!clean.length) return 0;
  return clean.length * 5 * scale + (clean.length - 1) * letterSpacing * scale;
}

function drawBitmapTextCentered(rgba, width, height, text, centerY, scale, color, letterSpacing = 1) {
  const clean = String(text || '').toUpperCase();
  if (!clean) return;

  const totalWidth = measureBitmapText(clean, scale, letterSpacing);
  let cursorX = Math.round((width - totalWidth) / 2);
  const startY = Math.round(centerY - (7 * scale) / 2);
  const [r, g, b, a] = color;

  for (let i = 0; i < clean.length; i++) {
    const glyph = FONT_5X7[clean[i]] || FONT_5X7[' '];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] === '1') {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              blendPixel(rgba, width, height, cursorX + col * scale + sx, startY + row * scale + sy, r, g, b, a);
            }
          }
        }
      }
    }
    cursorX += (5 + letterSpacing) * scale;
  }
}

function formatShortcutBadge(shortcut) {
  if (!shortcut) return '';
  const raw = String(shortcut).trim();
  if (/^focus(only)?$/i.test(raw)) {
    return 'FOCUS APP';
  }
  if (/^palette(enter)?:/i.test(raw)) {
    const cmd = raw.replace(/^palette(enter)?:/i, '').trim().toUpperCase();
    return cmd.length <= 10 ? cmd : 'PALETTE';
  }
  if (/^slash:/i.test(raw)) {
    return raw.replace(/^slash:/i, '').trim().toUpperCase().slice(0, 11);
  }
  if (/^type:/i.test(raw)) {
    return raw.replace(/^type:/i, '').trim().toUpperCase().slice(0, 11);
  }
  if (/^seq:/i.test(raw)) {
    const items = raw
      .replace(/^seq:/i, '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => Boolean(s) && !/^\d+MS$/.test(s));
    if (items.length === 2 && items[0] === items[1]) {
      return `2X ${items[0]}`.slice(0, 11);
    }
    return items.join('>').replace(/CONTROL/g, 'CTRL').replace(/ESCAPE/g, 'ESC').replace(/ENTER/g, 'ENT').slice(0, 11);
  }
  let formatted = raw
    .toUpperCase()
    .replace(/CONTROL/g, 'CTRL')
    .replace(/COMMAND/g, 'CMD')
    .replace(/SHIFT/g, 'SHFT')
    .replace(/ESCAPE/g, 'ESC')
    .replace(/RETURN/g, 'ENT')
    .replace(/ENTER/g, 'ENT')
    .replace(/BACKSPACE/g, 'BKSP')
    .replace(/DELETE/g, 'DEL')
    .replace(/BACKTICK/g, '`')
    .replace(/WHEELUP/g, 'WHL UP')
    .replace(/WHEELDOWN/g, 'WHL DN')
    .replace(/PAGEUP/g, 'PGUP')
    .replace(/PAGEDOWN/g, 'PGDN')
    .replace(/\s+/g, '');

  if (formatted.length > 11) {
    formatted = formatted
      .replace(/CTRL\+SHFT\+/g, '^+')
      .replace(/CMD\+SHFT\+/g, 'CMD+S+')
      .replace(/ALT\+SHFT\+/g, 'ALT+SH+')
      .replace(/OPT\+SHFT\+/g, 'OPT+SH+');
  }
  return formatted.slice(0, 11);
}

const PALETTES = {
  approve: {
    idle: {
      bgTop: [14, 42, 30, 255],
      bgBottom: [8, 22, 16, 255],
      border: [34, 197, 94, 110],
      halo: [34, 197, 94, 38],
      ring: [34, 197, 94, 235],
      fg: [240, 253, 244, 255],
      label: [187, 247, 208, 255],
      pillBg: [20, 66, 44, 240],
      pillText: [134, 239, 172, 255],
      defaultTitle: 'APPROVE'
    },
    active: {
      bgTop: [22, 128, 64, 255],
      bgBottom: [15, 82, 42, 255],
      border: [134, 239, 172, 230],
      halo: [74, 222, 128, 90],
      ring: [187, 247, 208, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [16, 94, 48, 255],
      pillText: [220, 252, 231, 255],
      defaultTitle: 'APPROVED!'
    }
  },
  reject: {
    idle: {
      bgTop: [48, 16, 22, 255],
      bgBottom: [24, 9, 13, 255],
      border: [239, 68, 68, 110],
      halo: [239, 68, 68, 38],
      ring: [239, 68, 68, 235],
      fg: [254, 242, 242, 255],
      label: [254, 202, 202, 255],
      pillBg: [76, 22, 30, 240],
      pillText: [252, 165, 165, 255],
      defaultTitle: 'REJECT'
    },
    active: {
      bgTop: [153, 27, 27, 255],
      bgBottom: [96, 16, 20, 255],
      border: [252, 165, 165, 230],
      halo: [248, 113, 113, 90],
      ring: [254, 202, 202, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [110, 18, 24, 255],
      pillText: [254, 226, 226, 255],
      defaultTitle: 'REJECTED!'
    }
  },
  voice: {
    idle: {
      bgTop: [30, 18, 56, 255],
      bgBottom: [15, 10, 30, 255],
      border: [168, 85, 247, 125],
      halo: [168, 85, 247, 42],
      ring: [168, 85, 247, 235],
      fg: [245, 243, 255, 255],
      label: [233, 213, 255, 255],
      pillBg: [46, 24, 84, 240],
      pillText: [216, 180, 254, 255],
      defaultTitle: 'VOICE'
    },
    active: {
      bgTop: [159, 18, 57, 255],
      bgBottom: [88, 10, 34, 255],
      border: [251, 113, 133, 235],
      halo: [244, 63, 94, 95],
      ring: [254, 205, 211, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [115, 14, 44, 255],
      pillText: [255, 228, 230, 255],
      defaultTitle: 'LISTENING'
    }
  },
  knob: {
    idle: {
      bgTop: [12, 38, 52, 255],
      bgBottom: [7, 20, 30, 255],
      border: [6, 182, 212, 135],
      halo: [6, 182, 212, 42],
      ring: [34, 211, 238, 235],
      fg: [236, 254, 255, 255],
      label: [165, 243, 252, 255],
      pillBg: [14, 58, 78, 240],
      pillText: [103, 232, 249, 255],
      defaultTitle: 'CHAT SCROLL'
    },
    active: {
      bgTop: [14, 116, 144, 255],
      bgBottom: [12, 74, 110, 255],
      border: [165, 243, 252, 240],
      halo: [34, 211, 238, 95],
      ring: [207, 250, 254, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [10, 88, 112, 255],
      pillText: [236, 254, 255, 255],
      defaultTitle: 'KNOB CLICK!'
    }
  },
  'knob-chats': {
    idle: {
      bgTop: [54, 30, 10, 255],
      bgBottom: [28, 15, 6, 255],
      border: [245, 158, 11, 140],
      halo: [245, 158, 11, 42],
      ring: [251, 191, 36, 235],
      fg: [255, 251, 235, 255],
      label: [253, 230, 138, 255],
      pillBg: [78, 42, 12, 240],
      pillText: [252, 211, 77, 255],
      defaultTitle: 'SWITCH CHAT'
    },
    active: {
      bgTop: [180, 83, 9, 255],
      bgBottom: [120, 53, 15, 255],
      border: [253, 230, 138, 240],
      halo: [251, 191, 36, 95],
      ring: [254, 243, 199, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [133, 62, 12, 255],
      pillText: [255, 251, 235, 255],
      defaultTitle: 'KNOB CLICK!'
    }
  },
  'knob-plan': {
    idle: {
      bgTop: [14, 34, 68, 255],
      bgBottom: [8, 18, 38, 255],
      border: [96, 165, 250, 155],
      halo: [59, 130, 246, 48],
      ring: [96, 165, 250, 245],
      fg: [239, 246, 255, 255],
      label: [191, 219, 254, 255],
      pillBg: [20, 48, 96, 245],
      pillText: [147, 197, 253, 255],
      defaultTitle: 'MODE: /PLAN'
    },
    active: {
      bgTop: [37, 99, 235, 255],
      bgBottom: [29, 78, 216, 255],
      border: [191, 219, 254, 245],
      halo: [96, 165, 250, 100],
      ring: [219, 234, 254, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [30, 64, 175, 255],
      pillText: [239, 246, 255, 255],
      defaultTitle: 'APPLIED!'
    }
  },
  'knob-boost': {
    idle: {
      bgTop: [46, 16, 62, 255],
      bgBottom: [24, 9, 34, 255],
      border: [217, 70, 239, 155],
      halo: [192, 38, 211, 48],
      ring: [232, 121, 249, 245],
      fg: [253, 244, 255, 255],
      label: [245, 208, 254, 255],
      pillBg: [72, 22, 92, 245],
      pillText: [240, 171, 252, 255],
      defaultTitle: 'MODE:/BOOST'
    },
    active: {
      bgTop: [162, 28, 175, 255],
      bgBottom: [112, 26, 117, 255],
      border: [245, 208, 254, 245],
      halo: [232, 121, 249, 100],
      ring: [250, 232, 255, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [134, 25, 143, 255],
      pillText: [253, 244, 255, 255],
      defaultTitle: 'APPLIED!'
    }
  },
  'knob-goal': {
    idle: {
      bgTop: [14, 46, 32, 255],
      bgBottom: [8, 24, 16, 255],
      border: [52, 211, 153, 155],
      halo: [16, 185, 129, 48],
      ring: [52, 211, 153, 245],
      fg: [236, 253, 245, 255],
      label: [167, 243, 208, 255],
      pillBg: [18, 68, 48, 245],
      pillText: [110, 231, 183, 255],
      defaultTitle: 'MODE: /GOAL'
    },
    active: {
      bgTop: [16, 138, 82, 255],
      bgBottom: [12, 92, 54, 255],
      border: [167, 243, 208, 245],
      halo: [52, 211, 153, 100],
      ring: [209, 250, 229, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [14, 104, 62, 255],
      pillText: [236, 253, 245, 255],
      defaultTitle: 'APPLIED!'
    }
  },
  'knob-custom': {
    idle: {
      bgTop: [36, 22, 68, 255],
      bgBottom: [18, 12, 36, 255],
      border: [167, 139, 250, 155],
      halo: [139, 92, 246, 48],
      ring: [167, 139, 250, 245],
      fg: [245, 243, 255, 255],
      label: [221, 214, 254, 255],
      pillBg: [52, 30, 96, 245],
      pillText: [196, 181, 253, 255],
      defaultTitle: 'CUSTOM KNOB'
    },
    active: {
      bgTop: [109, 40, 217, 255],
      bgBottom: [76, 29, 149, 255],
      border: [221, 214, 254, 245],
      halo: [167, 139, 250, 100],
      ring: [237, 233, 254, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [91, 33, 182, 255],
      pillText: [245, 243, 255, 255],
      defaultTitle: 'KNOB CLICK!'
    }
  },
  terminal: {
    idle: {
      bgTop: [16, 38, 38, 255],
      bgBottom: [9, 20, 22, 255],
      border: [52, 211, 153, 125],
      halo: [16, 185, 129, 38],
      ring: [52, 211, 153, 235],
      fg: [236, 253, 245, 255],
      label: [167, 243, 208, 255],
      pillBg: [16, 58, 52, 240],
      pillText: [110, 231, 183, 255],
      defaultTitle: 'TERMINAL'
    },
    active: {
      bgTop: [13, 118, 94, 255],
      bgBottom: [10, 76, 62, 255],
      border: [167, 243, 208, 240],
      halo: [52, 211, 153, 95],
      ring: [209, 250, 229, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [12, 88, 72, 255],
      pillText: [236, 253, 245, 255],
      defaultTitle: 'TERMINAL!'
    }
  },
  sidepanel: {
    idle: {
      bgTop: [22, 28, 62, 255],
      bgBottom: [12, 15, 34, 255],
      border: [129, 140, 248, 130],
      halo: [99, 102, 241, 42],
      ring: [129, 140, 248, 235],
      fg: [238, 242, 255, 255],
      label: [199, 210, 254, 255],
      pillBg: [32, 40, 88, 240],
      pillText: [165, 180, 252, 255],
      defaultTitle: 'SIDE PANEL'
    },
    active: {
      bgTop: [67, 56, 202, 255],
      bgBottom: [49, 46, 129, 255],
      border: [199, 210, 254, 240],
      halo: [129, 140, 248, 95],
      ring: [224, 231, 255, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [55, 48, 163, 255],
      pillText: [238, 242, 255, 255],
      defaultTitle: 'PANEL!'
    }
  },
  model: {
    idle: {
      bgTop: [46, 16, 56, 255],
      bgBottom: [24, 9, 30, 255],
      border: [232, 121, 249, 130],
      halo: [217, 70, 239, 42],
      ring: [232, 121, 249, 235],
      fg: [253, 244, 255, 255],
      label: [245, 208, 254, 255],
      pillBg: [72, 22, 86, 240],
      pillText: [240, 171, 252, 255],
      defaultTitle: 'AI MODEL'
    },
    active: {
      bgTop: [162, 28, 175, 255],
      bgBottom: [112, 26, 117, 255],
      border: [245, 208, 254, 240],
      halo: [232, 121, 249, 95],
      ring: [250, 232, 255, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [134, 25, 143, 255],
      pillText: [253, 244, 255, 255],
      defaultTitle: 'MODEL!'
    }
  },
  newchat: {
    idle: {
      bgTop: [14, 34, 62, 255],
      bgBottom: [8, 18, 36, 255],
      border: [56, 189, 248, 130],
      halo: [14, 165, 233, 42],
      ring: [56, 189, 248, 235],
      fg: [240, 249, 255, 255],
      label: [186, 230, 253, 255],
      pillBg: [18, 52, 92, 240],
      pillText: [125, 211, 252, 255],
      defaultTitle: 'NEW CHAT'
    },
    active: {
      bgTop: [2, 132, 199, 255],
      bgBottom: [3, 105, 161, 255],
      border: [186, 230, 253, 240],
      halo: [56, 189, 248, 95],
      ring: [224, 242, 254, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [7, 89, 133, 255],
      pillText: [240, 249, 255, 255],
      defaultTitle: 'NEW CHAT!'
    }
  },
  stop: {
    idle: {
      bgTop: [58, 22, 12, 255],
      bgBottom: [28, 10, 6, 255],
      border: [251, 146, 60, 135],
      halo: [249, 115, 22, 44],
      ring: [251, 146, 60, 240],
      fg: [255, 247, 237, 255],
      label: [254, 215, 170, 255],
      pillBg: [84, 30, 14, 240],
      pillText: [253, 186, 116, 255],
      defaultTitle: 'STOP'
    },
    active: {
      bgTop: [234, 88, 12, 255],
      bgBottom: [154, 52, 18, 255],
      border: [254, 215, 170, 245],
      halo: [251, 146, 60, 100],
      ring: [255, 237, 213, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [124, 45, 18, 255],
      pillText: [255, 247, 237, 255],
      defaultTitle: 'STOPPED!'
    }
  },
  'planfast-fast': {
    idle: {
      bgTop: [54, 40, 8, 255],
      bgBottom: [26, 18, 4, 255],
      border: [250, 204, 21, 145],
      halo: [234, 179, 8, 44],
      ring: [250, 204, 21, 240],
      fg: [254, 252, 232, 255],
      label: [254, 240, 138, 255],
      pillBg: [78, 56, 10, 240],
      pillText: [253, 224, 71, 255],
      defaultTitle: 'FAST MODE'
    },
    active: {
      bgTop: [202, 138, 4, 255],
      bgBottom: [133, 77, 14, 255],
      border: [254, 240, 138, 245],
      halo: [250, 204, 21, 100],
      ring: [254, 249, 195, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [113, 63, 18, 255],
      pillText: [254, 252, 232, 255],
      defaultTitle: 'FAST!'
    }
  },
  'planfast-plan': {
    idle: {
      bgTop: [14, 34, 68, 255],
      bgBottom: [8, 18, 38, 255],
      border: [96, 165, 250, 145],
      halo: [59, 130, 246, 46],
      ring: [96, 165, 250, 240],
      fg: [239, 246, 255, 255],
      label: [191, 219, 254, 255],
      pillBg: [20, 48, 96, 240],
      pillText: [147, 197, 253, 255],
      defaultTitle: 'PLAN MODE'
    },
    active: {
      bgTop: [37, 99, 235, 255],
      bgBottom: [29, 78, 216, 255],
      border: [191, 219, 254, 245],
      halo: [96, 165, 250, 100],
      ring: [219, 234, 254, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [30, 64, 175, 255],
      pillText: [239, 246, 255, 255],
      defaultTitle: 'PLAN!'
    }
  },
  acceptdiff: {
    idle: {
      bgTop: [24, 44, 14, 255],
      bgBottom: [12, 22, 8, 255],
      border: [163, 230, 53, 140],
      halo: [132, 204, 22, 44],
      ring: [163, 230, 53, 240],
      fg: [247, 254, 231, 255],
      label: [217, 249, 157, 255],
      pillBg: [36, 66, 16, 240],
      pillText: [190, 242, 100, 255],
      defaultTitle: 'ACCEPT DIFF'
    },
    active: {
      bgTop: [101, 163, 13, 255],
      bgBottom: [63, 98, 18, 255],
      border: [217, 249, 157, 245],
      halo: [163, 230, 53, 100],
      ring: [236, 252, 203, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [77, 124, 15, 255],
      pillText: [247, 254, 231, 255],
      defaultTitle: 'DIFF OK!'
    }
  },
  'status-idle': {
    idle: {
      bgTop: [20, 27, 42, 255],
      bgBottom: [11, 15, 24, 255],
      border: [100, 116, 139, 130],
      halo: [71, 85, 105, 36],
      ring: [148, 163, 184, 215],
      fg: [226, 232, 240, 255],
      label: [203, 213, 225, 255],
      pillBg: [30, 41, 59, 240],
      pillText: [148, 163, 184, 255],
      defaultTitle: 'AGY IDLE'
    }
  },
  'status-working': {
    idle: {
      bgTop: [12, 46, 74, 255],
      bgBottom: [7, 24, 42, 255],
      border: [56, 189, 248, 185],
      halo: [14, 165, 233, 65],
      ring: [56, 189, 248, 250],
      fg: [240, 249, 255, 255],
      label: [186, 230, 253, 255],
      pillBg: [14, 68, 108, 245],
      pillText: [125, 211, 252, 255],
      defaultTitle: 'WORKING'
    },
    active: {
      bgTop: [14, 78, 122, 255],
      bgBottom: [9, 44, 74, 255],
      border: [125, 211, 252, 240],
      halo: [56, 189, 248, 95],
      ring: [224, 242, 254, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [12, 94, 146, 255],
      pillText: [240, 249, 255, 255],
      defaultTitle: 'WORKING'
    }
  },
  'status-approval': {
    idle: {
      bgTop: [74, 42, 6, 255],
      bgBottom: [38, 20, 4, 255],
      border: [251, 191, 36, 180],
      halo: [245, 158, 11, 60],
      ring: [251, 191, 36, 245],
      fg: [255, 251, 235, 255],
      label: [253, 230, 138, 255],
      pillBg: [104, 56, 10, 245],
      pillText: [252, 211, 77, 255],
      defaultTitle: 'APPROVAL!'
    },
    active: {
      bgTop: [217, 119, 6, 255],
      bgBottom: [146, 64, 14, 255],
      border: [254, 243, 199, 255],
      halo: [251, 191, 36, 120],
      ring: [255, 251, 235, 255],
      fg: [255, 255, 255, 255],
      label: [255, 255, 255, 255],
      pillBg: [120, 53, 15, 255],
      pillText: [254, 243, 199, 255],
      defaultTitle: 'NEEDS OK!'
    }
  },
  'status-done': {
    idle: {
      bgTop: [20, 118, 58, 255],
      bgBottom: [12, 72, 36, 255],
      border: [134, 239, 172, 235],
      halo: [74, 222, 128, 90],
      ring: [187, 247, 208, 255],
      fg: [255, 255, 255, 255],
      label: [240, 253, 244, 255],
      pillBg: [15, 92, 46, 250],
      pillText: [220, 252, 231, 255],
      defaultTitle: 'DONE!'
    }
  },
  brand: {
    idle: {
      bgTop: [20, 28, 48, 255],
      bgBottom: [11, 15, 28, 255],
      border: [56, 189, 248, 130],
      halo: [56, 189, 248, 40],
      ring: [56, 189, 248, 240],
      fg: [224, 242, 254, 255],
      label: [186, 230, 253, 255],
      pillBg: [22, 48, 78, 240],
      pillText: [125, 211, 252, 255],
      defaultTitle: 'AGY DECK'
    }
  }
};

/**
 * Render a 196x196 RGBA PNG icon for an Antigravity action.
 * @param {'approve'|'reject'|'brand'} kind
 * @param {{ active?: boolean, shortcut?: string, showBadge?: boolean, statusText?: string }} [options]
 * @returns {Buffer}
 */
function renderActionIcon(kind, options = {}) {
  const rgba = Buffer.alloc(ICON_SIZE * ICON_SIZE * 4, 0);
  const active = Boolean(options.active);
  const showBadge = options.showBadge !== false;
  const group = PALETTES[kind] || PALETTES.brand;
  const theme = (active && group.active) ? group.active : group.idle;

  // 1. Rounded card background + subtle inner border
  fillGradientRoundedRect(rgba, ICON_SIZE, ICON_SIZE, 6, 6, ICON_SIZE - 12, ICON_SIZE - 12, 30, theme.bgTop, theme.bgBottom);
  strokeRoundedRect(rgba, ICON_SIZE, ICON_SIZE, 8, 8, ICON_SIZE - 16, ICON_SIZE - 16, 28, 2.5, theme.border);

  // 2. Center emblem coordinates (shifted slightly upward to leave room for title + shortcut pill)
  const cx = 98;
  const cy = showBadge ? 72 : 84;
  const ringRadius = showBadge ? 38 : 46;
  const isKnob = kind === 'knob' || kind.startsWith('knob-');

  if (isKnob) {
    // Clean Neon rotary dial: soft outer halo, crisp glowing ring, minimal inner cap & pointer
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius + 8, theme.halo);
    drawCircleRing(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius + 1, 5.5, theme.ring);

    // Inner metallic knob cap
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius - 10, theme.pillBg);
    drawCircleRing(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius - 10, 2.5, theme.border);

    // Dynamic rotating pointer notch on the knob cap (-90 deg = straight up)
    const angleDeg = typeof options.dialAngle === 'number' ? options.dialAngle : -90;
    const rad = (angleDeg * Math.PI) / 180;
    const pStart = 7;
    const pEnd = ringRadius - 14;
    drawThickLine(
      rgba,
      ICON_SIZE,
      ICON_SIZE,
      cx + Math.cos(rad) * pStart,
      cy + Math.sin(rad) * pStart,
      cx + Math.cos(rad) * pEnd,
      cy + Math.sin(rad) * pEnd,
      5,
      theme.fg
    );
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx, cy, 4.5, theme.ring);
  } else if (kind === 'status-working') {
    // Animated live spinner ring (rotates each second while agent works!)
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius + 7, theme.halo);
    drawCircleRing(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius, 4.5, [56, 189, 248, 85]);
    const spinStart = typeof options.spinnerAngle === 'number' ? options.spinnerAngle : 0;
    drawCircleArc(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius, 6.5, spinStart, (spinStart + 115) % 360, theme.fg);
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx, cy, 10, theme.ring);
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx, cy, 5, theme.fg);
  } else {
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius + 7, theme.halo);
    drawCircleRing(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius, 6, theme.ring);
    if (options.alertRing) {
      drawCircleRing(rgba, ICON_SIZE, ICON_SIZE, cx, cy, ringRadius + 7, 3, theme.fg);
    }
  }

  if (isKnob) {
    // Already rendered rotary encoder dial above
  } else if (kind === 'approve') {
    // Crisp checkmark
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 18, cy + 2, cx - 4, cy + 16, 9.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 4, cy + 16, cx + 21, cy - 13, 9.5, theme.fg);
  } else if (kind === 'reject') {
    // Crisp X cross
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 16, cy - 16, cx + 16, cy + 16, 9.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx + 16, cy - 16, cx - 16, cy + 16, 9.5, theme.fg);
  } else if (kind === 'voice') {
    // Studio Microphone capsule (rounded vertical pill)
    fillGradientRoundedRect(rgba, ICON_SIZE, ICON_SIZE, cx - 9, cy - 22, 18, 28, 9, theme.fg, theme.fg);
    // U-shaped cradle arc around lower capsule (0 deg = right, 90 deg = bottom, 180 deg = left)
    drawCircleArc(rgba, ICON_SIZE, ICON_SIZE, cx, cy - 3, 16, 4.5, 0, 180, theme.fg);
    // Vertical stand stem & horizontal base
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx, cy + 13, cx, cy + 22, 4.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 9, cy + 22, cx + 9, cy + 22, 4.5, theme.fg);

    // Sound-wave arcs on left & right when actively listening / recording
    if (active) {
      drawCircleArc(rgba, ICON_SIZE, ICON_SIZE, cx, cy - 7, 25, 3.5, 325, 35, theme.ring);
      drawCircleArc(rgba, ICON_SIZE, ICON_SIZE, cx, cy - 7, 25, 3.5, 145, 215, theme.ring);
    }
  } else if (kind === 'terminal') {
    // Console `>_` prompt inside ring
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 18, cy - 11, cx - 5, cy, 6.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 5, cy, cx - 18, cy + 11, 6.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx + 2, cy + 11, cx + 18, cy + 11, 6.5, theme.ring);
  } else if (kind === 'sidepanel') {
    // Split IDE window with highlighted right agent side panel
    strokeRoundedRect(rgba, ICON_SIZE, ICON_SIZE, cx - 20, cy - 15, 40, 30, 5, 3.5, theme.fg);
    fillGradientRoundedRect(rgba, ICON_SIZE, ICON_SIZE, cx + 5, cy - 12, 12, 24, 3, theme.ring, theme.ring);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx + 3, cy - 14, cx + 3, cy + 14, 3, theme.fg);
  } else if (kind === 'model') {
    // AI Sparkle 4-point star + orbital spark dot
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 2, cy - 19, cx - 2, cy + 19, 5.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 21, cy, cx + 17, cy, 5.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 11, cy - 9, cx + 7, cy + 9, 4.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx + 7, cy - 9, cx - 11, cy + 9, 4.5, theme.fg);
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx - 2, cy, 6.5, theme.fg);
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx + 15, cy - 14, 4, theme.ring);
  } else if (kind === 'newchat') {
    // Crisp Plus (+) inside chat emblem
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx, cy - 17, cx, cy + 17, 8, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 17, cy, cx + 17, cy, 8, theme.fg);
  } else if (kind === 'stop') {
    // Bold rounded Stop Square (■) inside glowing emergency coral ring
    fillGradientRoundedRect(rgba, ICON_SIZE, ICON_SIZE, cx - 15, cy - 15, 30, 30, 6, theme.fg, theme.fg);
  } else if (kind === 'planfast-fast') {
    // Crisp Lightning Bolt (⚡) for Fast Execution Mode
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx + 5, cy - 20, cx - 11, cy + 1, 6.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 11, cy + 1, cx + 8, cy - 1, 6.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx + 8, cy - 1, cx - 6, cy + 20, 6.5, theme.fg);
  } else if (kind === 'planfast-plan') {
    // Blueprint 3-Step Structured Plan Checklist
    const rows = [cy - 12, cy, cy + 12];
    for (let i = 0; i < rows.length; i++) {
      const ry = rows[i];
      fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx - 15, ry, 3.6, theme.ring);
      drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 5, ry, cx + 17, ry, 5, theme.fg);
    }
  } else if (kind === 'acceptdiff') {
    // Code Diff graphic: top `-` removed line (coral-muted) + bottom `+` added line (bright) + mini check
    const removedColor = active ? [254, 202, 202, 220] : [248, 113, 113, 215];
    // Top `-` line
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 20, cy - 11, cx - 10, cy - 11, 4.2, removedColor);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 2, cy - 11, cx + 16, cy - 11, 4.2, removedColor);
    // Middle `+` added line
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 20, cy + 3, cx - 10, cy + 3, 4.5, theme.ring);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 15, cy - 2, cx - 15, cy + 8, 4.5, theme.ring);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 2, cy + 3, cx + 19, cy + 3, 5, theme.fg);
    // Bottom mini confirm checkmark
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 6, cy + 15, cx - 1, cy + 20, 4.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 1, cy + 20, cx + 10, cy + 10, 4.5, theme.fg);
  } else if (kind === 'status-working') {
    // Already rendered spinner & core above
  } else if (kind === 'status-idle') {
    // Calm EKG / Radar pulse line
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 22, cy, cx - 10, cy, 4.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 10, cy, cx - 4, cy - 14, 4.5, theme.ring);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 4, cy - 14, cx + 4, cy + 14, 4.5, theme.ring);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx + 4, cy + 14, cx + 10, cy, 4.5, theme.ring);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx + 10, cy, cx + 22, cy, 4.5, theme.fg);
  } else if (kind === 'status-approval') {
    // Bold Exclamation Beacon (!)
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx, cy - 18, cx, cy + 3, 9, theme.fg);
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx, cy + 16, 5, theme.fg);
  } else if (kind === 'status-done') {
    // Celebration Checkmark + Sparkle dot
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 18, cy + 2, cx - 4, cy + 16, 9.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 4, cy + 16, cx + 21, cy - 13, 9.5, theme.fg);
    fillCircle(rgba, ICON_SIZE, ICON_SIZE, cx + 18, cy + 14, 3.8, theme.ring);
  } else {
    // Stylized Antigravity 'A'
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx, cy - 22, cx - 20, cy + 22, 8.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx, cy - 22, cx + 20, cy + 22, 8.5, theme.fg);
    drawThickLine(rgba, ICON_SIZE, ICON_SIZE, cx - 12, cy + 8, cx + 12, cy + 8, 7.5, theme.fg);
  }

  // 3. Action title (e.g. APPROVE / REJECT)
  const titleText = options.statusText || theme.defaultTitle;
  const titleY = showBadge ? 133 : 154;
  drawBitmapTextCentered(rgba, ICON_SIZE, ICON_SIZE, titleText, titleY, 2, theme.label, 1);

  // 4. Optional shortcut badge pill at bottom (e.g. CTRL+ENT or ESC)
  const badgeText = showBadge ? formatShortcutBadge(options.shortcut) : '';
  if (badgeText) {
    const textW = measureBitmapText(badgeText, 2, 1);
    const pillW = Math.min(ICON_SIZE - 28, Math.max(64, textW + 24));
    const pillH = 26;
    const pillX = Math.round((ICON_SIZE - pillW) / 2);
    const pillY = 152;

    fillGradientRoundedRect(rgba, ICON_SIZE, ICON_SIZE, pillX, pillY, pillW, pillH, 12, theme.pillBg, theme.pillBg);
    drawBitmapTextCentered(rgba, ICON_SIZE, ICON_SIZE, badgeText, pillY + Math.floor(pillH / 2), 2, theme.pillText, 1);
  }

  return encodePng(ICON_SIZE, ICON_SIZE, rgba);
}

function renderActionIconDataUri(kind, options = {}) {
  return `data:image/png;base64,${renderActionIcon(kind, options).toString('base64')}`;
}

module.exports = {
  ICON_SIZE,
  encodePng,
  formatShortcutBadge,
  renderActionIcon,
  renderActionIconDataUri
};
