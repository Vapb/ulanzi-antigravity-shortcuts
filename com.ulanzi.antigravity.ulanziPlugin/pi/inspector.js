(function () {
  'use strict';

  const isMac = navigator.platform.toLowerCase().includes('mac');
  const acceptStepKey = isMac ? 'Opt+Enter' : 'Alt+Enter';
  const rejectStepKey = isMac ? 'Opt+Shift+Enter' : 'Alt+Shift+Enter';
  const submitPromptKey = isMac ? 'Cmd+Enter' : 'Ctrl+Enter';
  const pickerKey = isMac ? 'Cmd+K' : 'Ctrl+K';

  const LEGACY_V1_SHORTCUTS = {
    approve: ['Ctrl+Enter', 'Cmd+Enter'],
    reject: ['Esc'],
    terminal: ['Ctrl+`'],
    sidepanel: ['Ctrl+L', 'Cmd+L'],
    model: ['Palette:Model'],
    newchat: ['Ctrl+Shift+L', 'Cmd+Shift+L'],
    stop: ['Esc', 'Seq:Esc,80ms,Esc'],
    planfast: ['Shift+Tab'],
    status: ['Ctrl+L', 'Cmd+L']
  };

  const ACTION_META_BY_SHORT = {
    approve: {
      label: '✓ Approve Request (Aprovar Permissão)',
      cls: 'approve',
      defaultShortcut: acceptStepKey,
      presets: [
        { label: '⭐ ' + acceptStepKey + ' (Aceitar Permissão / Step)', value: acceptStepKey },
        { label: submitPromptKey + ' (Enviar Prompt Chat)', value: submitPromptKey },
        { label: pickerKey + ' (Quick Subagent OK)', value: pickerKey },
        { label: 'Shift+A (Approve All)', value: 'Shift+A' },
        { label: 'y (Prompt CLI)', value: 'y' }
      ]
    },
    reject: {
      label: '✕ Reject Request (Negar / Cancelar)',
      cls: 'reject',
      defaultShortcut: rejectStepKey,
      presets: [
        { label: '⭐ ' + rejectStepKey + ' (Rejeitar Step / Diff)', value: rejectStepKey },
        { label: 'Esc (Cancelar / Fechar)', value: 'Esc' },
        { label: 'n (Prompt CLI)', value: 'n' }
      ]
    },
    voice: {
      label: '🎙 Voice Dictation (Ditado / Voz)',
      cls: 'voice',
      defaultShortcut: isMac ? 'Cmd+M' : 'Ctrl+M',
      defaultVoiceMode: 'toggle',
      presets: isMac
        ? [
            { label: '⭐ Cmd+M (Antigravity 2.0)', value: 'Cmd+M', voiceMode: 'toggle' },
            { label: 'F5 (CLI Dictate)', value: 'F5', voiceMode: 'toggle' },
            { label: 'F6 (Gemini Live)', value: 'F6', voiceMode: 'toggle' },
            { label: 'Cmd+Alt+V (IDE Voice)', value: 'Cmd+Alt+V', voiceMode: 'toggle' }
          ]
        : [
            { label: '⭐ Ctrl+M (Antigravity 2.0)', value: 'Ctrl+M', voiceMode: 'toggle' },
            { label: 'Win+H (Ditado Windows)', value: 'Win+H', voiceMode: 'oneshot' },
            { label: 'F5 (CLI Dictate)', value: 'F5', voiceMode: 'toggle' },
            { label: 'F6 (Gemini Live)', value: 'F6', voiceMode: 'toggle' },
            { label: 'Ctrl+Alt+V (IDE Voice)', value: 'Ctrl+Alt+V', voiceMode: 'toggle' }
          ]
    },
    knob: {
      label: '🎛 Antigravity Smart Knob (Dial)',
      cls: 'knob',
      defaultShortcut: acceptStepKey,
      presets: []
    },
    terminal: {
      label: '>_ Toggle Terminal / Painel Inferior',
      cls: 'terminal',
      defaultShortcut: isMac ? 'Cmd+J' : 'Ctrl+J',
      presets: isMac
        ? [
            { label: '⭐ Cmd+J (Terminal App 2.0 & IDE)', value: 'Cmd+J' },
            { label: 'Ctrl+` (Terminal VS Code)', value: 'Ctrl+`' },
            { label: 'Cmd+Shift+C (Terminal Externo)', value: 'Cmd+Shift+C' }
          ]
        : [
            { label: '⭐ Ctrl+J (Terminal App 2.0 & IDE)', value: 'Ctrl+J' },
            { label: 'Ctrl+` (Terminal VS Code — ABNT2/US)', value: 'Ctrl+`' },
            { label: 'Ctrl+Shift+C (Terminal Externo)', value: 'Ctrl+Shift+C' }
          ]
    },
    sidepanel: {
      label: '◨ Toggle Sidebar (Painel Lateral)',
      cls: 'sidepanel',
      defaultShortcut: isMac ? 'Cmd+B' : 'Ctrl+B',
      presets: isMac
        ? [
            { label: '⭐ Cmd+B (Sidebar App 2.0 & IDE)', value: 'Cmd+B' },
            { label: 'Cmd+L (Focar Chat — IDE)', value: 'Cmd+L' },
            { label: 'Cmd+E (Editor ↔ Agent Manager)', value: 'Cmd+E' },
            { label: 'Cmd+Alt+B (Painel Auxiliar)', value: 'Cmd+Alt+B' }
          ]
        : [
            { label: '⭐ Ctrl+B (Sidebar App 2.0 & IDE)', value: 'Ctrl+B' },
            { label: 'Ctrl+L (Focar Chat — IDE)', value: 'Ctrl+L' },
            { label: 'Ctrl+E (Editor ↔ Agent Manager)', value: 'Ctrl+E' },
            { label: 'Ctrl+Alt+B (Painel Auxiliar)', value: 'Ctrl+Alt+B' }
          ]
    },
    model: {
      label: '✦ Model Selection (Trocar Modelo)',
      cls: 'model',
      defaultShortcut: isMac ? 'Cmd+/' : 'Ctrl+/',
      presets: [
        { label: '⭐ ' + (isMac ? 'Cmd+/' : 'Ctrl+/') + ' (Seletor Modelo App 2.0 — ABNT2/US)', value: isMac ? 'Cmd+/' : 'Ctrl+/' },
        { label: 'Palette:Model (Antigravity IDE)', value: 'Palette:Model' },
        { label: 'Slash /model (Chat / CLI)', value: 'Slash:/model' }
      ]
    },
    newchat: {
      label: '+ New Conversation (Novo Chat)',
      cls: 'newchat',
      defaultShortcut: isMac ? 'Cmd+N' : 'Ctrl+N',
      presets: isMac
        ? [
            { label: '⭐ Cmd+N (Novo Chat — Antigravity 2.0)', value: 'Cmd+N' },
            { label: 'Cmd+Shift+L (Novo Chat — IDE)', value: 'Cmd+Shift+L' },
            { label: 'Cmd+K (Buscar Conversas)', value: 'Cmd+K' }
          ]
        : [
            { label: '⭐ Ctrl+N (Novo Chat — Antigravity 2.0)', value: 'Ctrl+N' },
            { label: 'Ctrl+Shift+L (Novo Chat — IDE)', value: 'Ctrl+Shift+L' },
            { label: 'Ctrl+K (Buscar Conversas)', value: 'Ctrl+K' }
          ]
    },
    stop: {
      label: '■ Stop Generation (Parar Agente)',
      cls: 'stop',
      defaultShortcut: isMac ? 'Cmd+D' : 'Ctrl+D',
      presets: isMac
        ? [
            { label: '⭐ Cmd+D (Cancel — Antigravity 2.0)', value: 'Cmd+D' },
            { label: '2x Esc (Hard Stop)', value: 'Seq:Esc,80ms,Esc' },
            { label: 'Esc (1x Esc)', value: 'Esc' },
            { label: 'Ctrl+C (Parar CLI)', value: 'Ctrl+C' }
          ]
        : [
            { label: '⭐ Ctrl+D (Cancel — Antigravity 2.0)', value: 'Ctrl+D' },
            { label: '2x Esc (Hard Stop)', value: 'Seq:Esc,80ms,Esc' },
            { label: 'Esc (1x Esc)', value: 'Esc' },
            { label: 'Ctrl+Backspace (Cancel IDE)', value: 'Ctrl+Backspace' },
            { label: 'Ctrl+C (Parar CLI)', value: 'Ctrl+C' }
          ]
    },
    planfast: {
      label: '📋 / 🚀 Antigravity Workflow (/plan, /boost...)',
      cls: 'planfast',
      defaultShortcut: 'Type:/plan ',
      presets: [
        { label: '⭐ /plan (Planejar — App 2.0)', value: 'Type:/plan ', fastShortcut: '', behavior: 'cycle' },
        { label: '/boost (Deep Thinking)', value: 'Type:/boost ', fastShortcut: '', behavior: 'cycle' },
        { label: '/goal (Autônomo)', value: 'Type:/goal ', fastShortcut: '', behavior: 'cycle' },
        { label: '/grill-me (Entrevista)', value: 'Type:/grill-me ', fastShortcut: '', behavior: 'cycle' },
        { label: '/compact (Compactar Chat)', value: 'Slash:/compact', fastShortcut: '', behavior: 'cycle' },
        { label: 'Shift+Tab (Apenas CLI Terminal)', value: 'Shift+Tab', fastShortcut: '', behavior: 'toggle' }
      ]
    },
    acceptdiff: {
      label: '±✓ Accept Diff (Aceitar Alteração)',
      cls: 'acceptdiff',
      defaultShortcut: acceptStepKey,
      presets: [
        { label: '⭐ ' + acceptStepKey + ' (Aceitar Diff — Padrão)', value: acceptStepKey },
        { label: 'Aceitar + Próximo Diff', value: 'Seq:' + acceptStepKey + ',60ms,Alt+F5' },
        { label: rejectStepKey + ' (Rejeitar Diff)', value: rejectStepKey },
        { label: 'Shift+A (Approve All)', value: 'Shift+A' },
        { label: 'Tab (Aceitar Supercomplete)', value: 'Tab' }
      ]
    },
    status: {
      label: '📡 Live Agent Status (Monitor / Focar App)',
      cls: 'status',
      defaultShortcut: 'Focus',
      presets: isMac
        ? [
            { label: '⭐ Apenas Trazer Antigravity p/ Frente', value: 'Focus' },
            { label: 'Cmd+K (Buscar Conversas)', value: 'Cmd+K' },
            { label: 'Cmd+L (Focar Chat — IDE)', value: 'Cmd+L' },
            { label: 'Cmd+E (Agent Manager)', value: 'Cmd+E' }
          ]
        : [
            { label: '⭐ Apenas Trazer Antigravity p/ Frente', value: 'Focus' },
            { label: 'Ctrl+K (Buscar Conversas)', value: 'Ctrl+K' },
            { label: 'Ctrl+L (Focar Chat — IDE)', value: 'Ctrl+L' },
            { label: 'Ctrl+E (Agent Manager)', value: 'Ctrl+E' }
          ]
    }
  };

  const KNOB_CLICK_PRESETS = [
    { label: acceptStepKey + ' (Aceitar Step)', value: acceptStepKey },
    { label: submitPromptKey + ' (Enviar Chat)', value: submitPromptKey },
    { label: pickerKey + ' (Buscar Chats)', value: pickerKey },
    { label: 'Esc (Cancelar)', value: 'Esc' }
  ];

  const PROFILE_HINTS = {
    workflows: 'Gire o Dial para escolher o modo na tela (/plan, /boost, /goal, /grill-me, /compact...). Clique curto insere no chat; segurar clique insere + já liga o microfone!',
    tri: '3-em-1 no mesmo Dial! Segure o clique (>450ms) para alternar entre Rolar Chat ↔ Conversas ↔ Modos (/plan, /boost...).',
    dual: 'Gire para Rolar o Chat (ciano). Clique no Knob para mudar para Alternar Conversas (âmbar, Alt+↑/↓).',
    scroll: 'Gire o Knob para rolar o chat suavemente (WheelUp/WheelDown) e clique para confirmar.',
    chats: 'Gire o Knob para navegar entre conversas do Antigravity (Alt+Up / Alt+Down) e clique para confirmar.',
    custom: 'Configure livremente os atalhos de giro anti-horário (↺), horário (↻), clique curto e clique longo.'
  };

  function buildInspectorMarkup() {
    document.body.innerHTML = `
      <div id="actionBadge" class="header-badge">Antigravity Action</div>

      <div id="standardShortcutCard" class="card">
        <label class="field-label" for="shortcutInput">Atalho de Teclado</label>
        <div class="shortcut-row">
          <input id="shortcutInput" type="text" placeholder="Ex: Ctrl+Enter, Ctrl+M, Esc" />
          <button id="recordBtn" class="record-btn" type="button" title="Clique e pressione a combinação de teclas">Gravar</button>
        </div>
        <div id="presetsContainer" class="presets"></div>
      </div>

      <div id="voiceCard" class="card hidden">
        <label class="field-label" for="voiceModeSelect">Comportamento do Botão de Voz</label>
        <select id="voiceModeSelect">
          <option value="toggle">🔘 Clique Único — Toggle (1 clique grava / outro para)</option>
          <option value="ptt">🎙️ Push-to-Talk — Segurar para Falar (soltar para)</option>
          <option value="oneshot">⚡ Disparo Único — One-Shot (ideal p/ Win+H)</option>
        </select>
        <div id="voiceModeHint" class="hint" style="margin-top:6px;"></div>

        <label class="toggle-row" style="margin-top: 10px;">
          <input id="autoSubmitVoiceInput" type="checkbox" />
          <span class="toggle-text">
            Enviar prompt automaticamente ao parar (<code>+ Enter</code>)
            <span class="toggle-sub">Ao encerrar a fala (no 2º clique ou ao soltar no Push-to-Talk), já envia a mensagem.</span>
          </span>
        </label>

        <div style="margin-top: 10px;">
          <label class="field-label" for="stopShortcutInput">Atalho Customizado ao Parar (opcional)</label>
          <input id="stopShortcutInput" type="text" placeholder="Vazio = mesmo atalho (ex: Ctrl+M)" />
        </div>
        <div style="margin-top: 9px;">
          <button id="resetRecBtn" type="button" style="width: 100%; font-size: 11.5px;">Resetar Indicador "LISTENING"</button>
        </div>
      </div>

      <div id="planFastCard" class="card hidden">
        <label class="field-label" for="planFastBehaviorSelect">Comportamento do Botão</label>
        <select id="planFastBehaviorSelect">
          <option value="toggle">Alternar Estado (⚡ FAST MODE ↔ 📋 PLAN MODE)</option>
          <option value="cycle">Ciclar Livre (Flash Único — 3+ modos no CLI)</option>
        </select>
        <div style="margin-top: 10px;">
          <label class="field-label" for="fastShortcutInput">Atalho ao Voltar p/ FAST (opcional)</label>
          <input id="fastShortcutInput" type="text" placeholder="Vazio = mesmo atalho (ou Slash:/fast)" />
        </div>
        <div style="margin-top: 9px;">
          <button id="flipPlanFastBtn" type="button" style="width: 100%; font-size: 11.5px;">Sincronizar Ícone (FAST ↔ PLAN)</button>
        </div>
      </div>

      <div id="acceptDiffCard" class="card hidden">
        <label class="field-label" for="longPressShortcutInput">Segurar Botão >450ms (Opcional)</label>
        <input id="longPressShortcutInput" type="text" placeholder="Ex: Alt+Shift+Enter (Rejeitar Diff)" />
        <div id="diffLongPresets" class="presets"></div>
      </div>

      <div id="liveReactiveCard" class="card hidden">
        <label class="toggle-row" id="liveReactiveToggleRow">
          <input id="liveReactiveInput" type="checkbox" checked />
          <span class="toggle-text">
            Reagir em Tempo Real aos Hooks do Antigravity
            <span class="toggle-sub">Pisca APPROVE/REJECT ao pedir permissão e mostra cronômetro WORKING → DONE! no STOP.</span>
          </span>
        </label>
        <div style="margin-top: 8px;">
          <span class="field-label" style="font-size: 11.5px; margin-bottom: 5px;">Testar Feedback Ao Vivo no Deck:</span>
          <div class="presets" style="margin-top: 4px;">
            <button type="button" class="preset-chip" data-sim="working">▶ Working (01:24)</button>
            <button type="button" class="preset-chip" data-sim="waiting_approval">🚨 Alerta Permissão!</button>
            <button type="button" class="preset-chip" data-sim="done">✓ Done!</button>
            <button type="button" class="preset-chip" data-sim="idle">⏹ Idle</button>
          </div>
        </div>
      </div>

      <div id="knobCard" class="card hidden">
        <label class="field-label" for="knobProfileSelect">Perfil do Knob (Dial Giratório)</label>
        <select id="knobProfileSelect">
          <option value="workflows">🚀 Seletor de Modos (/plan, /boost, /goal, /compact...)</option>
          <option value="tri">🎛️ 3-em-1: Scroll ↔ Conversas ↔ Modos (Segure p/ trocar)</option>
          <option value="dual">🔄 Dual-Layer: Clique alterna Rolar Chat ↔ Conversas</option>
          <option value="scroll">📜 Rolar Chat (Giro) + Ação no Clique</option>
          <option value="chats">💬 Alternar Conversas (Giro) + Ação no Clique</option>
          <option value="custom">⚙️ Customizado (Definir Giro ↺ / ↻ + Clique)</option>
        </select>
        <div id="knobProfileHint" class="hint"></div>

        <div id="knobWorkflowFields" style="margin-top: 10px;">
          <label class="field-label" for="workflowListInput">Modos no Carrossel do Dial (separados por vírgula)</label>
          <input id="workflowListInput" type="text" value="/plan, /boost, /goal, /grill-me, /compact, /browser, /learn" />
          <div class="hint">
            Dica: comandos como <code>/plan</code> inserem o texto com espaço no final. Use <code>!</code> no fim (ex: <code>/compact!</code>) para já enviar <code>Enter</code>.
          </div>
          <label class="toggle-row" id="knobHoldMicRow" style="margin-top: 8px;">
            <input id="knobWorkflowHoldMicInput" type="checkbox" checked />
            <span class="toggle-text">
              Segurar Clique (>450ms) = Inserir Modo + Ligar Microfone (<code>Ctrl+M</code>)
              <span class="toggle-sub">Gire até /plan ou /boost, segure o dial e já saia falando a instrução!</span>
            </span>
          </label>
        </div>

        <div id="knobRotationFields" style="margin-top: 10px;" class="hidden">
          <div class="two-col">
            <div>
              <label class="field-label" for="ccwShortcutInput">Girar ↺ (Esquerda)</label>
              <input id="ccwShortcutInput" type="text" placeholder="WheelUp" />
            </div>
            <div>
              <label class="field-label" for="cwShortcutInput">Girar ↻ (Direita)</label>
              <input id="cwShortcutInput" type="text" placeholder="WheelDown" />
            </div>
          </div>
          <div class="presets">
            <button type="button" class="preset-chip" data-rot="WheelUp|WheelDown">Scroll Mouse (Wheel)</button>
            <button type="button" class="preset-chip" data-rot="PageUp|PageDown">PageUp / PageDown</button>
            <button type="button" class="preset-chip" data-rot="Alt+Up|Alt+Down">Conversas (Alt+↑/↓)</button>
          </div>
        </div>
        <div id="knobClickField" style="margin-top: 10px;" class="hidden">
          <label class="field-label" for="knobClickInput">Clique Curto do Knob (⏺)</label>
          <input id="knobClickInput" type="text" placeholder="Ctrl+Enter ou Shift+Tab" />
          <div id="knobClickPresets" class="presets"></div>
        </div>
        <div id="knobLongPressField" style="margin-top: 10px;">
          <label class="field-label" for="knobLongPressInput">Segurar Clique >450ms (Opcional)</label>
          <input id="knobLongPressInput" type="text" placeholder="Ex: Ctrl+Enter" />
          <div id="knobLongPresets" class="presets"></div>
        </div>
        <div class="actions" style="margin-top: 10px;">
          <button id="testCcwBtn" type="button" style="flex:1;">Testar ↺</button>
          <button id="testKnobClickBtn" type="button" style="flex:1;">Clique ⏺</button>
          <button id="testCwBtn" type="button" style="flex:1;">Testar ↻</button>
        </div>
      </div>

      <div class="card">
        <label class="toggle-row">
          <input id="autoFocusInput" type="checkbox" checked />
          <span class="toggle-text">
            Focar janela do Antigravity antes de enviar
            <span class="toggle-sub">Permite usar o Deck mesmo com navegador ou outro app em foco.</span>
          </span>
        </label>
        <label class="toggle-row">
          <input id="returnFocusInput" type="checkbox" />
          <span class="toggle-text">
            Voltar foco para a janela anterior
            <span class="toggle-sub">Retorna para a janela anterior após disparar o comando.</span>
          </span>
        </label>
        <label class="toggle-row">
          <input id="showBadgeInput" type="checkbox" checked />
          <span class="toggle-text">
            Exibir badge de status/atalho no ícone
            <span class="toggle-sub">Mostra o modo ou atalho ativo na tela do Ulanzi Deck.</span>
          </span>
        </label>
        <div style="margin-top: 10px;">
          <label class="field-label" for="windowTargetInput">Janela / Processo Alvo</label>
          <input id="windowTargetInput" type="text" value="Antigravity" placeholder="Antigravity" />
        </div>
      </div>

      <div class="actions">
        <button id="saveBtn" class="primary" type="button">Salvar</button>
        <button id="testBtn" type="button" title="Dispara a ação principal agora">Testar</button>
        <button id="resetBtn" type="button">Padrão</button>
      </div>
      <div id="statusMsg" class="status-msg"></div>
    `;
  }

  buildInspectorMarkup();

  let actionUuid = window.AGY_ACTION_UUID || 'com.ulanzi.ulanzideck.antigravity.approve';
  let keyIndex = 0;
  let actionId = '';
  let ws = null;
  let recording = false;

  function shortAction() {
    const segs = String(actionUuid).split('.');
    return segs[segs.length - 1] || 'approve';
  }

  function getMeta() {
    return ACTION_META_BY_SHORT[shortAction()] || ACTION_META_BY_SHORT.approve;
  }

  const badgeEl = document.getElementById('actionBadge');
  const standardShortcutCard = document.getElementById('standardShortcutCard');
  const shortcutInput = document.getElementById('shortcutInput');
  const recordBtn = document.getElementById('recordBtn');
  const presetsContainer = document.getElementById('presetsContainer');
  const voiceCard = document.getElementById('voiceCard');
  const voiceModeSelect = document.getElementById('voiceModeSelect');
  const voiceModeHint = document.getElementById('voiceModeHint');
  const autoSubmitVoiceInput = document.getElementById('autoSubmitVoiceInput');
  const stopShortcutInput = document.getElementById('stopShortcutInput');
  const resetRecBtn = document.getElementById('resetRecBtn');
  const planFastCard = document.getElementById('planFastCard');
  const planFastBehaviorSelect = document.getElementById('planFastBehaviorSelect');
  const fastShortcutInput = document.getElementById('fastShortcutInput');
  const flipPlanFastBtn = document.getElementById('flipPlanFastBtn');
  const acceptDiffCard = document.getElementById('acceptDiffCard');
  const longPressShortcutInput = document.getElementById('longPressShortcutInput');
  const diffLongPresets = document.getElementById('diffLongPresets');
  const liveReactiveCard = document.getElementById('liveReactiveCard');
  const liveReactiveInput = document.getElementById('liveReactiveInput');
  const liveReactiveToggleRow = document.getElementById('liveReactiveToggleRow');
  const knobCard = document.getElementById('knobCard');
  const knobProfileSelect = document.getElementById('knobProfileSelect');
  const knobProfileHint = document.getElementById('knobProfileHint');
  const knobWorkflowFields = document.getElementById('knobWorkflowFields');
  const workflowListInput = document.getElementById('workflowListInput');
  const knobHoldMicRow = document.getElementById('knobHoldMicRow');
  const knobWorkflowHoldMicInput = document.getElementById('knobWorkflowHoldMicInput');
  const knobRotationFields = document.getElementById('knobRotationFields');
  const knobClickField = document.getElementById('knobClickField');
  const knobLongPressField = document.getElementById('knobLongPressField');
  const ccwShortcutInput = document.getElementById('ccwShortcutInput');
  const cwShortcutInput = document.getElementById('cwShortcutInput');
  const knobClickInput = document.getElementById('knobClickInput');
  const knobLongPressInput = document.getElementById('knobLongPressInput');
  const knobClickPresets = document.getElementById('knobClickPresets');
  const knobLongPresets = document.getElementById('knobLongPresets');
  const autoFocusInput = document.getElementById('autoFocusInput');
  const returnFocusInput = document.getElementById('returnFocusInput');
  const showBadgeInput = document.getElementById('showBadgeInput');
  const windowTargetInput = document.getElementById('windowTargetInput');
  const statusMsg = document.getElementById('statusMsg');

  const VOICE_HINTS = {
    toggle: 'Clique 1x para iniciar a gravação (fica aceso em LISTENING). Clique novamente quando terminar de falar.',
    ptt: 'Mantenha o botão físico pressionado enquanto fala; ao soltar o dedo, o microfone é desligado automaticamente.',
    oneshot: 'Envia o atalho apenas uma vez por clique sem travar estado (recomendado para Win+H do Windows).'
  };

  function updateVoiceHint() {
    if (voiceModeHint) {
      voiceModeHint.textContent = VOICE_HINTS[voiceModeSelect.value] || VOICE_HINTS.toggle;
    }
  }

  function updateKnobSubfields() {
    const profile = knobProfileSelect.value || 'workflows';
    knobProfileHint.textContent = PROFILE_HINTS[profile] || '';
    const showWf = profile === 'workflows' || profile === 'tri';
    knobWorkflowFields.classList.toggle('hidden', !showWf);
    knobHoldMicRow.classList.toggle('hidden', profile !== 'workflows');
    knobRotationFields.classList.toggle('hidden', profile !== 'custom' && profile !== 'scroll');
    knobClickField.classList.toggle('hidden', profile === 'dual' || profile === 'workflows');
    knobLongPressField.classList.toggle('hidden', profile === 'workflows' || profile === 'tri');
  }

  function populateChipRow(container, items, targetInput) {
    container.innerHTML = '';
    items.forEach((item) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'preset-chip';
      chip.textContent = item.label;
      chip.addEventListener('click', () => {
        targetInput.value = item.value;
        pushSettings({});
      });
      container.appendChild(chip);
    });
  }

  function renderHeaderAndPresets() {
    const meta = getMeta();
    const s = shortAction();
    badgeEl.textContent = meta.label;
    badgeEl.className = 'header-badge ' + meta.cls;

    standardShortcutCard.classList.toggle('hidden', s === 'knob');
    voiceCard.classList.toggle('hidden', s !== 'voice');
    planFastCard.classList.toggle('hidden', s !== 'planfast');
    acceptDiffCard.classList.toggle('hidden', s !== 'acceptdiff');
    liveReactiveCard.classList.toggle('hidden', !['approve', 'reject', 'stop', 'status'].includes(s));
    liveReactiveToggleRow.classList.toggle('hidden', s === 'status');
    knobCard.classList.toggle('hidden', s !== 'knob');

    presetsContainer.innerHTML = '';
    meta.presets.forEach((p) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'preset-chip';
      chip.textContent = p.label;
      chip.addEventListener('click', () => {
        shortcutInput.value = p.value;
        if (p.voiceMode && s === 'voice') voiceModeSelect.value = p.voiceMode;
        if (s === 'planfast') {
          if (p.behavior) planFastBehaviorSelect.value = p.behavior;
          if (p.fastShortcut !== undefined) fastShortcutInput.value = p.fastShortcut;
        }
        pushSettings({});
      });
      presetsContainer.appendChild(chip);
    });

    populateChipRow(knobClickPresets, KNOB_CLICK_PRESETS, knobClickInput);
    populateChipRow(
      knobLongPresets,
      [
        { label: acceptStepKey + ' (Aceitar Step)', value: acceptStepKey },
        { label: submitPromptKey + ' (Enviar Chat)', value: submitPromptKey },
        { label: 'Desativar', value: '' }
      ],
      knobLongPressInput
    );
    populateChipRow(
      diffLongPresets,
      [
        { label: rejectStepKey + ' (Rejeitar Diff — Padrão)', value: rejectStepKey },
        { label: 'Shift+A (Approve All)', value: 'Shift+A' },
        { label: 'Palette: Accept All', value: 'PaletteEnter:Accept All' },
        { label: 'Desativar', value: '' }
      ],
      longPressShortcutInput
    );
    updateKnobSubfields();
  }

  function applySettingsToForm(settings) {
    const meta = getMeta();
    const sName = shortAction();
    const s = Object.assign({}, settings || {});

    if (!(Number(s.schemaVersion) >= 2)) {
      const legacy = LEGACY_V1_SHORTCUTS[sName];
      if (legacy && s.shortcut && legacy.indexOf(s.shortcut) !== -1) {
        s.shortcut = meta.defaultShortcut;
        if (sName === 'planfast') s.planFastBehavior = 'cycle';
      }
      if (sName === 'knob' && s.knobProfile === 'dual') {
        s.knobProfile = 'workflows';
      }
    }

    shortcutInput.value = s.shortcut || meta.defaultShortcut;
    voiceModeSelect.value = s.voiceMode || meta.defaultVoiceMode || 'toggle';
    autoSubmitVoiceInput.checked = Boolean(s.autoSubmitOnStop);
    stopShortcutInput.value = s.stopShortcut || '';
    updateVoiceHint();
    planFastBehaviorSelect.value = s.planFastBehavior || 'cycle';
    fastShortcutInput.value = s.fastShortcut || '';
    longPressShortcutInput.value = s.longPressShortcut !== undefined ? s.longPressShortcut : (sName === 'acceptdiff' ? rejectStepKey : '');
    liveReactiveInput.checked = s.liveReactive !== false;
    knobProfileSelect.value = s.knobProfile || 'workflows';
    workflowListInput.value = s.workflowList || '/plan, /boost, /goal, /grill-me, /compact, /browser, /learn';
    knobWorkflowHoldMicInput.checked = s.knobWorkflowHoldMic !== false;
    ccwShortcutInput.value = s.ccwShortcut || 'WheelUp';
    cwShortcutInput.value = s.cwShortcut || 'WheelDown';
    knobClickInput.value = s.knobClickShortcut || acceptStepKey;
    knobLongPressInput.value = s.knobLongPressShortcut !== undefined ? s.knobLongPressShortcut : '';
    autoFocusInput.checked = s.autoFocus !== false;
    returnFocusInput.checked = Boolean(s.returnFocus);
    showBadgeInput.checked = s.showBadge !== false;
    windowTargetInput.value = s.windowTarget || 'Antigravity';
    updateKnobSubfields();
  }

  function collectFormSettings(extra) {
    const meta = getMeta();
    const s = shortAction();
    const rawSc = shortcutInput.value;
    const cleanSc = /^type:/i.test(rawSc.trimStart()) ? rawSc.trimStart() : rawSc.trim();
    const base = {
      schemaVersion: 2,
      shortcut: cleanSc || meta.defaultShortcut,
      autoFocus: autoFocusInput.checked,
      returnFocus: returnFocusInput.checked,
      showBadge: showBadgeInput.checked,
      liveReactive: liveReactiveInput.checked,
      windowTarget: windowTargetInput.value.trim() || 'Antigravity'
    };
    if (s === 'voice') {
      base.voiceMode = voiceModeSelect.value;
      base.autoSubmitOnStop = autoSubmitVoiceInput.checked;
      base.stopShortcut = stopShortcutInput.value.trim();
    }
    if (s === 'planfast') {
      base.planFastBehavior = planFastBehaviorSelect.value;
      base.fastShortcut = fastShortcutInput.value.trim();
    }
    if (s === 'acceptdiff') {
      base.longPressShortcut = longPressShortcutInput.value.trim();
    }
    if (s === 'knob') {
      base.knobProfile = knobProfileSelect.value;
      base.workflowList = workflowListInput.value.trim() || '/plan, /boost, /goal, /grill-me, /compact, /browser, /learn';
      base.knobWorkflowHoldMic = knobWorkflowHoldMicInput.checked;
      base.ccwShortcut = ccwShortcutInput.value.trim() || 'WheelUp';
      base.cwShortcut = cwShortcutInput.value.trim() || 'WheelDown';
      base.knobClickShortcut = knobClickInput.value.trim() || acceptStepKey;
      base.knobLongPressShortcut = knobLongPressInput.value.trim();
    }
    return Object.assign(base, extra || {});
  }

  function showStatus(text) {
    statusMsg.textContent = text;
    setTimeout(() => {
      if (statusMsg.textContent === text) statusMsg.textContent = '';
    }, 1800);
  }

  function pushSettings(extraFlags) {
    const flags = extraFlags || {};
    const param = collectFormSettings(flags);
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      showStatus('Salvo localmente (aguardando conexão)');
      return;
    }

    ws.send(JSON.stringify({
      uuid: actionUuid,
      cmd: 'paramfromplugin',
      actionid: actionId,
      key: keyIndex,
      param
    }));

    if (flags.__testRotate) showStatus('Giro de teste enviado!');
    else if (flags.__testTrigger) showStatus('Disparo de teste enviado!');
    else if (flags.__resetListening) showStatus('Indicador LISTENING resetado!');
    else if (flags.__flipPlanFast) showStatus('Estado visual FAST ↔ PLAN invertido!');
    else if (flags.__simulateState) showStatus('Simulação "' + flags.__simulateState + '" enviada ao Deck!');
    else showStatus('Configurações salvas!');
  }

  document.querySelectorAll('[data-rot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [ccw, cw] = btn.getAttribute('data-rot').split('|');
      ccwShortcutInput.value = ccw;
      cwShortcutInput.value = cw;
      pushSettings({});
    });
  });

  document.querySelectorAll('[data-sim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pushSettings({ __simulateState: btn.getAttribute('data-sim') });
    });
  });

  function setRecording(active) {
    recording = active;
    recordBtn.classList.toggle('active', active);
    shortcutInput.classList.toggle('recording', active);
    recordBtn.textContent = active ? 'Pressione...' : 'Gravar';
  }

  recordBtn.addEventListener('click', () => {
    setRecording(!recording);
    if (recording) shortcutInput.focus();
  });

  window.addEventListener('keydown', (e) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();

    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;

    const parts = [];
    if (e.metaKey) parts.push(isMac ? 'Cmd' : 'Win');
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');

    const keyMap = {
      Escape: 'Esc',
      Enter: 'Enter',
      ' ': 'Space',
      ArrowUp: 'Up',
      ArrowDown: 'Down',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      Backspace: 'Backspace',
      Delete: 'Delete',
      Tab: 'Tab'
    };

    const mainKey =
      e.code === 'Backquote' && (e.key === 'Dead' || e.key === '`')
        ? '`'
        : (keyMap[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key));
    parts.push(mainKey);

    shortcutInput.value = parts.join('+');
    setRecording(false);
    pushSettings({});
  }, true);

  document.getElementById('saveBtn').addEventListener('click', () => pushSettings({}));
  document.getElementById('testBtn').addEventListener('click', () => pushSettings({ __testTrigger: true }));
  document.getElementById('resetBtn').addEventListener('click', () => {
    applySettingsToForm({});
    pushSettings({ __resetListening: true });
  });
  resetRecBtn.addEventListener('click', () => pushSettings({ __resetListening: true }));
  flipPlanFastBtn.addEventListener('click', () => pushSettings({ __flipPlanFast: true }));
  document.getElementById('testCcwBtn').addEventListener('click', () => pushSettings({ __testRotate: -1 }));
  document.getElementById('testKnobClickBtn').addEventListener('click', () => pushSettings({ __testTrigger: true }));
  document.getElementById('testCwBtn').addEventListener('click', () => pushSettings({ __testRotate: 1 }));

  knobProfileSelect.addEventListener('change', () => {
    updateKnobSubfields();
    pushSettings({});
  });

  voiceModeSelect.addEventListener('change', () => {
    updateVoiceHint();
    pushSettings({});
  });

  [
    autoFocusInput,
    returnFocusInput,
    showBadgeInput,
    liveReactiveInput,
    autoSubmitVoiceInput,
    knobWorkflowHoldMicInput,
    planFastBehaviorSelect
  ].forEach((el) => {
    el.addEventListener('change', () => pushSettings({}));
  });

  workflowListInput.addEventListener('change', () => pushSettings({}));

  // Connect using Ulanzi Studio's native Property Inspector protocol (`?address=127.0.0.1&port=3906`)
  const params = new URLSearchParams(window.location.search);
  if (params.get('uuid')) actionUuid = params.get('uuid');
  if (params.get('key') !== null) keyIndex = Number(params.get('key')) || params.get('key');
  if (params.get('actionid') !== null) actionId = params.get('actionid');

  renderHeaderAndPresets();
  applySettingsToForm({});

  const host = params.get('address') || params.get('host') || '127.0.0.1';
  const port = params.get('port') || '3906';

  try {
    ws = new WebSocket('ws://' + host + ':' + port);
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        uuid: actionUuid,
        cmd: 'connected',
        code: 0
      }));
    });
    ws.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (!msg) return;
        if (msg.cmd === 'paramfromapp' || msg.cmd === 'add') {
          if (msg.actionid !== undefined) actionId = msg.actionid;
          if (msg.key !== undefined) keyIndex = msg.key;
          if (msg.uuid) actionUuid = msg.uuid;
          applySettingsToForm(msg.param || {});
        }
      } catch {}
    });
  } catch {}
})();
