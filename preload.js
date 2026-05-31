const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  onEvent: (callback) => ipcRenderer.on('agent-event', (_, event) => callback(event)),
  onResize: (callback) => ipcRenderer.on('resize-pet', (_, scale) => callback(scale))
});
