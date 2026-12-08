// Ponte segura entre o site e o Electron: só estas funções ficam visíveis em window.papoDesktop
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("papoDesktop", {
  platform: process.platform,
  setBadge: n => ipcRenderer.send("papo:badge", Number(n) || 0),
  setActivityCount: n => ipcRenderer.send("papo:activity", Number(n) || 0),
  notify: (title, body) => ipcRenderer.send("papo:notify", String(title || ""), String(body || "")),
  fetchText: (url, body) => ipcRenderer.invoke("papo:fetchText", String(url), body == null ? null : String(body)),
  onCommand: fn => ipcRenderer.on("papo:command", (_e, cmd) => fn(String(cmd)))
});
