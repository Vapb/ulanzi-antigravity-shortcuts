# Ulanzi Antigravity Shortcuts (`com.ulanzi.antigravity.ulanziPlugin`)

Plugin **zero dependências externas** para **Ulanzi Studio** (Ulanzi Deck **D200 / D200H / D200X / Dial**), focado em atalhos físicos de alta produtividade para o **Google Antigravity** (IDE, App 2.0 e CLI).

Roda diretamente no Node.js embutido do Ulanzi Studio, com cliente WebSocket **RFC-6455** puro (`127.0.0.1:3906`), renderizador vetorial/bitmap **PNG 196×196** nativo (`zlib`) e worker persistente Win32 (`user32.dll` + `SendKeys`) no Windows (<20ms de latência) e `osascript` no macOS.

---

## ✨ 12 Ações Incluídas (+ Feedback Bidirecional em Tempo Real!)

| Ação | UUID | Atalho Padrão | Destaques |
| :--- | :--- | :--- | :--- |
| **Live Agent Status** | `...antigravity.status` | `Focus` | **Monitor + Focar App**: traz o Antigravity p/ frente ao clicar e exibe `AGY IDLE`, `WORKING` (`01:24`), `APPROVAL!` e `DONE!` quando os hooks passivos estão ativos. |
| **Approve Request** | `...antigravity.approve` | `Alt+Enter` / `Opt+Enter` | Aceita o step/comando pendente do agente (presets p/ `Ctrl+Enter` enviar chat e `Ctrl+K`). |
| **Reject Request** | `...antigravity.reject` | `Alt+Shift+Enter` | Rejeita/cancela o step ou diff focado (presets p/ `Esc` e `n`). |
| **Stop Generation** | `...antigravity.stop` | `Ctrl+D` / `Cmd+D` (segurar: `2× Esc`) | Interrompe o turno atual do agente (`Cancel (Ctrl+D)` no Antigravity 2.0). |
| **Voice Dictation** | `...antigravity.voice` | `Ctrl+M` / `Cmd+M` | Configurável no Property Inspector: **Toggle (clique único)** sem disparo duplo no `keyUp`, **Push-to-Talk (segurar p/ falar)** ou **One-Shot** (`Win+H`), + opção de enviar `Enter` ao parar. |
| **Antigravity Smart Knob** | `...antigravity.knob` | `/plan`, `/boost`, `/goal`... | **Workflow Carousel & 3-em-1**: gire o Dial p/ escolher visualmente o modo (`/plan`, `/boost`, `/goal`, `/grill-me`, `/compact`...), clique p/ inserir via Unicode `SendInput`, **segure p/ inserir + ligar microfone (`Ctrl+M`)**, ou use o perfil **3-em-1** (`Scroll ↔ Conversas ↔ Modos`). |
| **Toggle Terminal** | `...antigravity.terminal` | `Ctrl+J` / `Cmd+J` | Mostra/oculta o painel de Terminal / Auxiliar no Antigravity 2.0 e IDE (preset p/ `` Ctrl+` `` `0xC0`). |
| **Toggle Sidebar** | `...antigravity.sidepanel` | `Ctrl+B` / `Cmd+B` | Mostra/oculta a Sidebar esquerda no Antigravity 2.0 e IDE (presets p/ `Ctrl+L` e `Ctrl+E`). |
| **Model Selection** | `...antigravity.model` | `Ctrl+/` / `Cmd+/` | Abre o seletor de modelo do Antigravity 2.0 (resolve `0xC1` automaticamente em teclados **ABNT2** e `0xBF` em US; presets p/ `Palette:Model` e `Slash:/model`). |
| **New Conversation** | `...antigravity.newchat` | `Ctrl+N` / `Cmd+N` | Inicia nova conversa no Antigravity 2.0 (presets p/ `Ctrl+Shift+L` IDE e `Ctrl+K` Busca). |
| **Plan / Workflow Mode** | `...antigravity.planfast` | `Type:/plan ` | Insere workflows nativos do Antigravity 2.0 (`/plan `, `/boost `, `/goal `) via Unicode `SendInput` (imune ao `AltGr+Q` do ABNT2). |
| **Accept Diff** | `...antigravity.acceptdiff` | `Alt+Enter` (segurar: `Alt+Shift+Enter`) | Clique curto aceita o Diff focado; **segurar (>450ms)** rejeita o Diff. |

---

## 🔥 Como Funciona a Ponte Bidirecional (Antigravity Hooks → Ulanzi Deck)

1. O `plugin.js` sobe um servidor HTTP ultraleve apenas em loopback (`http://127.0.0.1:3907`).
2. O instalador registra o hook global `"ulanzi-antigravity-deck"` em `~/.gemini/config/hooks.json` apontando para `hooks/agy-ulanzi-hook.js` (que responde `{}` em <15ms sem nunca bloquear nem alterar políticas de segurança do Antigravity).
3. Eventos passivos monitorados (`PreInvocation`, `PostToolUse`, `Stop` — sem interceptar `PreToolUse`):
   - **Detecção Inteligente de Permissão Pendente** → Se `ask_question`, um Plano com `RequestFeedback: true`, ou uma tool (`run_command` / escrita fora do workspace) ficar aguardando aprovação sem iniciar `task-*.log`, os botões físicos **APPROVE**, **REJECT** e **LIVE STATUS** passam a piscar na mesa (`APPROVE?` / `NEEDS OK!`) mesmo com o Antigravity minimizado!
   - `Stop` (`NO_TOOL_CALL`) → Os botões **STOP** e **LIVE STATUS** ficam verdes **`DONE!`** exibindo o tempo final da tarefa por 8 segundos antes de voltar para `IDLE`.

---

## 🚀 Instalação

### Windows (PowerShell)
```powershell
.\install-plugin.ps1
```
O script copia `com.ulanzi.antigravity.ulanziPlugin` para `%APPDATA%\Ulanzi\UlanziDeck\Plugins\`. Reinicie o **Ulanzi Studio** após instalar.

### macOS
```bash
cp -R com.ulanzi.antigravity.ulanziPlugin "$HOME/Library/Application Support/Ulanzi/UlanziDeck/Plugins/"
```

---

## 🧪 Verificação Automatizada

Para validar o `manifest.json`, regerar os 28 ícones PNG 196×196 e testar o protocolo WebSocket completo contra um servidor Ulanzi Studio simulado:

```bash
node verify-plugin.js
```

---

## 🧩 Macros Suportadas no Property Inspector

Além do botão **Gravar** (que captura qualquer combinação do teclado) e de atalhos tradicionais (`Ctrl+Enter`, `Win+H`, `Alt+Up`, `` Ctrl+` ``), qualquer campo de atalho aceita:
- `WheelUp` / `WheelDown` — Rolagem nativa de roda do mouse posicionada sobre a janela do Antigravity.
- `Palette:<busca>` — Abre a Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) e filtra pelo termo.
- `PaletteEnter:<comando>` — Abre a Command Palette, filtra e executa com `Enter`.
- `Slash:/comando` — Digita `/comando` e envia `Enter`.
- `Type:texto ` — Digita texto literal (preservando espaços finais, ex.: `Type:/plan `).
- `Seq:Tecla1,Tecla2` — Executa múltiplos atalhos em sequência (ex.: `Seq:Alt+Enter,Alt+F5` ou `Seq:Esc,Esc`).
