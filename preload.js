const { contextBridge, ipcRenderer } = require("electron");

// Keep Workbench IPC separate from the official Hermes Desktop bridge.
contextBridge.exposeInMainWorld("workbenchBridge", {
  notifyCompletion: (payload) => ipcRenderer.invoke("hermes:notify", payload),
  openExternalLink: (url) => ipcRenderer.invoke("link:open-external", url)
});

// Run before site code so SPA link menus cannot swallow the native Workbench action.
window.addEventListener("contextmenu", event => {
  if (!event.isTrusted || !process.isMainFrame) return;
  const path = event.composedPath();
  // Leave inputs, editors and terminals to their existing edit menus.
  if (path.some(node => node instanceof HTMLElement &&
    (node.isContentEditable || node.matches("input, textarea, .xterm")))) return;
  const anchor = path.find(node => node instanceof HTMLAnchorElement && node.hasAttribute("href"));
  const link = anchor && ["http:", "https:"].includes(anchor.protocol) && !anchor.username && !anchor.password
    ? anchor.href : "";
  const selection = window.getSelection();
  const text = selection && !selection.isCollapsed && Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i))
    .some(range => Array.from(range.getClientRects()).some(rect =>
      event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom))
    ? selection.toString() : "";
  if (!link && !text) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  ipcRenderer.send("link:context-menu", link, text);
}, true);
