const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('lp', {
  call: (method, ...args) => ipcRenderer.invoke('call', method, args),
  on: fn => ipcRenderer.on('event', (_, name, data) => fn(name, data)),
});
