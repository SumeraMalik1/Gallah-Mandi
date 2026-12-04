import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('mandi', {
  call: (fn: string, args: any) => ipcRenderer.invoke('mandi:call', fn, args),
  exportDb: () => ipcRenderer.invoke('mandi:export'),
  importDb: (bytes: Uint8Array) => ipcRenderer.invoke('mandi:import', bytes),
  info: () => ipcRenderer.invoke('mandi:info'),
});
