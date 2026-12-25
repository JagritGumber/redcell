// The one-button counter: React in Bun, drawn by the Blood host.
import { createRoot } from "../../packages/react-blood/src/index.ts";
import { Counter, hello } from "./app.tsx";

createRoot(hello).render(<Counter />);
