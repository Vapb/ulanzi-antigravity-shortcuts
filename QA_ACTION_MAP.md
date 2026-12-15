# 🧪 Mapa de Comportamento & Documento de QA — `ulanzi-antigravity-shortcuts`

Guia de validação funcional (QA) de todas as **12 ações** do plugin no **Ulanzi Deck (D200 / D200H / D200X)** com o **Google Antigravity 2.0** no Windows (teclado ABNT2 e US) e macOS.

## Pré-requisitos antes de iniciar a bateria de QA
1. O **Antigravity** deve estar aberto (pode estar em segundo plano ou minimizado se `Focar janela do Antigravity` estiver marcado).
2. O **Ulanzi Studio** deve ter sido reiniciado pela bandeja do Windows (*Quit / Exit*) após a última instalação para carregar o worker `lib/win-keystroke-worker.ps1`.

---

## Mapa das 12 Ações (Tela em Repouso → Clique → Efeito Esperado)

### 1. Approve Request (`com.ulanzi.ulanzideck.antigravity.approve`)
- **Ícone em Repouso (Idle):** Card verde escuro (`✓`), título **`APPROVE`**, badge **`ALT+ENT`**.
- **Ícone ao Clicar:** Acende verde vivo por **380ms** com **`APPROVED!`** e retorna a `APPROVE`.
- **Atalho Enviado:** `Alt+Enter` (`Opt+Enter` no macOS) via Win32 `SendInput`.
- **Comportamento Esperado no Antigravity:** Foca o Antigravity (sem ativar menu `Alt`) e **aceita/executa** o comando ou step pendente do agente. *(Preset `Ctrl+Enter` disponível no Property Inspector caso queira usar para enviar prompt no chat).*

### 2. Reject Request (`com.ulanzi.ulanzideck.antigravity.reject`)
- **Ícone em Repouso (Idle):** Card vermelho escuro (`✕`), título **`REJECT`**, badge **`ALT+SH+ENT`**.
- **Ícone ao Clicar:** Acende vermelho vivo por **380ms** com **`REJECTED!`** e retorna a `REJECT`.
- **Atalho Enviado:** `Alt+Shift+Enter` (`Opt+Shift+Enter` no macOS).
- **Comportamento Esperado no Antigravity:** Foca o Antigravity e **rejeita/cancela** o step ou alteração proposta. *(Preset `Esc` disponível).*

### 3. Stop Generation (`com.ulanzi.ulanzideck.antigravity.stop`)
- **Ícone em Repouso (Idle):** Card laranja escuro (`■`), título **`STOP`**, badge **`CTRL+D`**.
- **Clique Curto:** Acende laranja forte por **380ms** com **`STOPPED!`** → envia `Ctrl+D` (`Cmd+D` no Mac) → **interrompe o turno atual** do agente (`Cancel (Ctrl+D)`).
- **Segurar (`>450ms`):** Acende laranja por **480ms** com **`LONG PRESS!`** → envia `Seq:Esc,80ms,Esc` (`2× Esc`) → *Hard Stop* / limpa prompt.

### 4. Voice Dictation (`com.ulanzi.ulanzideck.antigravity.voice`)
- **Modo Padrão — `Toggle (Clique Único)`:**
  - **Idle:** Roxo escuro, microfone, **`VOICE`**, badge **`CTRL+M`**.
  - **1º Clique:** Envia `Ctrl+M` **1 única vez** (não dispara ao soltar o botão). Ícone **permanece aceso** em vermelho/rosa **`LISTENING`** com ondas sonoras enquanto você fala.
  - **2º Clique:** Envia `Ctrl+M` *(+ `Enter` após 200ms se auto-submit estiver marcado)*, encerra a gravação no Antigravity e volta o ícone para **`VOICE`**.
- **Modo `Push-to-Talk (Segurar)`:** Apertar o dedo envia `Ctrl+M` e acende `LISTENING`; soltar o dedo envia `Ctrl+M` e volta para `VOICE`.
- **Modo `One-Shot`:** Pisca `LISTENING` por **550ms** e envia o atalho 1x sem travar estado (ideal p/ `Win+H`).

### 5. Antigravity Smart Knob — Dial (`com.ulanzi.ulanzideck.antigravity.knob`)
- **Perfil Padrão — `Seletor de Modos (/plan, /boost, /goal, /compact...)`:**
  - **Idle:** Mostrador azul **`MODE: /PLAN`** (`CLICK:PLAN`).
  - **Girar (`↺` / `↻`):** Apenas navega visualmente na tela do Deck (`MODE: /PLAN` azul ↔ `MODE:/BOOST` roxo ↔ `MODE: /GOAL` verde ↔ `GRILL-ME` âmbar ↔ `/COMPACT` ciano ↔ `/BROWSER` ↔ `MODE:/LEARN`), **sem enviar teclas enquanto você escolhe**.
  - **Clique Curto (`⏺`):** Pisca **`APPLIED!`** (480ms), foca o Antigravity e digita `/plan ` (ou modo selecionado, já com espaço final) via Unicode `SendInput` (100% compatível com ABNT2). No `/compact`, já executa com `Enter`.
  - **Segurar Clique (`>450ms`):** Pisca **`MODE + MIC!`** (480ms), insere `/<modo> ` e **150ms depois liga o microfone (`Ctrl+M`)** automaticamente.
- **Perfil `3-em-1 (Scroll ↔ Conversas ↔ Modos)`:** Segurar clique (`>450ms`) ou Pressionar + Girar (`hold-right` / `hold-left` no D200X) alterna o Dial entre **Rolar Chat (`WheelUp/Down`)**, **Trocar Conversas (`Alt+Up/Down`)** e **Seletor de Modos**.

### 6. New Conversation (`com.ulanzi.ulanzideck.antigravity.newchat`)
- **Idle:** Azul celeste escuro (`+`), **`NEW CHAT`**, badge **`CTRL+N`**.
- **Clique Curto:** Pisca **`NEW CHAT!`** (380ms) → envia `Ctrl+N` (`Cmd+N` no Mac) → abre uma **nova conversa** no Antigravity 2.0.

### 7. Toggle Terminal (`com.ulanzi.ulanzideck.antigravity.terminal`)
- **Idle:** Esmeralda escuro (`>_`), **`TERMINAL`**, badge **`CTRL+J`**.
- **Clique Curto:** Pisca **`TERMINAL!`** (380ms) → envia `Ctrl+J` (`Cmd+J` no Mac) → abre/fecha o painel de **Terminal / Painel Inferior**.

### 8. Toggle Side Panel (`com.ulanzi.ulanzideck.antigravity.sidepanel`)
- **Idle:** Índigo escuro, **`SIDE PANEL`**, badge **`CTRL+B`**.
- **Clique Curto:** Pisca **`PANEL!`** (380ms) → envia `Ctrl+B` (`Cmd+B` no Mac) → mostra/oculta a **Sidebar esquerda** do Antigravity.

### 9. Model Selection (`com.ulanzi.ulanzideck.antigravity.model`)
- **Idle:** Magenta escuro (`✦`), **`AI MODEL`**, badge **`CTRL+/`**.
- **Clique Curto:** Pisca **`MODEL!`** (380ms) → envia `Ctrl+/` (auto-mapeado para `0xC1` `VK_ABNT_C1` em teclados PT-BR ABNT2 e `0xBF` em US) → abre o **Seletor de Modelo** do Antigravity 2.0.

### 10. Plan / Workflow Mode (`com.ulanzi.ulanzideck.antigravity.planfast`)
- **Idle:** Card **`FAST MODE`**, badge **`/PLAN`**.
- **Clique Curto:** Pisca **`MODE CYCLE`** (360ms) → digita `Type:/plan ` via Unicode `SendInput` direto na caixa de chat do Antigravity 2.0.

### 11. Accept Diff (`com.ulanzi.ulanzideck.antigravity.acceptdiff`)
- **Idle:** Verde-lima escuro (`±✓`), **`ACCEPT DIFF`**, badge **`ALT+ENT`**.
- **Clique Curto:** Pisca **`DIFF OK!`** (380ms) → envia `Alt+Enter` → **aceita** o Diff focado.
- **Segurar (`>450ms`):** Pisca **`LONG PRESS!`** (480ms) → envia `Alt+Shift+Enter` → **rejeita** o Diff focado.

### 12. Live Agent Status (`com.ulanzi.ulanzideck.antigravity.status`)
- **Idle:** Cinza-ardósia (`A`), **`AGY IDLE`**, badge **`READY`**.
- **Clique Curto:** Pisca por **380ms** → executa `Focus` → **apenas traz a janela do Antigravity para frente** (restaurando se minimizada) sem enviar nenhuma tecla.

---

## Diagnóstico de Alertas Visuais no Botão
- **`NO WIN` (650ms):** A janela do Antigravity não foi encontrada aberta.
- **`ERR KEY` (700ms):** Sintaxe inválida em atalho customizado ou erro de despacho do SO.

---
*QA Status: Validado em progresso (Status, Approve, Reject, Stop, Voice, Knobs e Accept Diff).*
