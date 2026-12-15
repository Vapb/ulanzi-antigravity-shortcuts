'use strict';

const { UlanziPluginAdapter } = require('./lib/ulanzi-adapter');
const { renderActionIcon } = require('./lib/png-renderer');
const { AntigravityHookBridge } = require('./lib/hook-bridge');
const {
  sendShortcut,
  warmUpKeystrokeWorker,
  stopKeystrokeWorker
} = require('./lib/keystroke');

const PLUGIN_UUID = 'com.ulanzi.ulanzideck.antigravity';
const LONG_PRESS_MS = 450;

const ACTION_DEFS = {
  approve: {
    kind: 'approve',
    // Official Antigravity shortcut to Accept/Run a waiting agent tool/command step
    defaultShortcut: process.platform === 'darwin' ? 'Opt+Enter' : 'Alt+Enter'
  },
  reject: {
    kind: 'reject',
    // Official Antigravity shortcut to Reject/Cancel a waiting agent step or change
    defaultShortcut: process.platform === 'darwin' ? 'Opt+Shift+Enter' : 'Alt+Shift+Enter'
  },
  voice: {
    kind: 'voice',
    defaultShortcut: process.platform === 'darwin' ? 'Cmd+M' : 'Ctrl+M',
    defaultVoiceMode: 'toggle'
  },
  knob: {
    kind: 'knob',
    defaultKnobProfile: 'workflows',
    defaultWorkflowList: '/plan, /boost, /goal, /grill-me, /compact, /browser, /learn',
    defaultScrollUp: 'WheelUp',
    defaultScrollDown: 'WheelDown',
    defaultPrevChat: 'Alt+Up',
    defaultNextChat: 'Alt+Down',
    defaultClickShortcut: process.platform === 'darwin' ? 'Opt+Enter' : 'Alt+Enter',
    defaultLongPressShortcut: ''
  },
  terminal: {
    kind: 'terminal',
    // Universal Antigravity 2.0 & IDE terminal / auxiliary panel toggle (layout-independent)
    defaultShortcut: process.platform === 'darwin' ? 'Cmd+J' : 'Ctrl+J'
  },
  sidepanel: {
    kind: 'sidepanel',
    // Universal Antigravity 2.0 & IDE sidebar toggle
    defaultShortcut: process.platform === 'darwin' ? 'Cmd+B' : 'Ctrl+B'
  },
  model: {
    kind: 'model',
    // Official Antigravity 2.0 model selector (auto-resolves 0xC1 VK_ABNT_C1 on PT-BR & 0xBF on US)
    defaultShortcut: process.platform === 'darwin' ? 'Cmd+/' : 'Ctrl+/'
  },
  newchat: {
    kind: 'newchat',
    // Official Antigravity 2.0 New Conversation shortcut
    defaultShortcut: process.platform === 'darwin' ? 'Cmd+N' : 'Ctrl+N'
  },
  stop: {
    kind: 'stop',
    // Official Antigravity 2.0 Cancel/Stop shortcut (`Cancel (Ctrl+D)` / `Cmd+D`)
    defaultShortcut: process.platform === 'darwin' ? 'Cmd+D' : 'Ctrl+D'
  },
  planfast: {
    kind: 'planfast',
    defaultShortcut: 'Type:/plan ',
    defaultPlanFastBehavior: 'cycle'
  },
  acceptdiff: {
    kind: 'acceptdiff',
    defaultShortcut: process.platform === 'darwin' ? 'Opt+Enter' : 'Alt+Enter',
    defaultLongPressShortcut: process.platform === 'darwin' ? 'Opt+Shift+Enter' : 'Alt+Shift+Enter'
  },
  status: {
    kind: 'status',
    // Cleanly brings Antigravity window to foreground on click without unwanted keystrokes
    defaultShortcut: 'Focus'
  }
};

const LEGACY_V1_SHORTCUTS = {
  approve: new Set(['Ctrl+Enter', 'Cmd+Enter']),
  reject: new Set(['Esc']),
  terminal: new Set(['Ctrl+`']),
  sidepanel: new Set(['Ctrl+L', 'Cmd+L']),
  model: new Set(['Palette:Model']),
  newchat: new Set(['Ctrl+Shift+L', 'Cmd+Shift+L']),
  stop: new Set(['Esc', 'Seq:Esc,80ms,Esc']),
  planfast: new Set(['Shift+Tab']),
  status: new Set(['Ctrl+L', 'Cmd+L'])
};

// Support both `com.ulanzi.ulanzideck.antigravity.*` (official) and `com.ulanzi.ulanzistudio.antigravity.*`
const ACTIONS = {};
for (const [shortName, def] of Object.entries(ACTION_DEFS)) {
  ACTIONS[`com.ulanzi.ulanzideck.antigravity.${shortName}`] = def;
  ACTIONS[`com.ulanzi.ulanzistudio.antigravity.${shortName}`] = def;
}

const BUILTIN_WORKFLOW_STYLES = {
  '/plan': { title: 'MODE: /PLAN', badge: 'CLICK:PLAN', iconKind: 'knob-plan', autoEnter: false },
  '/boost': { title: 'MODE:/BOOST', badge: 'DEEP THINK', iconKind: 'knob-boost', autoEnter: false },
  '/goal': { title: 'MODE: /GOAL', badge: 'AUTONOMOUS', iconKind: 'knob-goal', autoEnter: false },
  '/grill-me': { title: 'GRILL-ME', badge: 'INTERVIEW', iconKind: 'knob-chats', autoEnter: false },
  '/compact': { title: '/COMPACT', badge: 'RUN+ENTER', iconKind: 'knob', autoEnter: true },
  '/browser': { title: '/BROWSER', badge: 'WEB AGENT', iconKind: 'knob-plan', autoEnter: false },
  '/learn': { title: 'MODE:/LEARN', badge: 'SAVE SKILL', iconKind: 'knob-goal', autoEnter: false }
};

function parseWorkflowItems(listStr) {
  const rawList = String(listStr || ACTION_DEFS.knob.defaultWorkflowList)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (!rawList.length) {
    return parseWorkflowItems(ACTION_DEFS.knob.defaultWorkflowList);
  }

  return rawList.map((token) => {
    const forceEnter = token.endsWith('!');
    const cleanCmd = (forceEnter ? token.slice(0, -1) : token).trim();
    const keyLower = cleanCmd.toLowerCase();
    const preset = BUILTIN_WORKFLOW_STYLES[keyLower];
    const autoEnter = forceEnter || Boolean(preset && preset.autoEnter);
    const action = autoEnter ? `Slash:${cleanCmd}` : `Type:${cleanCmd} `;

    return {
      cmd: cleanCmd,
      title: preset ? preset.title : cleanCmd.toUpperCase().slice(0, 11),
      badge: preset ? preset.badge : (autoEnter ? 'RUN+ENTER' : 'CLICK:TYPE'),
      iconKind: preset ? preset.iconKind : 'knob-boost',
      autoEnter,
      action
    };
  });
}

function clampDialAngle(angle) {
  return Math.max(-225, Math.min(45, angle));
}

function createPluginInstance(adapterOptions = {}) {
  const adapter = new UlanziPluginAdapter({
    uuid: PLUGIN_UUID,
    ...adapterOptions
  });

  const contexts = new Map();
  const flashTimers = new Map();

  const hookBridge = new AntigravityHookBridge({
    port: adapterOptions.bridgePort !== undefined ? adapterOptions.bridgePort : undefined,
    doneHoldMs: adapterOptions.doneHoldMs || 8000,
    approvalDetectMs: adapterOptions.approvalDetectMs || 850,
    getRegisteredKeys: () =>
      Array.from(contexts.values()).map((e) => ({
        uuid: e.actionUuid,
        key: e.key,
        actionid: e.actionid,
        liveReactive: e.settings.liveReactive
      }))
  });

  const dispatchFn = adapterOptions.dispatchShortcut || sendShortcut;
  const longPressThreshold = adapterOptions.longPressMs || LONG_PRESS_MS;
  const alertPulseIntervalMs = adapterOptions.alertPulseMs || 550;
  const workingClockIntervalMs = adapterOptions.clockTickMs || 1000;

  let liveTicker = null;
  let pulsePhase = false;
  let spinnerAngle = 0;
  let syncedWorkflow = null;

  function syncWorkflowToPlanFast(wfItem) {
    if (!wfItem) return;
    syncedWorkflow = wfItem;
    for (const [ctx, e] of contexts.entries()) {
      if (e.settings && e.settings.kind === 'planfast') {
        refreshIcon(ctx, e, { forcePush: true });
      }
    }
  }

  function resolveEntry(actionUuid, context, incomingParam, meta = {}) {
    const prev = contexts.get(context) || {
      actionUuid,
      key: meta.key,
      actionid: meta.actionid,
      settings: {},
      runtime: {
        isListening: false,
        pttPressed: false,
        pttReleasedAt: 0,
        isPlanMode: false,
        knobLayer: 'scroll',
        workflowIdx: 0,
        dialAngle: -90,
        dialDownAt: 0,
        rotatedWhileHeld: false,
        keyDownAt: 0,
        inKeyPress: false,
        handledInPress: false,
        lastRunOnlyAt: 0,
        handledByKeyUpAt: 0,
        longPressFired: false,
        lastClickHandledAt: 0
      }
    };
    const effectiveAction = actionUuid || prev.actionUuid;
    const spec = ACTIONS[effectiveAction];
    if (!spec) return null;

    if (meta.key !== undefined) prev.key = meta.key;
    if (meta.actionid !== undefined) prev.actionid = meta.actionid;

    const merged = { ...prev.settings };
    if (incomingParam && typeof incomingParam === 'object') {
      const isV2 = Number(incomingParam.schemaVersion) >= 2 || Number(prev.settings.schemaVersion) >= 2;
      if (Number(incomingParam.schemaVersion) >= 2) {
        merged.schemaVersion = Number(incomingParam.schemaVersion);
      }

      const strFields = [
        'shortcut',
        'longPressShortcut',
        'stopShortcut',
        'voiceMode',
        'planFastBehavior',
        'fastShortcut',
        'windowTarget',
        'knobProfile',
        'workflowList',
        'ccwShortcut',
        'cwShortcut',
        'knobClickShortcut',
        'knobLongPressShortcut'
      ];
      for (const field of strFields) {
        if (typeof incomingParam[field] === 'string') {
          const v = incomingParam[field];
          merged[field] = /^type:/i.test(v.trimStart()) ? v.trimStart() : v.trim();
        }
      }

      // Automatically migrate saved v1 obsolete defaults on existing Deck buttons to verified Antigravity 2.0 defaults
      if (!isV2) {
        const legacySet = LEGACY_V1_SHORTCUTS[spec.kind];
        if (legacySet && merged.shortcut && legacySet.has(merged.shortcut)) {
          merged.shortcut = spec.defaultShortcut;
          if (spec.kind === 'planfast') {
            merged.planFastBehavior = 'cycle';
          }
        }
        if (spec.kind === 'knob' && merged.knobProfile === 'dual') {
          merged.knobProfile = 'workflows';
          merged.knobLongPressShortcut = '';
        }
        merged.schemaVersion = 2;
      }

      const boolFields = [
        'autoFocus',
        'returnFocus',
        'showBadge',
        'liveReactive',
        'autoSubmitOnStop',
        'knobWorkflowHoldMic'
      ];
      for (const field of boolFields) {
        if (typeof incomingParam[field] === 'boolean') {
          merged[field] = incomingParam[field];
        }
      }
    }

    const knobProfile = ['workflows', 'tri', 'dual', 'scroll', 'chats', 'custom'].includes(merged.knobProfile)
      ? merged.knobProfile
      : (spec.defaultKnobProfile || 'workflows');

    if (!prev.settings.knobProfile) {
      if (knobProfile === 'chats') prev.runtime.knobLayer = 'chats';
      else if (knobProfile === 'workflows') prev.runtime.knobLayer = 'workflows';
      else prev.runtime.knobLayer = 'scroll';
    } else if (incomingParam && incomingParam.knobProfile) {
      if (knobProfile === 'chats') prev.runtime.knobLayer = 'chats';
      else if (knobProfile === 'scroll' || knobProfile === 'dual' || knobProfile === 'tri') prev.runtime.knobLayer = 'scroll';
      else if (knobProfile === 'workflows') prev.runtime.knobLayer = 'workflows';
    }

    const workflowItems = parseWorkflowItems(merged.workflowList || spec.defaultWorkflowList);
    if (prev.runtime.workflowIdx >= workflowItems.length || prev.runtime.workflowIdx < 0) {
      prev.runtime.workflowIdx = 0;
    }

    const resolvedSettings = {
      schemaVersion: merged.schemaVersion || 2,
      actionUuid: effectiveAction,
      kind: spec.kind,
      shortcut: merged.shortcut || spec.defaultShortcut || '',
      longPressShortcut:
        merged.longPressShortcut !== undefined
          ? merged.longPressShortcut
          : (spec.defaultLongPressShortcut || ''),
      stopShortcut: merged.stopShortcut || '',
      // Configurable in Property Inspector: 'toggle' (default), 'ptt' (Push-to-Talk), or 'oneshot' (Win+H)
      voiceMode: ['toggle', 'ptt', 'oneshot'].includes(merged.voiceMode)
        ? merged.voiceMode
        : (spec.defaultVoiceMode || 'toggle'),
      autoSubmitOnStop: Boolean(merged.autoSubmitOnStop),
      planFastBehavior: ['toggle', 'cycle'].includes(merged.planFastBehavior)
        ? merged.planFastBehavior
        : (spec.defaultPlanFastBehavior || 'toggle'),
      fastShortcut: merged.fastShortcut || '',
      knobProfile,
      workflowList: merged.workflowList || spec.defaultWorkflowList || '',
      workflowItems,
      knobWorkflowHoldMic: merged.knobWorkflowHoldMic !== false,
      ccwShortcut: merged.ccwShortcut || spec.defaultScrollUp || 'WheelUp',
      cwShortcut: merged.cwShortcut || spec.defaultScrollDown || 'WheelDown',
      knobClickShortcut: merged.knobClickShortcut || spec.defaultClickShortcut || '',
      knobLongPressShortcut:
        merged.knobLongPressShortcut !== undefined
          ? merged.knobLongPressShortcut
          : (spec.defaultLongPressShortcut || ''),
      liveReactive: merged.liveReactive !== false,
      autoFocus: merged.autoFocus !== false,
      returnFocus: Boolean(merged.returnFocus),
      showBadge: merged.showBadge !== false,
      windowTarget: merged.windowTarget || 'Antigravity'
    };

    const entry = {
      actionUuid: effectiveAction,
      key: prev.key,
      actionid: prev.actionid,
      settings: resolvedSettings,
      runtime: prev.runtime
    };
    contexts.set(context, entry);
    return entry;
  }

  function resolveConfig(actionUuid, context, incomingParam) {
    const entry = resolveEntry(actionUuid, context, incomingParam);
    return entry ? entry.settings : null;
  }

  function getEffectiveKnobLayer(entry) {
    const p = entry.settings.knobProfile;
    if (p === 'workflows') return 'workflows';
    if (p === 'chats') return 'chats';
    if (p === 'scroll') return 'scroll';
    if (p === 'dual') return entry.runtime.knobLayer === 'chats' ? 'chats' : 'scroll';
    if (p === 'tri') return ['scroll', 'chats', 'workflows'].includes(entry.runtime.knobLayer) ? entry.runtime.knobLayer : 'scroll';
    return 'custom';
  }

  function getKnobVisualProps(entry, options = {}) {
    const cfg = entry.settings;
    const rt = entry.runtime;
    const effectiveLayer = getEffectiveKnobLayer(entry);

    if (effectiveLayer === 'workflows') {
      const items = cfg.workflowItems || parseWorkflowItems(cfg.workflowList);
      const current = items[rt.workflowIdx % items.length] || items[0];
      return {
        iconKind: current.iconKind,
        badge: current.badge,
        statusText: options.statusText || current.title,
        dialAngle: rt.dialAngle,
        stateIndex: 0
      };
    }

    const isCustom = cfg.knobProfile === 'custom';
    const iconKind = effectiveLayer === 'chats' ? 'knob-chats' : (isCustom ? 'knob-custom' : 'knob');
    let badge = '';
    if (cfg.knobProfile === 'dual') {
      badge = effectiveLayer === 'chats' ? 'ALT+UP/DN' : 'CLK:CHATS';
    } else if (cfg.knobProfile === 'tri') {
      badge = effectiveLayer === 'chats' ? 'HOLD:MODES' : 'HOLD:CHATS';
    } else if (cfg.knobProfile === 'chats') {
      badge = cfg.knobClickShortcut || 'ALT+UP/DN';
    } else if (cfg.knobProfile === 'scroll') {
      badge = cfg.knobClickShortcut || 'WHEEL';
    } else {
      badge = `${cfg.ccwShortcut}/${cfg.cwShortcut}`.toUpperCase();
    }

    let defaultTitle = effectiveLayer === 'chats' ? 'SWITCH CHAT' : 'CHAT SCROLL';
    if (isCustom) {
      defaultTitle =
        cfg.ccwShortcut.toLowerCase() === 'up' && cfg.cwShortcut.toLowerCase() === 'down'
          ? 'NAV OPTIONS'
          : 'CUSTOM KNOB';
    }

    return {
      iconKind,
      badge,
      statusText: options.statusText || (options.active ? undefined : defaultTitle),
      dialAngle: rt.dialAngle,
      stateIndex: effectiveLayer === 'chats' ? 1 : 0
    };
  }

  function isEntryVisuallyActive(entry, overrideActive) {
    if (typeof overrideActive === 'boolean') return overrideActive;
    if (entry.settings.kind === 'voice' && entry.runtime.isListening) return true;
    return false;
  }

  function pushIcon(context, entry, renderKind, renderOpts, stateIdx = 0, forcePush = false) {
    const pngBuf = renderActionIcon(renderKind, renderOpts);
    adapter.setKeyPngBuffer(context, pngBuf, {
      actionUuid: entry.actionUuid,
      key: entry.key,
      actionid: entry.actionid,
      stateIndex: stateIdx,
      forcePush
    });
  }

  function refreshIcon(context, entry, options = {}) {
    if (!entry || !entry.settings) return;
    const cfg = entry.settings;
    const snap = hookBridge.getSnapshot();
    const forcePush = Boolean(options.forcePush);

    // 1) Dedicated Live Agent Status Tile
    if (cfg.kind === 'status') {
      let renderKind = 'status-idle';
      let title = 'AGY IDLE';
      let badge = snap.elapsedMs > 0 ? snap.elapsedFormatted : 'READY';
      let active = Boolean(options.active);
      let stateIdx = 0;

      if (snap.state === 'working') {
        renderKind = 'status-working';
        title = snap.activity || 'WORKING';
        badge = snap.elapsedFormatted;
        stateIdx = 1;
      } else if (snap.state === 'waiting_approval') {
        renderKind = 'status-approval';
        active = pulsePhase;
        title = pulsePhase ? 'NEEDS OK!' : 'APPROVAL!';
        badge = pulsePhase ? (snap.approvalKind || 'PRESS OK') : snap.elapsedFormatted;
        stateIdx = 2;
      } else if (snap.state === 'done') {
        renderKind = 'status-done';
        title = 'DONE!';
        badge = snap.elapsedFormatted;
        stateIdx = 3;
      } else if (snap.state === 'error') {
        renderKind = 'reject';
        active = true;
        title = 'ERROR!';
        badge = snap.elapsedFormatted;
      } else if (snap.state === 'stopped') {
        renderKind = 'stop';
        active = false;
        title = snap.activity || 'STOPPED';
        badge = snap.elapsedFormatted;
      }

      pushIcon(
        context,
        entry,
        renderKind,
        {
          active,
          alertRing: snap.state === 'waiting_approval' && pulsePhase,
          spinnerAngle,
          shortcut: badge,
          showBadge: cfg.showBadge,
          statusText: options.statusText || title
        },
        stateIdx,
        forcePush
      );
      return;
    }

    // 2) Smart Knob
    if (cfg.kind === 'knob') {
      const kp = getKnobVisualProps(entry, {
        active: isEntryVisuallyActive(entry, options.active),
        statusText: options.statusText
      });
      pushIcon(
        context,
        entry,
        kp.iconKind,
        {
          active: isEntryVisuallyActive(entry, options.active),
          shortcut: kp.badge,
          showBadge: cfg.showBadge,
          statusText: kp.statusText,
          dialAngle: kp.dialAngle
        },
        kp.stateIndex,
        forcePush
      );
      return;
    }

    // 3) Plan / Fast Mode (syncs with Smart Knob Workflow Carousel unless user explicitly chose CLI Shift+Tab)
    if (cfg.kind === 'planfast') {
      if (syncedWorkflow && cfg.shortcut !== 'Shift+Tab') {
        const isPlanLike = syncedWorkflow.cmd === '/plan' || syncedWorkflow.cmd === '/browser';
        pushIcon(
          context,
          entry,
          isPlanLike ? 'planfast-plan' : 'planfast-fast',
          {
            active: Boolean(options.active),
            shortcut: syncedWorkflow.cmd.toUpperCase(),
            showBadge: cfg.showBadge,
            statusText: options.statusText || syncedWorkflow.title
          },
          isPlanLike ? 1 : 0,
          forcePush
        );
        return;
      }

      const isPlan = Boolean(entry.runtime.isPlanMode);
      const renderKind = isPlan ? 'planfast-plan' : 'planfast-fast';
      const badgeKey = !isPlan && cfg.fastShortcut ? cfg.fastShortcut : cfg.shortcut;
      pushIcon(
        context,
        entry,
        renderKind,
        {
          active: Boolean(options.active),
          shortcut: badgeKey,
          showBadge: cfg.showBadge,
          statusText: options.statusText
        },
        isPlan ? 1 : 0,
        forcePush
      );
      return;
    }

    // 4) Live Reactive Alert on APPROVE & REJECT keys when agent pauses needing permission!
    if (
      cfg.liveReactive &&
      !flashTimers.has(context) &&
      snap.state === 'waiting_approval' &&
      (cfg.kind === 'approve' || cfg.kind === 'reject')
    ) {
      const isApprove = cfg.kind === 'approve';
      const title = isApprove
        ? (pulsePhase ? 'APPROVE?' : 'NEEDS OK!')
        : (pulsePhase ? 'REJECT?' : 'DENY?');
      const badge = isApprove ? (snap.approvalKind || cfg.shortcut) : cfg.shortcut;

      pushIcon(
        context,
        entry,
        cfg.kind,
        {
          active: pulsePhase,
          alertRing: pulsePhase,
          shortcut: badge,
          showBadge: cfg.showBadge,
          statusText: options.statusText || title
        },
        pulsePhase ? 1 : 0,
        forcePush
      );
      return;
    }

    // 5) Live Reactive Stopwatch & DONE! state on STOP key while agent works!
    if (cfg.liveReactive && !flashTimers.has(context) && cfg.kind === 'stop') {
      if (snap.state === 'working' || snap.state === 'waiting_approval') {
        const isWaiting = snap.state === 'waiting_approval';
        pushIcon(
          context,
          entry,
          'stop',
          {
            active: !isWaiting,
            alertRing: isWaiting && pulsePhase,
            shortcut: snap.elapsedFormatted,
            showBadge: true,
            statusText: options.statusText || (isWaiting ? 'WAITING' : 'WORKING')
          },
          1,
          forcePush
        );
        return;
      }
      if (snap.state === 'done') {
        pushIcon(
          context,
          entry,
          'status-done',
          {
            active: false,
            shortcut: snap.elapsedFormatted,
            showBadge: true,
            statusText: 'DONE!'
          },
          0,
          forcePush
        );
        return;
      }
      if (snap.state === 'error') {
        pushIcon(
          context,
          entry,
          'reject',
          {
            active: true,
            shortcut: snap.elapsedFormatted,
            showBadge: true,
            statusText: 'ERROR!'
          },
          1,
          forcePush
        );
        return;
      }
    }

    // 6) Standard rendering for all actions
    const active = isEntryVisuallyActive(entry, options.active);
    const activeShortcut =
      cfg.kind === 'voice' && active && cfg.stopShortcut ? cfg.stopShortcut : cfg.shortcut;

    pushIcon(
      context,
      entry,
      cfg.kind,
      {
        active,
        shortcut: activeShortcut,
        showBadge: cfg.showBadge,
        statusText: options.statusText
      },
      active ? 1 : 0,
      forcePush
    );
  }

  function refreshReactiveKeys(onlyWorkingClocks = false) {
    for (const [context, entry] of contexts.entries()) {
      const k = entry.settings.kind;
      if (onlyWorkingClocks && k !== 'status' && k !== 'stop') {
        continue;
      }
      if (k === 'status' || (entry.settings.liveReactive && (k === 'approve' || k === 'reject' || k === 'stop'))) {
        if (!flashTimers.has(context)) {
          refreshIcon(context, entry);
        }
      }
    }
  }

  function updateLiveTickerSchedule() {
    if (liveTicker) {
      clearInterval(liveTicker);
      liveTicker = null;
    }

    const snap = hookBridge.getSnapshot();
    if (snap.state === 'waiting_approval') {
      liveTicker = setInterval(() => {
        pulsePhase = !pulsePhase;
        refreshReactiveKeys(false);
      }, alertPulseIntervalMs);
    } else if (snap.state === 'working') {
      liveTicker = setInterval(() => {
        spinnerAngle = (spinnerAngle + 60) % 360;
        refreshReactiveKeys(true);
      }, workingClockIntervalMs);
    }
  }

  hookBridge.on('stateChange', () => {
    pulsePhase = true;
    spinnerAngle = (spinnerAngle + 45) % 360;
    refreshReactiveKeys();
    updateLiveTickerSchedule();
  });

  function flashButton(context, entry, statusText, durationMs = 380, activeFlash = true) {
    if (flashTimers.has(context)) {
      clearTimeout(flashTimers.get(context));
    }
    refreshIcon(context, entry, { active: activeFlash, statusText });
    const timer = setTimeout(() => {
      flashTimers.delete(context);
      const latest = contexts.get(context);
      if (latest) {
        refreshIcon(context, latest);
      }
    }, durationMs);
    flashTimers.set(context, timer);
  }

  async function sendConfiguredShortcut(context, entry, shortcutToFire, options = {}) {
    const cfg = entry.settings;
    if (!shortcutToFire) return;

    const flashOnTrigger = options.flash !== false;
    if (flashOnTrigger) {
      flashButton(
        context,
        entry,
        options.statusText,
        options.durationMs || (cfg.kind === 'voice' ? 550 : 380),
        options.activeFlash !== false
      );
    } else {
      refreshIcon(context, entry, { statusText: options.statusText });
    }

    try {
      const result = await dispatchFn(shortcutToFire, {
        autoFocus: cfg.autoFocus,
        returnFocus: cfg.returnFocus,
        windowTarget: cfg.windowTarget,
        repeat: options.repeat || 1
      });
      if (cfg.autoFocus && result && result.focused === false) {
        entry.runtime.isListening = false;
        flashButton(context, entry, 'NO WIN', 650, true);
      }
    } catch (err) {
      console.error(`[Antigravity] Failed to trigger "${shortcutToFire}":`, err.message);
      entry.runtime.isListening = false;
      flashButton(context, entry, 'ERR KEY', 700, true);
    }
  }

  function buildVoiceStopShortcut(cfg) {
    const baseStop = cfg.stopShortcut || cfg.shortcut;
    if (cfg.autoSubmitOnStop && baseStop && !/^seq:/i.test(baseStop)) {
      return `Seq:${baseStop},200ms,Enter`;
    }
    return baseStop;
  }

  async function handleVoiceTrigger(context, entry) {
    const cfg = entry.settings;
    if (cfg.voiceMode === 'oneshot') {
      entry.runtime.isListening = false;
      await sendConfiguredShortcut(context, entry, cfg.shortcut, { flash: true });
      return;
    }

    const nextListening = !entry.runtime.isListening;
    entry.runtime.isListening = nextListening;
    const keyToSend = nextListening ? cfg.shortcut : buildVoiceStopShortcut(cfg);
    await sendConfiguredShortcut(context, entry, keyToSend, { flash: false });
  }

  async function startVoicePtt(context, entry) {
    const rt = entry.runtime;
    if (rt.pttPressed) return; // Already started on keyDown or run during this hold!
    rt.pttPressed = true;
    rt.isListening = true;
    await sendConfiguredShortcut(context, entry, entry.settings.shortcut, { flash: false });
  }

  async function stopVoicePtt(context, entry) {
    const rt = entry.runtime;
    if (!rt.pttPressed) return;
    rt.pttPressed = false;
    rt.pttReleasedAt = Date.now();
    rt.isListening = false;
    const stopKey = buildVoiceStopShortcut(entry.settings);
    await sendConfiguredShortcut(context, entry, stopKey, { flash: false });
  }

  async function handlePlanFastTrigger(context, entry) {
    const cfg = entry.settings;
    if (cfg.planFastBehavior === 'cycle' || (syncedWorkflow && cfg.shortcut !== 'Shift+Tab')) {
      const targetShortcut = syncedWorkflow ? syncedWorkflow.action : cfg.shortcut;
      const targetLabel = syncedWorkflow ? syncedWorkflow.cmd.toUpperCase() : 'MODE CYCLE';
      await sendConfiguredShortcut(context, entry, targetShortcut, {
        flash: true,
        statusText: targetLabel,
        durationMs: 360
      });
      return;
    }

    const enteringPlan = !entry.runtime.isPlanMode;
    entry.runtime.isPlanMode = enteringPlan;
    const keyToSend = enteringPlan ? cfg.shortcut : (cfg.fastShortcut || cfg.shortcut);
    await sendConfiguredShortcut(context, entry, keyToSend, { flash: false });
  }

  function resolveKnobRotationAction(entry, isClockwise) {
    const cfg = entry.settings;
    const spec = ACTION_DEFS.knob;
    const layer = getEffectiveKnobLayer(entry);

    if (layer === 'custom') {
      return {
        shortcut: isClockwise ? cfg.cwShortcut : cfg.ccwShortcut,
        label: isClockwise ? 'TURN CW' : 'TURN CCW'
      };
    }

    if (layer === 'chats') {
      return {
        shortcut: isClockwise ? spec.defaultNextChat : spec.defaultPrevChat,
        label: isClockwise ? 'NEXT CHAT' : 'PREV CHAT'
      };
    }

    return {
      shortcut: isClockwise ? (cfg.cwShortcut || spec.defaultScrollDown) : (cfg.ccwShortcut || spec.defaultScrollUp),
      label: isClockwise ? 'SCROLL DN' : 'SCROLL UP'
    };
  }

  async function handleKnobRotate(context, entry, ticks, isPressedRotate = false) {
    if (!ticks) return;
    const isClockwise = ticks > 0;
    const steps = Math.min(6, Math.max(1, Math.abs(Math.round(ticks))));

    if (isPressedRotate || entry.runtime.dialDownAt > 0) {
      entry.runtime.rotatedWhileHeld = true;
    }

    // D200X push-and-turn (`hold-right` / `hold-left`) switches layers directly in `tri` / `dual` profiles!
    if (isPressedRotate && (entry.settings.knobProfile === 'tri' || entry.settings.knobProfile === 'dual')) {
      const order = entry.settings.knobProfile === 'tri' ? ['scroll', 'chats', 'workflows'] : ['scroll', 'chats'];
      const cur = getEffectiveKnobLayer(entry);
      const dir = isClockwise ? 1 : -1;
      const nextLayer = order[(((order.indexOf(cur) + dir) % order.length) + order.length) % order.length];
      entry.runtime.knobLayer = nextLayer;
      entry.runtime.dialAngle = -90;
      const titles = { scroll: 'MODE:SCROLL', chats: 'MODE:CHATS', workflows: 'MODE:SLASH' };
      flashButton(context, entry, titles[nextLayer], 450, true);
      return;
    }

    const deltaDeg = (isClockwise ? 1 : -1) * Math.min(3, steps) * 28;
    let nextAngle = entry.runtime.dialAngle + deltaDeg;
    if (nextAngle > 45) nextAngle = -205;
    if (nextAngle < -225) nextAngle = 25;
    entry.runtime.dialAngle = clampDialAngle(nextAngle);

    // In Workflows Carousel layer, rotating browses `/plan`, `/boost`, `/goal`, `/compact`... on the Deck LCD!
    if (getEffectiveKnobLayer(entry) === 'workflows') {
      const items = entry.settings.workflowItems || parseWorkflowItems(entry.settings.workflowList);
      const dir = isClockwise ? 1 : -1;
      const nextIdx = (((entry.runtime.workflowIdx + dir) % items.length) + items.length) % items.length;
      entry.runtime.workflowIdx = nextIdx;
      syncWorkflowToPlanFast(items[nextIdx]);
      refreshIcon(context, entry, { forcePush: true });
      return;
    }

    const { shortcut, label } = resolveKnobRotationAction(entry, isClockwise);
    await sendConfiguredShortcut(context, entry, shortcut, {
      repeat: steps,
      flash: true,
      activeFlash: false,
      statusText: label,
      durationMs: 320
    });
  }

  async function applySelectedWorkflowFromKnob(context, entry, withVoiceMic = false) {
    const items = entry.settings.workflowItems || parseWorkflowItems(entry.settings.workflowList);
    const selected = items[entry.runtime.workflowIdx % items.length] || items[0];
    if (!selected) return;

    const openMic = withVoiceMic && !selected.autoEnter;
    await sendConfiguredShortcut(context, entry, selected.action, {
      flash: true,
      statusText: openMic ? 'MODE + MIC!' : 'APPLIED!',
      durationMs: 480
    });

    if (openMic) {
      const voiceKey = process.platform === 'darwin' ? 'Cmd+M' : 'Ctrl+M';
      await new Promise((r) => setTimeout(r, 150));
      await dispatchFn(voiceKey, {
        autoFocus: false,
        returnFocus: false,
        windowTarget: entry.settings.windowTarget
      });
    }
  }

  async function handleKnobClick(context, entry, isLongPress = false) {
    const now = Date.now();
    if (!isLongPress && now - entry.runtime.lastClickHandledAt < 80) {
      return;
    }
    entry.runtime.lastClickHandledAt = now;

    const cfg = entry.settings;
    const layer = getEffectiveKnobLayer(entry);

    // 1) Dedicated Workflows Dial (`/plan`, `/boost`, `/goal`, `/grill-me`, `/compact`...)
    if (cfg.knobProfile === 'workflows') {
      if (isLongPress && cfg.knobWorkflowHoldMic) {
        await applySelectedWorkflowFromKnob(context, entry, true);
        return;
      }
      if (isLongPress && cfg.knobLongPressShortcut) {
        await sendConfiguredShortcut(context, entry, cfg.knobLongPressShortcut, {
          flash: true,
          statusText: 'LONG PRESS!',
          durationMs: 480
        });
        return;
      }
      await applySelectedWorkflowFromKnob(context, entry, false);
      return;
    }

    // 2) 3-in-1 Multi-Layer Dial (`tri`: Hold switches Scroll -> Chats -> Workflows; Click executes!)
    if (cfg.knobProfile === 'tri') {
      if (isLongPress) {
        const order = ['scroll', 'chats', 'workflows'];
        const nextLayer = order[(order.indexOf(layer) + 1) % order.length];
        entry.runtime.knobLayer = nextLayer;
        entry.runtime.dialAngle = -90;
        const titles = { scroll: 'MODE:SCROLL', chats: 'MODE:CHATS', workflows: 'MODE:SLASH' };
        flashButton(context, entry, titles[nextLayer], 450, true);
        return;
      }
      if (layer === 'workflows') {
        await applySelectedWorkflowFromKnob(context, entry, false);
        return;
      }
      if (cfg.knobClickShortcut) {
        await sendConfiguredShortcut(context, entry, cfg.knobClickShortcut, {
          flash: true,
          statusText: 'KNOB CLICK!',
          durationMs: 400
        });
      }
      return;
    }

    // 3) Dual-Layer or Single-Function Knob Profiles
    if (isLongPress && cfg.knobLongPressShortcut) {
      await sendConfiguredShortcut(context, entry, cfg.knobLongPressShortcut, {
        flash: true,
        statusText: 'LONG PRESS!',
        durationMs: 480
      });
      return;
    }

    if (cfg.knobProfile === 'dual') {
      entry.runtime.knobLayer = entry.runtime.knobLayer === 'scroll' ? 'chats' : 'scroll';
      entry.runtime.dialAngle = -90;
      const modeTitle = entry.runtime.knobLayer === 'chats' ? 'MODE:CHATS' : 'MODE:SCROLL';
      flashButton(context, entry, modeTitle, 420, true);
      return;
    }

    if (cfg.knobClickShortcut) {
      await sendConfiguredShortcut(context, entry, cfg.knobClickShortcut, {
        flash: true,
        statusText: 'KNOB CLICK!',
        durationMs: 400
      });
    }
  }

  async function executeEntry(context, entry) {
    if (!entry || !entry.settings) return;
    const kind = entry.settings.kind;

    if (kind === 'approve' || kind === 'reject' || kind === 'stop') {
      hookBridge.notifyUserDeckAction(kind);
    }

    if (kind === 'voice') {
      await handleVoiceTrigger(context, entry);
      return;
    }
    if (kind === 'planfast') {
      await handlePlanFastTrigger(context, entry);
      return;
    }
    if (kind === 'knob') {
      await handleKnobClick(context, entry, false);
      return;
    }
    if (kind === 'status') {
      await sendConfiguredShortcut(context, entry, entry.settings.shortcut, {
        flash: true,
        statusText: 'FOCUSED!',
        durationMs: 340
      });
      return;
    }

    await sendConfiguredShortcut(context, entry, entry.settings.shortcut, { flash: true });
  }

  adapter.on('connected', () => {
    console.log(`[Antigravity] Connected to Ulanzi Studio (${adapter.wsUrl})`);
  });

  adapter.on('add', (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (entry) {
      refreshIcon(evt.context, entry, { forcePush: true });
    }
  });

  adapter.on('setActive', (evt) => {
    if (evt && evt.active === false) return;
    if (evt && evt.actionUuid && ACTIONS[evt.actionUuid] && evt.context && !contexts.has(evt.context)) {
      resolveEntry(evt.actionUuid, evt.context, evt.param || {}, evt);
    }
    for (const [context, entry] of contexts.entries()) {
      refreshIcon(context, entry, { forcePush: true });
    }
  });

  adapter.on('settings', async (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (!entry) return;

    if (evt.param && evt.param.__resetListening) {
      entry.runtime.isListening = false;
      entry.runtime.pttPressed = false;
    }
    if (evt.param && evt.param.__flipPlanFast) {
      entry.runtime.isPlanMode = !entry.runtime.isPlanMode;
    }
    if (evt.param && evt.param.__simulateState) {
      hookBridge.processHookEvent({ simulate: evt.param.__simulateState });
      return;
    }

    refreshIcon(evt.context, entry);

    if (evt.param && evt.param.__testRotate) {
      await handleKnobRotate(evt.context, entry, Number(evt.param.__testRotate) || 1);
      return;
    }
    if (evt.param && evt.param.__testTrigger) {
      await executeEntry(evt.context, entry);
    }
  });

  function knobHasLongPressAction(entry) {
    if (!entry || !entry.settings) return false;
    const cfg = entry.settings;
    return (
      cfg.knobProfile === 'tri' ||
      (cfg.knobProfile === 'workflows' && cfg.knobWorkflowHoldMic) ||
      Boolean(cfg.knobLongPressShortcut)
    );
  }

  adapter.on('dialRotate', async (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (!entry || entry.settings.kind !== 'knob') return;
    await handleKnobRotate(evt.context, entry, evt.ticks, Boolean(evt.pressed));
  });

  adapter.on('dialDown', (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (!entry || entry.settings.kind !== 'knob') return;
    entry.runtime.dialDownAt = Date.now();
    entry.runtime.rotatedWhileHeld = false;
  });

  adapter.on('dialUp', async (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (!entry || entry.settings.kind !== 'knob') return;
    const rt = entry.runtime;
    const heldMs = rt.dialDownAt ? Date.now() - rt.dialDownAt : 0;
    const wasRotated = rt.rotatedWhileHeld;
    rt.dialDownAt = 0;
    rt.rotatedWhileHeld = false;
    if (wasRotated) return;
    const isLong = heldMs >= longPressThreshold && knobHasLongPressAction(entry);
    await handleKnobClick(evt.context, entry, isLong);
  });

  adapter.on('dialPress', async (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (!entry || entry.settings.kind !== 'knob') return;
    await handleKnobClick(evt.context, entry, false);
  });

  adapter.on('keyDown', async (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (!entry) return;

    if (entry.settings.kind === 'knob') {
      entry.runtime.dialDownAt = Date.now();
      entry.runtime.rotatedWhileHeld = false;
      entry.runtime.inKeyPress = true;
      entry.runtime.handledInPress = false;
      return;
    }

    // Push-to-Talk mode: start recording immediately when finger presses down
    if (entry.settings.kind === 'voice' && entry.settings.voiceMode === 'ptt') {
      await startVoicePtt(evt.context, entry);
      return;
    }

    // Toggle / Standard mode: start a fresh physical press cycle; never fire on keyDown
    entry.runtime.inKeyPress = true;
    entry.runtime.handledInPress = false;
    entry.runtime.keyDownAt = Date.now();
    entry.runtime.longPressFired = false;
  });

  adapter.on('keyUp', async (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (!entry) return;

    if (entry.settings.kind === 'knob') {
      const rt = entry.runtime;
      const alreadyHandled =
        rt.handledInPress || Boolean(rt.lastRunOnlyAt && Date.now() - rt.lastRunOnlyAt < 5000);
      const heldMs = rt.dialDownAt ? Date.now() - rt.dialDownAt : 0;
      const wasRotated = rt.rotatedWhileHeld;
      const hadDown = Boolean(rt.dialDownAt || rt.inKeyPress);

      rt.dialDownAt = 0;
      rt.rotatedWhileHeld = false;
      rt.inKeyPress = false;
      rt.handledInPress = false;
      rt.lastRunOnlyAt = 0;

      if (alreadyHandled || wasRotated || !hadDown) return;

      rt.handledByKeyUpAt = Date.now();
      const isLong = heldMs >= longPressThreshold && knobHasLongPressAction(entry);
      await handleKnobClick(evt.context, entry, isLong);
      return;
    }

    // Push-to-Talk mode: stop recording as soon as finger releases the button
    if (entry.settings.kind === 'voice' && entry.settings.voiceMode === 'ptt') {
      await stopVoicePtt(evt.context, entry);
      return;
    }

    const rt = entry.runtime;
    const wasInPress = rt.inKeyPress;
    const alreadyHandled =
      rt.handledInPress || Boolean(rt.lastRunOnlyAt && Date.now() - rt.lastRunOnlyAt < 5000);
    const heldMs = rt.keyDownAt ? Date.now() - rt.keyDownAt : 0;

    rt.inKeyPress = false;
    rt.handledInPress = false;
    rt.lastRunOnlyAt = 0;
    rt.keyDownAt = 0;

    // If `run` already fired when the button was pressed down, NEVER fire again on release (`keyUp`)!
    if (alreadyHandled) {
      return;
    }

    // Fallback for Ulanzi firmwares that only emit `keydown` + `keyup` without emitting `run` on press
    if (wasInPress) {
      rt.handledByKeyUpAt = Date.now();

      if (
        entry.settings.kind !== 'voice' &&
        entry.settings.longPressShortcut &&
        heldMs >= longPressThreshold
      ) {
        rt.longPressFired = true;
        await sendConfiguredShortcut(evt.context, entry, entry.settings.longPressShortcut, {
          flash: true,
          statusText: 'LONG PRESS!',
          durationMs: 480
        });
        setTimeout(() => {
          rt.longPressFired = false;
        }, 150);
        return;
      }

      await executeEntry(evt.context, entry);
    }
  });

  adapter.on('run', async (evt) => {
    const entry = resolveEntry(evt.actionUuid, evt.context, evt.param, evt);
    if (!entry) return;

    const rt = entry.runtime;

    // Push-to-Talk mode:
    // - If Ulanzi sent `run` on press (without prior `keyDown`), start PTT now (and wait for `keyUp` to stop).
    // - If `keyDown` already started PTT, `startVoicePtt` is a no-op (`rt.pttPressed === true`).
    // - If `run` arrived right after `keyUp` finished PTT, ignore trailing `run`.
    if (entry.settings.kind === 'voice' && entry.settings.voiceMode === 'ptt') {
      if (rt.pttPressed) return;
      if (rt.pttReleasedAt && Date.now() - rt.pttReleasedAt < 1000) {
        rt.pttReleasedAt = 0;
        return;
      }
      await startVoicePtt(evt.context, entry);
      return;
    }

    if (rt.longPressFired) {
      rt.longPressFired = false;
      return;
    }

    // Case A: `run` arrives while finger is still holding the button (`keyDown` happened first)
    if (rt.inKeyPress) {
      if (rt.handledInPress) return;
      rt.handledInPress = true;
      await executeEntry(evt.context, entry);
      return;
    }

    // Case B: Trailing `run` arrives right AFTER `keyUp` already executed this physical click
    if (rt.handledByKeyUpAt && Date.now() - rt.handledByKeyUpAt < 180) {
      rt.handledByKeyUpAt = 0;
      return;
    }

    // Case C: Hardware bounce guard for `run`-only events
    if (rt.lastRunOnlyAt && Date.now() - rt.lastRunOnlyAt < 160) {
      return;
    }

    rt.lastRunOnlyAt = Date.now();
    await executeEntry(evt.context, entry);
  });

  adapter.on('clear', (evt) => {
    if (Array.isArray(evt.param)) {
      for (const item of evt.param) {
        if (!item) continue;
        const ctx = item.context || (item.uuid ? `${item.uuid}___${item.key}___${item.actionid}` : '');
        if (ctx) {
          adapter.cleanupContextFile(ctx);
          contexts.delete(ctx);
        } else if (item.key !== undefined && item.actionid !== undefined) {
          for (const k of contexts.keys()) {
            if (k.endsWith(`___${item.key}___${item.actionid}`)) {
              adapter.cleanupContextFile(k);
              contexts.delete(k);
            }
          }
        }
      }
    } else if (evt.context) {
      adapter.cleanupContextFile(evt.context);
      contexts.delete(evt.context);
    }
  });

  adapter.on('error', (err) => {
    console.error('[Antigravity] WebSocket error:', err.message);
  });

  return {
    adapter,
    hookBridge,
    contexts,
    resolveConfig,
    async start() {
      if (adapterOptions.warmWorker !== false) {
        warmUpKeystrokeWorker();
      }
      if (adapterOptions.enableHookBridge !== false) {
        await hookBridge.start();
      }
      adapter.start();
    },
    stop() {
      if (liveTicker) {
        clearInterval(liveTicker);
        liveTicker = null;
      }
      for (const timer of flashTimers.values()) clearTimeout(timer);
      flashTimers.clear();
      hookBridge.stop();
      adapter.stop();
      stopKeystrokeWorker();
    }
  };
}

if (require.main === module) {
  const instance = createPluginInstance();
  instance.start();

  process.on('SIGINT', () => {
    instance.stop();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    instance.stop();
    process.exit(0);
  });
}

module.exports = {
  PLUGIN_UUID,
  ACTIONS,
  createPluginInstance
};
