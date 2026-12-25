import { createRoot } from "@nochrome/react-blood";
import App from "./App.tsx";

createRoot({ title: "dev-bench", w: 900, h: 700, bg: 0xffffffff }).render(<App />);
