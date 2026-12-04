// Windows app. The books live in %APPDATA%\Mandi Khata\data\shop.db and are
// owned by the engine in this (main) process; the window talks to it over IPC,
// phones on the shop Wi-Fi through the small server in server.ts.
import { app, BrowserWindow, ipcMain, shell, Menu, dialog } from 'electron';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { ShopStore } from './store';
import { startServer, lanUrls } from './server';

const PORT = 7350;
let store: ShopStore;
let win: BrowserWindow | null = null;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

async function boot() {
  const SQL = await initSqlJs({ locateFile: () => path.join(__dirname, 'sql-wasm.wasm') });
  store = new ShopStore(SQL, path.join(app.getPath('userData'), 'data'));
  const webDir = path.join(__dirname, '..', '..', 'dist');

  ipcMain.handle('mandi:call', (_e, fn: string, args: any) => store.call(fn, args));
  ipcMain.handle('mandi:export', () => store.exportDb());
  ipcMain.handle('mandi:import', (_e, bytes: Uint8Array) => store.importDb(bytes));
  ipcMain.handle('mandi:info', () => ({ where: 'this computer', dbPath: store.dbPath, backupDir: store.backupDir, lan: lanUrls(PORT) }));

  try {
    startServer(store, webDir, PORT).on('error', (e: any) => console.warn('Wi-Fi server not started:', e.message));
  } catch (e) { console.warn(e); }

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [
      { label: 'Open data folder', click: () => shell.openPath(store.dataDir) },
      { type: 'separator' }, { role: 'quit' },
    ] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
    { label: 'Help', submenu: [{ label: 'About Mandi Khata', click: () => dialog.showMessageBox({ message: `Mandi Khata ${app.getVersion()}`, detail: `Data: ${store.dbPath}` }) }] },
  ]));

  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 420, minHeight: 560, backgroundColor: '#f6f7f3', title: 'Mandi Khata', show: false,
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.once('ready-to-show', () => { win!.maximize(); win!.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  await win.loadFile(path.join(webDir, 'index.html'));
}

app.whenReady().then(boot);
app.on('before-quit', () => { try { store?.saveNow(); } catch { /* ignore */ } });
app.on('window-all-closed', () => app.quit());
