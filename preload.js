const { contextBridge, ipcRenderer } = require("electron");

// Keep Workbench IPC separate from the official Hermes Desktop bridge.
contextBridge.exposeInMainWorld("workbenchBridge", {
  notifyCompletion: (payload) => ipcRenderer.invoke("hermes:notify", payload),
  openExternalLink: (url) => ipcRenderer.invoke("link:open-external", url)
});
