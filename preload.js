const { contextBridge, ipcRenderer } = require("electron");

// Keep Workbench IPC separate from the official Hermes Desktop bridge.
contextBridge.exposeInMainWorld("workbenchBridge", {
  notifyCompletion: (payload) => ipcRenderer.invoke("hermes:notify", payload),
  openExternalLink: (url) => ipcRenderer.invoke("link:open-external", url)
});

// Run before site code so SPA link menus cannot swallow the native Workbench action.
window.addEventListener("contextmenu", event => {
  if (!event.isTrusted || !process.isMainFrame) return;
  const anchor = event.composedPath().find(node => node instanceof HTMLAnchorElement && node.hasAttribute("href"));
  if (!anchor || !["http:", "https:"].includes(anchor.protocol) || anchor.username || anchor.password) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  ipcRenderer.send("link:context-menu", anchor.href);
}, true);
