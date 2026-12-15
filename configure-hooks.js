'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const HOOK_KEY = 'ulanzi-antigravity-deck';

function resolveInstalledHookScript(customPluginDir) {
  if (customPluginDir) {
    return path.join(customPluginDir, 'hooks', 'agy-ulanzi-hook.js');
  }
  if (process.platform === 'win32' && process.env.APPDATA) {
    return path.join(
      process.env.APPDATA,
      'Ulanzi',
      'UlanziDeck',
      'Plugins',
      'com.ulanzi.antigravity.ulanziPlugin',
      'hooks',
      'agy-ulanzi-hook.js'
    );
  }
  if (process.platform === 'darwin') {
    return path.join(
      os.homedir(),
      'Library',
      'Application Support',
      'Ulanzi',
      'UlanziDeck',
      'Plugins',
      'com.ulanzi.antigravity.ulanziPlugin',
      'hooks',
      'agy-ulanzi-hook.js'
    );
  }
  return path.join(__dirname, 'com.ulanzi.antigravity.ulanziPlugin', 'hooks', 'agy-ulanzi-hook.js');
}

function buildHookEntry(hookScriptPath, nodeBin = 'node') {
  const normalizedScript = hookScriptPath.replace(/\\/g, '/');
  const quotedNode = nodeBin.includes(' ') ? `"${nodeBin}"` : nodeBin;
  const cmd = `${quotedNode} "${normalizedScript}"`;

  const handler = {
    type: 'command',
    command: cmd,
    timeout: 3
  };

  return {
    enabled: true,
    // Passive lifecycle hooks ONLY (no PreToolUse so Antigravity tool execution is NEVER gated or blocked!)
    PreInvocation: [handler],
    Stop: [handler],
    PostToolUse: [
      {
        matcher: '*',
        hooks: [handler]
      }
    ]
  };
}

function configureGlobalHooks(options = {}) {
  const hooksJsonPath =
    options.hooksJsonPath || path.join(os.homedir(), '.gemini', 'config', 'hooks.json');
  const uninstall = Boolean(options.uninstall);

  let existing = {};
  if (fs.existsSync(hooksJsonPath)) {
    const raw = fs.readFileSync(hooksJsonPath, 'utf8').trim();
    if (raw) {
      existing = JSON.parse(raw);
    }
  }

  if (uninstall) {
    delete existing[HOOK_KEY];
  } else {
    const scriptPath = resolveInstalledHookScript(options.installedPluginDir);
    existing[HOOK_KEY] = buildHookEntry(scriptPath, options.nodeBin || 'node');
  }

  fs.mkdirSync(path.dirname(hooksJsonPath), { recursive: true });
  fs.writeFileSync(hooksJsonPath, JSON.stringify(existing, null, 2) + '\n', 'utf8');
  return { hooksJsonPath, config: existing[HOOK_KEY] || null };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const uninstall = args.includes('--uninstall');
  const pluginDirIdx = args.indexOf('--plugin-dir');
  const installedPluginDir = pluginDirIdx !== -1 ? args[pluginDirIdx + 1] : undefined;

  const result = configureGlobalHooks({ uninstall, installedPluginDir });
  if (uninstall) {
    console.log(`[Antigravity] Removed "${HOOK_KEY}" from ${result.hooksJsonPath}`);
  } else {
    console.log(`[Antigravity] Configured live Ulanzi hooks in ${result.hooksJsonPath}`);
  }
}

module.exports = {
  HOOK_KEY,
  buildHookEntry,
  configureGlobalHooks
};
