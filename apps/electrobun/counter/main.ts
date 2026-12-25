// The one-button app of spike/app.tsx in Electrobun: state lives in the page, so there is no RPC.
import { BrowserWindow } from "electrobun/main/browser-window";

new BrowserWindow({ title: "Counter", url: "views://main/index.html", frame: { width: 320, height: 160 } });
