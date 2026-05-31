# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Install dependencies (set mirror first for China)
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
npm install

# Start the pet
npm start

# Manual test — send events directly to the running pet
Invoke-WebRequest -Uri http://127.0.0.1:9999 -Method POST -Body '{"type":"tool.write"}' -ContentType "application/json"
Invoke-WebRequest -Uri http://127.0.0.1:9999 -Method POST -Body '{"type":"tool.bash"}' -ContentType "application/json"
Invoke-WebRequest -Uri http://127.0.0.1:9999 -Method POST -Body '{"type":"tool.read"}' -ContentType "application/json"
```

## Architecture

### Event pipeline (the "big picture")

```
Claude Code tool execution
  → PostToolUse hook (.claude/settings.json)
    → notify.ps1 (reads stdin JSON, maps tool_name → pet event type)
      → HTTP POST to 127.0.0.1:9999
        → main.js http.createServer parses JSON
          → TWO parallel channels to the renderer:
            1. webContents.send('agent-event', event) — IPC via preload.js → window.petAPI.onEvent()
            2. executeJavaScript(`window.__petEvent = {...}`) — global variable injection
          → pet.html animation state machine
```

**Why two channels:** IPC alone can be unreliable when the renderer is busy with Canvas animation. The `executeJavaScript` injection into `window.__petEvent` + a 500ms polling loop in pet.html acts as a guaranteed delivery fallback.

### File responsibilities

| File | Role |
|------|------|
| `main.js` | Electron main process: transparent frameless window (96×104, always-on-top), HTTP server on :9999, dual-channel event forwarding, Claude Code log file polling fallback (every 2s) |
| `preload.js` | contextBridge: exposes `window.petAPI.onEvent(callback)` for IPC |
| `pet.html` | Renderer: Canvas animation loop, state machine with busyLevel accumulation, sprite rendering from spritesheet, visual effects overlay, window drag |
| `pet.json` | Codex Pet metadata: frame dimensions, per-animation row/frameCount/loop, loopSpeedMs |
| `notify.ps1` | Hook script: reads stdin JSON from Claude Code, maps tool names (Write→tool.write, Bash→tool.bash, Grep/Read/Glob→tool.read, Task→tool.task, Edit→tool.edit) to event types, POSTs to :9999 |
| `.claude/settings.json` | Project-level PostToolUse hook: runs notify.ps1 on every tool use |

### Animation state machine (pet.html)

Events accumulate a `busyLevel` counter to upgrade animations on rapid successive calls:

- `tool.write` / `tool.edit` → `review` animation, busyLevel += 1
- `tool.bash` / `tool.task` → `run` animation, busyLevel += 1
- `tool.read` → `wave` animation, busyLevel = 0 (read-only is not "busy")
- `tool.error` → `failed` animation, busyLevel = 0

busyLevel accumulation: ≥3 → `jump`, ≥2 → `run`, ≥1 → `review`. After 5 seconds (IDLE_TIMEOUT) with no events, busyLevel resets to 0 → `idle`.

### Sprite rendering

Spritesheet is loaded from `spritesheet.webp` (fallback to `spritesheet.png`). The sprite is an 8-row × 9-column Codex Pet grid (192×208 per frame, displayed at 1/2 scale = 96×104). `pet.json.animations` maps each state to a row and frame count. On load failure, colored blocks are generated programmatically as a fallback.

### File watching fallback (main.js lines 54-83)

As a backup when the HTTP hook chain fails, main.js polls `~/.claude/logs/` every 2 seconds for size changes in `.log`/`.txt` files and sends a generic `tool.after` event on any growth.

## Key constraints

- **Editing `main.js` or `pet.html`**: requires restarting the pet (`npm start`)
- **Editing `.claude/settings.json`**: requires restarting Claude Code
- **`pet.json` `spritesheetPath`**: must match actual file name on disk (`spritesheet.webp`)
- **PowerShell execution policy**: must allow `-ExecutionPolicy Bypass` for notify.ps1
- **Port 9999**: must be free; check with `netstat -ano | findstr 9999`
