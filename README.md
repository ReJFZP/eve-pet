```markdown
# EVE 桌面宠物 — Claude Code 联动方案

一个基于 Electron 的 Codex 格式桌面宠物，通过 Claude Code `PostToolUse` hook 自动感知 AI 工具执行，展示多种动画状态。

> **宠物角色**：EVE（来自《机器人总动员》）  
> **精灵图格式**：Codex Pet 标准（8 行 × 9 列，每帧 192×208）  
> **平台**：Windows + Claude Code v2.1.157 + DeepSeek API

---

## 功能演示

| 工具类型 | 事件 | 动画状态 | 视觉特效 |
|----------|------|----------|----------|
| Write / Edit | `tool.write` / `tool.edit` | `review`（审视） | 蓝色脉冲圆环 |
| Bash | `tool.bash` | `run`（跑动） | 蓝色脉冲圆环 |
| Grep / Read / Glob | `tool.read` | `wave`（挥手） | 👋 表情 |
| 连续多次调用 | 累加 busyLevel | `review` → `run` → `jump` | 升级动画 |
| 工具执行失败 | `tool.error` | `failed`（失败） | 红色遮罩 |
| 5 秒无事件 | 自动恢复 | `idle`（待机） | 无 |

---

## 环境要求

- **Node.js** 20+
- **Windows 10/11**
- **Claude Code** v2.1.157+
- **PowerShell** 5.1+

---

## 快速开始

### 1. 创建项目并安装依赖

```powershell
mkdir D:\ClaudeCodeHome\桌宠文件\eve
cd D:\ClaudeCodeHome\桌宠文件\eve
# 创建 package.json（见文件清单）
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
npm install
```

### 2. 放置素材

将 `spritesheet.webp`（8行×9列精灵图）和 `pet.json`（宠物元数据）放入项目根目录。

### 3. 创建所有必需文件

根据下方「文件清单」创建 `main.js`、`preload.js`、`pet.html`、`notify.ps1`（具体代码见各文件引用，完整内容见项目源码）。

### 4. 启动宠物

```powershell
npm start
```

宠物将以透明浮动窗口出现在屏幕上，可拖拽，默认显示 `idle` 动画。

---

## Claude Code 联动配置

在项目目录下创建 `.claude/settings.json`（路径：`D:\ClaudeCodeHome\桌宠文件\eve\.claude\settings.json`），写入以下内容：

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "powershell -ExecutionPolicy Bypass -File \"D:\\ClaudeCodeHome\\桌宠文件\\eve\\notify.ps1\""
          }
        ]
      }
    ]
  }
}
```

重启 Claude Code，输入 `/hooks` 确认显示 **1 configured**。

---

## 工作原理

```
Claude Code 执行工具
  → PostToolUse hook 触发
    → notify.ps1 解析 stdin 传入的 JSON，提取 tool_name
      → 根据工具名映射为宠物事件类型（tool.write / tool.bash / tool.read …）
        → HTTP POST 到 127.0.0.1:9999（EVE 内建服务）
          → main.js 通过 IPC + 全局变量双通道通知渲染进程
            → pet.html 状态机切换动画 + 叠加特效
```

---

## 文件清单

| 文件 | 说明 |
|------|------|
| `package.json` | Electron 28 项目配置，入口 `main.js` |
| `main.js` | 主进程：透明浮动窗口 + 内建 HTTP 服务 + IPC 转发 |
| `preload.js` | 安全桥接，暴露 `window.petAPI.onEvent()` |
| `pet.html` | 渲染进程：动画引擎、状态机、视觉特效、拖拽逻辑 |
| `pet.json` | 宠物元数据：尺寸、动画行映射、播放速度 |
| `spritesheet.webp` | 精灵图（8行×9列，每帧192×208） |
| `notify.ps1` | Hook 调用脚本：解析 Claude Code 事件，分类发送给 EVE |
| `.claude/settings.json` | 项目级 Hook 配置（PostToolUse） |

完整代码内容见项目源文件。关键逻辑说明：

- `main.js`：通过 `http.createServer` 监听 9999 端口，接收 JSON 事件，并同时使用 `webContents.send`（IPC）和 `executeJavaScript`（全局变量）传递给渲染进程。
- `pet.html`：实现忙碌等级累加（busyLevel），根据事件类型和忙碌等级选择动画状态；5 秒空闲后自动恢复 `idle`；`review`/`run` 状态叠加蓝色脉冲圆环，`wave` 叠加 👋 表情，`failed` 叠加红色遮罩。
- `notify.ps1`：通过 `$input | Out-String` 读取 stdin 的 JSON，提取 `tool_name`，按 `Write/Edit/Bash/Grep/Read/Glob/Task` 分类映射为宠物事件，并通过 `Invoke-WebRequest` 发送。

---

## 自定义

- **更换宠物**：替换 `spritesheet.webp` 并修改 `pet.json`
- **调整大小**：修改 `main.js` 窗口尺寸与 `pet.html` 画布尺寸
- **增加动画**：在精灵图中添加新行，更新 `pet.json` 的 `animations`，并在 `pet.html` 状态映射中添加对应事件
- **调整空闲恢复时间**：修改 `pet.html` 中的 `IDLE_TIMEOUT` 常量

---

## 故障排查

| 现象 | 可能原因 | 解决 |
|------|----------|------|
| `npm start` 报错找不到 Electron | 依赖未安装 | `npm install` |
| 下载 Electron 极慢 | 默认源 | `$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"` |
| 窗口完全空白 | canvas 尺寸未初始化 | 在 `pet.html` 第一时间设置 `canvas.width/height` |
| 精灵图不显示 | `pet.json` 缺少 `animations` 字段 | 补全动画定义 |
| `/hooks` 显示 0 configured | 配置格式错误 | 使用 `matcher` + `hooks` 数组格式 |
| hook 触发但宠物无反应 | `notify.ps1` 路径或执行策略问题 | 确保路径正确，使用 `-ExecutionPolicy Bypass` |
| PowerShell 脚本编码报错 | 文件编码非 UTF-8 | 用 Notepad 另存为 UTF-8 |

---

## 许可

MIT — 自由使用、修改、分发。精灵图素材请遵守相关版权规定。
```