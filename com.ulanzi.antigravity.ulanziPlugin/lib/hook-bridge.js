'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const DEFAULT_BRIDGE_PORT = 3907;

const TOOL_ACTIVITY_MAP = {
  run_command: 'RUN CMD',
  edit_file: 'EDITING',
  write_file: 'WRITING',
  read_file: 'READING',
  search_web: 'WEB SRCH',
  invoke_subagent: 'SUBAGENT',
  run_workflow: 'WORKFLOW',
  ask_question: 'QUESTION'
};

function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}H${String(remMins).padStart(2, '0')}M`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function listTaskLogFiles(artifactDir) {
  if (!artifactDir) return null;
  try {
    const tasksDir = path.join(artifactDir, '.system_generated', 'tasks');
    if (!fs.existsSync(tasksDir)) return new Set();
    const files = fs.readdirSync(tasksDir).filter((f) => f.endsWith('.log'));
    return new Set(files);
  } catch {
    return null;
  }
}

/**
 * Local loopback HTTP server (`127.0.0.1:3907`) that receives real-time
 * Antigravity lifecycle hook events and tracks live agent state:
 * - `idle`
 * - `working` (with elapsed timer & current tool activity)
 * - `waiting_approval` (triggers physical blinking on Approve & Reject keys!)
 * - `done` (shows green DONE! + final elapsed duration)
 * - `error` / `stopped`
 */
class AntigravityHookBridge extends EventEmitter {
  constructor(options = {}) {
    super();
    this.host = '127.0.0.1';
    this.port = options.port !== undefined ? Number(options.port) : DEFAULT_BRIDGE_PORT;
    this.doneHoldMs = options.doneHoldMs || 8000;
    this.approvalDetectMs = options.approvalDetectMs || 850;

    this.server = null;
    this.boundPort = 0;

    this.state = 'idle'; // 'idle' | 'working' | 'waiting_approval' | 'done' | 'error' | 'stopped'
    this.activity = 'READY';
    this.approvalKind = ''; // 'CMD?' | 'FILE?' | 'PLAN?' | 'INPUT?'
    this.conversationId = '';
    this.startedAt = 0;
    this.lastDurationMs = 0;
    this.pendingToolId = '';
    this.lastPlanRequestedFeedback = false;
    this.transcriptPath = '';
    this.artifactDir = '';

    this._approvalTimer = null;
    this._taskPollTimer = null;
    this._transcriptPollTimer = null;
    this._lastTranscriptStep = -1;
    this._pendingStepSeenAt = 0;
    this._pendingBaselineTasks = null;
    this._doneResetTimer = null;
    this.getRegisteredKeysFn = typeof options.getRegisteredKeys === 'function' ? options.getRegisteredKeys : null;
    this.recentEvents = [];
  }

  start() {
    if (this.server) return Promise.resolve(this.boundPort);

    return new Promise((resolve) => {
      this.server = http.createServer((req, res) => this._handleHttp(req, res));

      this.server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(`[Antigravity] Hook bridge port ${this.port} already in use; continuing without rebinding.`);
        } else {
          console.error('[Antigravity] Hook bridge error:', err.message);
        }
        resolve(0);
      });

      this.server.listen(this.port, this.host, () => {
        const addr = this.server.address();
        this.boundPort = addr ? addr.port : this.port;
        console.log(`[Antigravity] Live Hook Bridge listening on http://${this.host}:${this.boundPort}`);
        resolve(this.boundPort);
      });
    });
  }

  stop() {
    this._clearTimers();
    if (this.server) {
      try {
        this.server.close();
      } catch {}
      this.server = null;
      this.boundPort = 0;
    }
  }

  getSnapshot() {
    const now = Date.now();
    const elapsedMs =
      (this.state === 'working' || this.state === 'waiting_approval') && this.startedAt
        ? now - this.startedAt
        : this.lastDurationMs;

    return {
      state: this.state,
      activity: this.activity,
      approvalKind: this.approvalKind,
      conversationId: this.conversationId,
      elapsedMs,
      elapsedFormatted: formatElapsed(elapsedMs)
    };
  }

  /**
   * Called when user physically presses Approve, Reject, or Stop on the Ulanzi Deck
   * so pulsing alerts clear immediately on touch without waiting for next hook round-trip.
   */
  notifyUserDeckAction(actionKind) {
    this._clearApprovalWatchers();
    if (actionKind === 'approve' && this.state === 'waiting_approval') {
      this.lastPlanRequestedFeedback = false;
      if (!this.startedAt) this.startedAt = Date.now();
      this._setState('working', 'WORKING', '');
    } else if (actionKind === 'reject' && this.state === 'waiting_approval') {
      this.lastPlanRequestedFeedback = false;
      this._finishTurn('stopped', 'REJECTED');
    } else if (actionKind === 'stop' && (this.state === 'working' || this.state === 'waiting_approval')) {
      this._finishTurn('stopped', 'STOPPED');
    }
  }

  _clearApprovalWatchers() {
    if (this._approvalTimer) {
      clearTimeout(this._approvalTimer);
      this._approvalTimer = null;
    }
    if (this._taskPollTimer) {
      clearInterval(this._taskPollTimer);
      this._taskPollTimer = null;
    }
    if (this._transcriptPollTimer) {
      clearInterval(this._transcriptPollTimer);
      this._transcriptPollTimer = null;
    }
    this._pendingStepSeenAt = 0;
    this._pendingBaselineTasks = null;
  }

  _clearTimers() {
    this._clearApprovalWatchers();
    if (this._doneResetTimer) {
      clearTimeout(this._doneResetTimer);
      this._doneResetTimer = null;
    }
  }

  _setState(nextState, activity, approvalKind = '') {
    const changed =
      this.state !== nextState ||
      this.activity !== activity ||
      this.approvalKind !== approvalKind;

    this.state = nextState;
    if (activity) this.activity = activity;
    this.approvalKind = approvalKind;

    if (changed) {
      this.emit('stateChange', this.getSnapshot());
    }
  }

  _ensureWorkingClock(conversationId, isNewTurn = false) {
    if (this._doneResetTimer) {
      clearTimeout(this._doneResetTimer);
      this._doneResetTimer = null;
    }
    const idleLike =
      this.state === 'idle' ||
      this.state === 'done' ||
      this.state === 'error' ||
      this.state === 'stopped';

    if (idleLike || (isNewTurn && conversationId !== this.conversationId) || !this.startedAt) {
      this.startedAt = Date.now();
      this.lastDurationMs = 0;
    }
    if (conversationId) {
      this.conversationId = conversationId;
    }
  }

  _finishTurn(finalState, label) {
    this._clearApprovalWatchers();
    if (this._doneResetTimer) {
      clearTimeout(this._doneResetTimer);
    }
    if (this.startedAt) {
      this.lastDurationMs = Math.max(0, Date.now() - this.startedAt);
    }
    this.startedAt = 0;
    this.pendingToolId = '';
    this._setState(finalState, label, '');

    this._doneResetTimer = setTimeout(() => {
      this._doneResetTimer = null;
      if (this.state === finalState) {
        this._setState('idle', 'READY', '');
      }
    }, this.doneHoldMs);
  }

  processHookEvent(payload) {
    if (!payload || typeof payload !== 'object') return;

    // Support direct simulation triggers from Property Inspector or tests
    if (payload.simulate) {
      this._handleSimulation(payload.simulate);
      return;
    }

    const evt = String(payload.hookEventName || '').trim();
    const convId = payload.conversationId || '';
    this.recentEvents.push({
      at: new Date().toISOString(),
      evt: evt || 'unknown',
      tool: payload.toolCall ? payload.toolCall.name : undefined
    });
    if (this.recentEvents.length > 10) this.recentEvents.shift();

    if (evt === 'SessionStart') {
      this.conversationId = convId;
      return;
    }

    if (evt === 'PreInvocation') {
      this._clearApprovalWatchers();
      this.lastPlanRequestedFeedback = false;
      if (payload.transcriptPath) this.transcriptPath = payload.transcriptPath;
      if (payload.artifactDirectoryPath) this.artifactDir = payload.artifactDirectoryPath;
      this._ensureWorkingClock(convId, payload.invocationNum === 0);
      this._setState('working', 'THINKING', '');
      this._startTranscriptWatcher();
      return;
    }

    if (evt === 'PreToolUse') {
      this._clearApprovalWatchers();
      this._ensureWorkingClock(convId, false);

      const tool = payload.toolCall || {};
      const toolName = String(tool.name || '').toLowerCase();
      const args = tool.args || {};
      this.pendingToolId = tool.id || toolName;

      // Track if agent is writing/editing a Plan artifact that requests user feedback
      if ((toolName === 'write_file' || toolName === 'edit_file') && args.ArtifactMetadata && args.ArtifactMetadata.RequestFeedback) {
        this.lastPlanRequestedFeedback = true;
      }

      // 1) `ask_question` always blocks waiting for user choice
      if (toolName === 'ask_question') {
        this._setState('waiting_approval', 'QUESTION!', 'INPUT?');
        return;
      }

      const activity = TOOL_ACTIVITY_MAP[toolName] || 'WORKING';
      this._setState('working', activity, '');

      // 2) Smart Permission-Gate Detector for `run_command` and file/network tools
      this._armApprovalDetector(toolName, args, payload.artifactDirectoryPath);
      return;
    }

    if (evt === 'PostToolUse') {
      this._clearApprovalWatchers();
      this.pendingToolId = '';
      if (payload.transcriptPath) this.transcriptPath = payload.transcriptPath;
      if (payload.artifactDirectoryPath) this.artifactDir = payload.artifactDirectoryPath;
      this._ensureWorkingClock(convId, false);
      const tool = payload.toolCall || {};
      const tName = String(tool.name || '').toLowerCase();
      const tArgs = tool.args || {};
      if ((tName === 'write_file' || tName === 'edit_file') && tArgs.ArtifactMetadata && tArgs.ArtifactMetadata.RequestFeedback) {
        this.lastPlanRequestedFeedback = true;
      }
      this._setState('working', 'WORKING', '');
      this._startTranscriptWatcher();
      return;
    }

    if (evt === 'PostInvocation') {
      if (this.state === 'working') {
        this._setState('working', 'WORKING', '');
      }
      return;
    }

    if (evt === 'Stop') {
      this._clearApprovalWatchers();
      const reason = String(payload.terminationReason || 'NO_TOOL_CALL');

      // If agent stopped right after presenting an executable Plan artifact (`RequestFeedback: true`), alert for approval!
      if (reason === 'NO_TOOL_CALL' && this.lastPlanRequestedFeedback) {
        this.lastPlanRequestedFeedback = false;
        this._setState('waiting_approval', 'PLAN READY', 'PLAN?');
        return;
      }

      this.lastPlanRequestedFeedback = false;
      if (reason === 'ERROR') {
        this._finishTurn('error', 'ERROR!');
      } else if (reason === 'USER_CANCELED') {
        this._finishTurn('stopped', 'STOPPED');
      } else {
        this._finishTurn('done', 'DONE!');
      }
    }
  }

  _startTranscriptWatcher() {
    if (!this.transcriptPath || this._transcriptPollTimer) return;
    const tail = this._readRecentTranscriptTail();
    if (tail.lastPlanner && typeof tail.lastPlanner.step_index === 'number' && this._lastTranscriptStep < 0) {
      this._lastTranscriptStep = tail.lastPlanner.step_index;
    }

    this._transcriptPollTimer = setInterval(() => {
      if (this.state !== 'working' && this.state !== 'waiting_approval') {
        clearInterval(this._transcriptPollTimer);
        this._transcriptPollTimer = null;
        return;
      }
      this._pollTranscriptTail();
    }, 380);
  }

  _readRecentTranscriptTail() {
    const empty = { lastPlanner: null, genericAfterPlanner: 0, runningAfterPlanner: false };
    if (!this.transcriptPath) return empty;
    let fd = null;
    try {
      if (!fs.existsSync(this.transcriptPath)) return empty;
      const st = fs.statSync(this.transcriptPath);
      if (!st.size) return empty;
      const readLen = Math.min(st.size, 65536);
      const buf = Buffer.alloc(readLen);
      fd = fs.openSync(this.transcriptPath, 'r');
      fs.readSync(fd, buf, 0, readLen, st.size - readLen);
      fs.closeSync(fd);
      fd = null;

      const lines = buf.toString('utf8').trim().split('\n');
      const parsed = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line.startsWith('{')) continue;
        try {
          parsed.push(JSON.parse(line));
        } catch {}
      }

      let plannerIdx = -1;
      for (let i = parsed.length - 1; i >= 0; i--) {
        if (parsed[i] && parsed[i].type === 'PLANNER_RESPONSE') {
          plannerIdx = i;
          break;
        }
      }
      if (plannerIdx === -1) return empty;

      let genericAfter = 0;
      let runningAfter = false;
      for (let i = plannerIdx + 1; i < parsed.length; i++) {
        if (parsed[i] && parsed[i].type === 'GENERIC') {
          genericAfter++;
          if (parsed[i].status === 'RUNNING') runningAfter = true;
        }
      }
      return {
        lastPlanner: parsed[plannerIdx],
        genericAfterPlanner: genericAfter,
        runningAfterPlanner: runningAfter
      };
    } catch {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {}
      }
      return empty;
    }
  }

  _pollTranscriptTail() {
    const { lastPlanner, genericAfterPlanner, runningAfterPlanner } = this._readRecentTranscriptTail();
    if (!lastPlanner) return;

    const calls = Array.isArray(lastPlanner.tool_calls) ? lastPlanner.tool_calls : [];
    if (calls.length === 0) return;

    // All tool calls in this planner step have emitted their GENERIC records (or one is actively RUNNING in background)
    if (genericAfterPlanner >= calls.length || runningAfterPlanner) {
      this._pendingStepSeenAt = 0;
      if (this.state === 'waiting_approval') {
        this._setState('working', runningAfterPlanner ? 'RUN CMD' : 'WORKING', '');
      }
      if (typeof lastPlanner.step_index === 'number') {
        this._lastTranscriptStep = lastPlanner.step_index;
      }
      return;
    }

    // Look at the next uncompleted tool call (at index `genericAfterPlanner`)
    const pendingCall = calls[genericAfterPlanner] || calls[calls.length - 1];
    if (!pendingCall) return;

    const tName = String(pendingCall.name || '').toLowerCase();
    const tArgs = pendingCall.args || {};

    for (const tc of calls) {
      const n = String((tc && tc.name) || '').toLowerCase();
      if (n === 'write_file' || n === 'edit_file') {
        const metaRaw = typeof (tc.args && tc.args.ArtifactMetadata) === 'string'
          ? tc.args.ArtifactMetadata
          : JSON.stringify((tc.args && tc.args.ArtifactMetadata) || '');
        if (metaRaw.includes('"RequestFeedback":true') || metaRaw.includes('"RequestFeedback": true')) {
          this.lastPlanRequestedFeedback = true;
        }
      }
    }

    if (typeof lastPlanner.step_index === 'number' && lastPlanner.step_index !== this._lastTranscriptStep) {
      this._lastTranscriptStep = lastPlanner.step_index;
      this._pendingStepSeenAt = Date.now();
      this._pendingBaselineTasks = tName === 'run_command' ? listTaskLogFiles(this.artifactDir) : null;

      if (tName === 'ask_question') {
        this._setState('waiting_approval', 'QUESTION!', 'INPUT?');
        return;
      }

      const activity = TOOL_ACTIVITY_MAP[tName] || 'WORKING';
      if (this.state === 'working') {
        this._setState('working', activity, '');
      }
    } else if (this._pendingStepSeenAt === 0) {
      this._pendingStepSeenAt = Date.now();
      this._pendingBaselineTasks = tName === 'run_command' ? listTaskLogFiles(this.artifactDir) : null;
    }

    if (tName === 'ask_question') {
      if (this.state !== 'waiting_approval') {
        this._setState('waiting_approval', 'QUESTION!', 'INPUT?');
      }
      return;
    }

    const gatable = tName === 'run_command' || tName === 'write_file' || tName === 'edit_file' || tName === 'read_file';
    if (gatable && this._pendingStepSeenAt > 0) {
      if (tName === 'run_command' && this._pendingBaselineTasks !== null) {
        const nowTasks = listTaskLogFiles(this.artifactDir);
        if (nowTasks && nowTasks.size > this._pendingBaselineTasks.size) {
          this._pendingStepSeenAt = 0;
          if (this.state === 'waiting_approval') {
            this._setState('working', 'RUN CMD', '');
          }
          return;
        }
      }

      if (Date.now() - this._pendingStepSeenAt >= this.approvalDetectMs) {
        const badge = tName === 'run_command' ? 'CMD?' : 'FILE?';
        if (this.state !== 'waiting_approval') {
          this._setState('waiting_approval', 'APPROVAL!', badge);
        }
      }
    }
  }

  _armApprovalDetector(toolName, args, artifactDir) {
    const isCommand = toolName === 'run_command';
    const isFileOp =
      toolName === 'write_file' ||
      toolName === 'edit_file' ||
      toolName === 'read_file' ||
      toolName === 'delete_file';

    if (!isCommand && !isFileOp) return;

    const baselineTasks = isCommand ? listTaskLogFiles(artifactDir) : null;
    const delayMs = isCommand && args.BypassSandbox ? Math.min(600, this.approvalDetectMs) : this.approvalDetectMs;
    const watchedToolId = this.pendingToolId;

    this._approvalTimer = setTimeout(() => {
      this._approvalTimer = null;
      if (this.pendingToolId !== watchedToolId) return;

      if (isCommand && baselineTasks !== null) {
        const currentTasks = listTaskLogFiles(artifactDir);
        if (currentTasks && currentTasks.size > baselineTasks.size) {
          // A new `task-*.log` appeared -> command was already allowed and is actively executing!
          return;
        }
      }

      const kindBadge = isCommand ? 'CMD?' : 'FILE?';
      this._setState('waiting_approval', 'APPROVAL!', kindBadge);

      // Keep watching `.system_generated/tasks/` in case user clicks "Allow" on screen with the mouse
      if (isCommand && baselineTasks !== null) {
        this._taskPollTimer = setInterval(() => {
          if (this.pendingToolId !== watchedToolId || this.state !== 'waiting_approval') {
            clearInterval(this._taskPollTimer);
            this._taskPollTimer = null;
            return;
          }
          const nowTasks = listTaskLogFiles(artifactDir);
          if (nowTasks && nowTasks.size > baselineTasks.size) {
            clearInterval(this._taskPollTimer);
            this._taskPollTimer = null;
            this._setState('working', 'RUN CMD', '');
          }
        }, 400);
      }
    }, delayMs);
  }

  _handleSimulation(simType) {
    this._clearTimers();
    if (simType === 'working') {
      this.startedAt = Date.now() - 84000; // Preview `01:24` immediately!
      this._setState('working', 'RUN CMD', '');
    } else if (simType === 'waiting_approval') {
      if (!this.startedAt) this.startedAt = Date.now() - 42000;
      this._setState('waiting_approval', 'APPROVAL!', 'CMD?');
    } else if (simType === 'done') {
      if (!this.startedAt) this.startedAt = Date.now() - 84000;
      this._finishTurn('done', 'DONE!');
    } else {
      this.startedAt = 0;
      this.lastDurationMs = 0;
      this._setState('idle', 'READY', '');
    }
  }

  _handleHttp(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && req.url === '/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          ...this.getSnapshot(),
          registeredKeys: this.getRegisteredKeysFn ? this.getRegisteredKeysFn() : undefined,
          recentEvents: this.recentEvents
        })
      );
      return;
    }

    if (req.method === 'POST' && req.url === '/agy-hook') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        if (body.length < 262144) body += chunk;
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          this.processHookEvent(parsed);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: err.message }));
        }
      });
      return;
    }

    res.writeHead(404);
    res.end();
  }
}

module.exports = {
  DEFAULT_BRIDGE_PORT,
  formatElapsed,
  AntigravityHookBridge
};
