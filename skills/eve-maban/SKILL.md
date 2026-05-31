---
name: eve-maban
description: 协助开发、调试和增强基于 Electron 的 EVE 桌面宠物（Codex 格式），与 Claude Code 联动
---

# EVE 桌面宠物完善技能

## 项目信息
- **路径**: `D:\ClaudeCodeHome\桌宠文件\eve`
- **技术栈**: Electron 42, 原生 HTTP 服务, Claude Code PostToolUse hook
- **精灵图格式**: Codex Pet 标准（8行×9列，每帧192×208）
- **精灵图文件**: `spritesheet.webp`
- **当前状态**: 宠物窗口正常显示可拖拽；Hook 已配置；多动画状态机已实现；**待验证真实工具调用时动画自动切换**

## 环境要求
- **Node.js** >= 20.x
- **PowerShell 执行策略**: `Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope CurrentUser`
- 首次运行前：
  ```bash
  cd D:\ClaudeCodeHome\eve-pet\eve
  $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
  npm install
  ```

## 核心架构
```
Claude Code 执行工具 → PostToolUse hook → notify.ps1 (解析工具名)
→ HTTP POST 127.0.0.1:9999 → main.js (IPC + 全局变量双通道)
→ pet.html (状态机 + Canvas 动画 + 特效叠加)
```

## 关键文件
| 文件 | 职责 |
|------|------|
| `main.js` | 透明无框窗口 + HTTP 服务(:9999) + 日志轮询备胎 |
| `preload.js` | contextBridge 暴露 `petAPI.onEvent()` |
| `pet.html` | 动画状态机、Canvas 绘制、特效叠加、拖拽 |
| `pet.json` | 宠物元数据（动画行映射、帧数、循环模式） |
| `notify.ps1` | Hook 脚本：stdin 读 JSON → 工具名映射事件类型 → HTTP 转发 |
| `.claude/settings.json` | 项目级 PostToolUse Hook 配置 |

## 动画状态机
```
事件类型         → 基础动画    忙碌等级
tool.write/edit  → review      busyLevel += 1
tool.bash/task   → run         busyLevel += 1
tool.read        → wave        busyLevel  = 0 (不累加)
tool.error       → failed      busyLevel  = 0 (不累加)

busyLevel 累积效果：
  >= 3 → jump（跳跃）
  >= 2 → run（跑动）
  >= 1 → review（审视）
  空闲5秒 → 归零 → idle（待机）
```
> Read/error 事件不参与忙碌累加。连续 Write/Bash 会升级动画等级。

## 操作约定
- 修改任何文件前先 Read 当前内容
- 改 `main.js` 或 `pet.html` 后需重启宠物
- 改 `.claude/settings.json` 后需重启 Claude Code
- `pet.json` 中 `spritesheetPath` 必须与实际文件名一致（当前为 `spritesheet.webp`）

## 手动测试
宠物启动后，PowerShell 运行：

```powershell
# review 动画（写文件）
Invoke-WebRequest -Uri http://127.0.0.1:9999 -Method POST -Body '{"type":"tool.write"}' -ContentType "application/json"

# run 动画（执行命令）
Invoke-WebRequest -Uri http://127.0.0.1:9999 -Method POST -Body '{"type":"tool.bash"}' -ContentType "application/json"

# wave 动画（读文件）
Invoke-WebRequest -Uri http://127.0.0.1:9999 -Method POST -Body '{"type":"tool.read"}' -ContentType "application/json"
```

测试失败时检查：宠物是否启动、9999 端口是否占用（`netstat -ano | findstr 9999`）。

## 常见操作

### 添加新工具类型映射
1. `notify.ps1` 的 `switch` 中添加分支
2. `pet.html` 的 `handlePetEvent` 中添加 case

### 增加新动画状态
1. 确保精灵图对应行已绘制（最多 8 行）
2. `pet.json` 的 `animations` 中添加状态定义（行号、帧数、是否循环）
3. `pet.html` 的状态映射和特效区添加该状态

### 调试 Hook 触发
1. `/hooks` 确认显示 **1 configured**
2. `notify.ps1` 开头加 `echo "triggered" >> D:\hook_debug.txt` 验证被调用
3. 输出 `$inputJson` 到文件查看原始 JSON 结构

### 更换宠物角色
替换 `spritesheet.webp`，更新 `pet.json` 的 `displayName` 和 `animations`

### 开发转日常使用
1. 注释/删除 `main.js` 中的 DevTools 行
2. `npm start` 快捷方式放入 `shell:startup` 实现开机自启
3. 可选：用 `electron-builder` 打包为独立 exe

## 待完善方向
- [ ] 验证真实 Claude Code 工具调用时动画响应
- [ ] 点击互动（点击宠物触发动画）
- [ ] 气泡提示（显示当前工具名）
- [ ] 打包为独立 exe（electron-builder）
- [ ] HTTP 服务未就绪时 pet.html 显示"离线"徽章
- [ ] notify.ps1 异常写入 `hook_errors.log`，避免静默失败
- [ ] 多窗口冲突：检测端口占用，动态切换
- [ ] GSAP 优化帧切换节奏和状态过渡

## 注意事项
- 手动 HTTP 测试通过 ≠ 真实 Hook 链路通过，需实际触发工具验证
- `spritesheet.webp` 加载时有 libpng 警告，**不影响显示，可忽略**
- 中文路径注意 PowerShell 和 JSON 转义
- 当前已有精灵图加载失败的彩色方块降级方案（`pet.html` sprite.onerror）
