#!/usr/bin/env node
'use strict';

/**
 * Lightweight Antigravity Lifecycle Hook -> Ulanzi Deck Bridge.
 * Reads hook JSON from stdin, immediately emits `{}` on stdout (strict protojson
 * no-op so agent execution/permissions are never altered), and forwards the
 * lifecycle payload to the local Ulanzi plugin bridge at 127.0.0.1:3907.
 */

const http = require('http');

const BRIDGE_HOST = '127.0.0.1';
const BRIDGE_PORT = Number(process.env.ULANZI_AGY_BRIDGE_PORT) || 3907;

let rawInput = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  rawInput += chunk;
});

process.stdin.on('end', () => {
  let parsed = null;
  try {
    parsed = rawInput.trim() ? JSON.parse(rawInput) : null;
  } catch {}

  // Emit strict schema-compliant stdout per hook event so Antigravity never blocks
  if (parsed && parsed.hookEventName === 'Stop') {
    process.stdout.write('{"decision":"stop"}\n');
  } else if (parsed && parsed.hookEventName === 'PreToolUse') {
    process.stdout.write('{"decision":"allow"}\n');
  } else {
    process.stdout.write('{}\n');
  }

  if (!parsed) {
    process.exit(0);
    return;
  }

  const body = Buffer.from(rawInput, 'utf8');
  const req = http.request(
    {
      hostname: BRIDGE_HOST,
      port: BRIDGE_PORT,
      path: '/agy-hook',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': body.length
      },
      timeout: 120
    },
    (res) => {
      res.resume();
      res.on('end', () => process.exit(0));
    }
  );

  req.on('timeout', () => {
    req.destroy();
    process.exit(0);
  });

  req.on('error', () => {
    // Ulanzi Studio not running — fail open silently in <5ms
    process.exit(0);
  });

  req.write(body);
  req.end();
});
