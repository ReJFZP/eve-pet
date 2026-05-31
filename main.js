const { app, BrowserWindow, Tray, Menu, nativeImage, screen } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let currentScale = 1/2;       // 当前缩放比例（默认 1/2）

// ===== 生成托盘图标（EVE 蓝色 LED 风格圆点）=====
function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4); // BGRA 格式
  const cx = 7.5, cy = 7.5, r = 6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      const i = (y * size + x) * 4;
      if (dist <= r) {
        // 蓝色渐变：中心亮 → 边缘深（模拟 EVE 眼睛）
        const t = dist / r;
        buf[i]     = 255;                          // B
        buf[i + 1] = Math.round(160 + 40 * t);     // G
        buf[i + 2] = Math.round(60 + 100 * t);     // R
        buf[i + 3] = 255;                          // A
      } else {
        buf[i] = buf[i + 1] = buf[i + 2] = 0;
        buf[i + 3] = 0;
      }
    }
  }
  return nativeImage.createFromBuffer(buf, { width: size, height: size });
}

// ===== 创建系统托盘 =====
function createTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('EVE 桌面宠物');
  updateTrayMenu();

  // 双击托盘图标 → 显示/隐藏宠物
  tray.on('double-click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.setAlwaysOnTop(true, 'floating');
      }
      updateTrayMenu();
    }
  });
}

// ===== 更新托盘菜单（根据显示/隐藏状态切换文字）=====
function updateTrayMenu() {
  const visible = mainWindow && mainWindow.isVisible();
  const menu = Menu.buildFromTemplate([
    {
      label: visible ? '🔽 隐藏' : '🔼 显示',
      click: () => {
        if (!mainWindow) return;
        if (mainWindow.isVisible()) {
          mainWindow.hide();
        } else {
          mainWindow.show();
          mainWindow.setAlwaysOnTop(true, 'floating');
        }
        updateTrayMenu();
      }
    },
    {
      label: '📐 调整大小',
      submenu: [
        {
          label: '小',
          type: 'radio',
          checked: currentScale === 1/3,
          click: () => resizePet(1/3)
        },
        {
          label: '中（默认）',
          type: 'radio',
          checked: currentScale === 1/2,
          click: () => resizePet(1/2)
        },
        {
          label: '大',
          type: 'radio',
          checked: currentScale === 2/3,
          click: () => resizePet(2/3)
        }
      ]
    },
    { type: 'separator' },
    {
      label: '❌ 退出',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

// ===== 调整宠物大小 =====
function resizePet(scale) {
  currentScale = scale;
  const w = Math.round(192 * scale);
  const h = Math.round(208 * scale);
  if (mainWindow) {
    mainWindow.setSize(w, h);
    mainWindow.webContents.send('resize-pet', scale);
    updateTrayMenu();
  }
}

// ===== 创建宠物窗口 =====
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 96,
    height: 104,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    skipTaskbar: true,
    resizable: false,
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.loadFile('pet.html');

  // 关闭窗口 → 隐藏到托盘（而不是退出）
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      updateTrayMenu();
    }
  });

  // 屏幕边界约束：防止宠物被拖出可视区域
  mainWindow.on('move', () => {
    const [x, y] = mainWindow.getPosition();
    const { width, height } = screen.getPrimaryDisplay().workArea;
    const [wx, wy] = mainWindow.getSize();
    let newX = x, newY = y;
    if (x < -wx + 20) newX = -wx + 20;           // 左侧最少留 20px 可见
    if (y < 0) newY = 0;                          // 顶部不超出
    if (x + 20 > width) newX = width - 20;        // 右侧最少留 20px 可见
    if (y + 20 > height) newY = height - 20;      // 底部最少留 20px 可见
    if (newX !== x || newY !== y) {
      mainWindow.setPosition(newX, newY);
    }
  });
}

// ===== HTTP 服务：接收 hook 事件 =====
function startServer() {
  http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const event = JSON.parse(body);
        console.log('[EVE] incoming hook:', req.method, req.url, 'body=', body);
        if (mainWindow) {
          console.log('发送 IPC 事件:', event.type);
          mainWindow.webContents.send('agent-event', event);
          mainWindow.webContents.executeJavaScript(`
            window.__petEvent = { type: '${event.type}', id: Date.now() + Math.random() };
          `).catch(err => console.error('executeJavaScript 失败:', err));
        }
        res.writeHead(200);
        res.end('ok');
      } catch {
        res.writeHead(400);
        res.end('bad json');
      }
    });
  }).listen(9999, '127.0.0.1', () => {
    console.log('Pet server: http://127.0.0.1:9999');
  });
}

// ===== 文件监听备选方案：监听 Claude Code 日志 =====
let lastSizes = {};

function watchClaudeLogs() {
  const logDir = path.join(require('os').homedir(), '.claude', 'logs');
  try {
    if (!fs.existsSync(logDir)) return;
    const files = fs.readdirSync(logDir).filter(f => f.endsWith('.log') || f.endsWith('.txt'));
    let changed = false;
    files.forEach(f => {
      const fp = path.join(logDir, f);
      try {
        const size = fs.statSync(fp).size;
        if (lastSizes[f] && size > lastSizes[f] + 300) changed = true;
        lastSizes[f] = size;
      } catch(e) {}
    });
    if (changed && mainWindow) {
      console.log('检测到 Claude Code 日志变化，发送事件');
      mainWindow.webContents.send('agent-event', { type: 'tool.after' });
      mainWindow.webContents.executeJavaScript(`
        window.__petEvent = { type: 'tool.after', id: Date.now() + Math.random() };
      `).catch(() => {});
    }
  } catch(e) {
    // 静默失败
  }
}

setInterval(watchClaudeLogs, 2000);
// ===== 文件监听结束 =====

// ===== 应用生命周期 =====
app.whenReady().then(() => {
  createWindow();
  createTray();
  startServer();
});

// 确保退出标记在正常退出流程中生效
app.on('before-quit', () => {
  isQuitting = true;
});
