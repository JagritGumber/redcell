import { join } from "node:path";
import { app, BrowserWindow, Menu } from "electron";

Menu.setApplicationMenu(null);
void app.whenReady().then(() => {
  const window = new BrowserWindow({ title: "Counter", width: 320, height: 160, useContentSize: true, backgroundColor: "#111113", webPreferences: { spellcheck: false } });
  void window.loadFile(join(import.meta.dirname, "page/index.html"));
});
app.on("window-all-closed", () => app.quit());
