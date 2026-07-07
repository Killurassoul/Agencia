const { app, BrowserWindow, dialog, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

process.env.ELECTRON_DESKTOP = "true";
process.env.NODE_ENV = process.env.NODE_ENV || "production";

let mainWindow;
let server;

function waitForListening(instance) {
  return new Promise((resolve, reject) => {
    if (instance.listening) {
      resolve(instance.address().port);
      return;
    }

    instance.once("listening", () => resolve(instance.address().port));
    instance.once("error", reject);
  });
}

async function startBackend() {
  process.env.AGENCIA_DATA_FILE = path.join(app.getPath("userData"), "agencia-data.json");
  const serverPath = path.join(__dirname, "..", "server", "index.js");
  const module = await import(pathToFileURL(serverPath).href);
  server = module.startServer({ port: 0 });
  const port = await waitForListening(server);
  return `http://127.0.0.1:${port}`;
}

async function createWindow() {
  const baseUrl = await startBackend();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1040,
    minHeight: 720,
    title: "AgencIA",
    backgroundColor: "#f4f7fb",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    dialog.showErrorBox("AgencIA", `La fenetre a ete arretee: ${details.reason}`);
  });

  await mainWindow.loadURL(baseUrl);
}

app.whenReady().then(() => {
  createWindow().catch((error) => {
    dialog.showErrorBox("AgencIA - erreur de demarrage", error.stack || error.message);
    app.quit();
  });
});

app.on("window-all-closed", () => {
  if (server) server.close();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow().catch((error) => {
      dialog.showErrorBox("AgencIA - erreur de demarrage", error.stack || error.message);
    });
  }
});
