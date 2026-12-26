// Bridge between the UI and the main process. Keys and tokens never enter the
// renderer: they are saved, read and used in main.js.
const { contextBridge, ipcRenderer } = require("electron");
const call = async (channel, ...args) => {
  try { return await ipcRenderer.invoke(channel, ...args); }
  catch (err) { throw new Error(String(err.message || err).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, "")); }
};
contextBridge.exposeInMainWorld("svlynnaDesktop", {
  status: () => call("status"),
  saveSecret: (kind, value) => call("secret:save", { kind, value }),
  clearSecret: (kind) => call("secret:clear", kind),
  samples: (mode) => call("samples", mode),
  triageLog: (req) => call("triage:log", req),
  triageRun: (req) => call("triage:run", req),
  digest: (req) => call("digest", req),
  templates: () => call("templates"),
});
