import { createRoot } from "react-dom/client";
import App, { type AppProps, type Viewport } from "./App.tsx";

/** Runs the same app in a page. The page must have Tailwind built from these sources and theme.css. */
export function mount(rootElement: HTMLElement, props: AppProps): () => void {
  let size = { w: window.innerWidth, h: window.innerHeight };
  const viewport: Viewport = {
    get: () => size,
    subscribe(fn) {
      const resized = () => { size = { w: window.innerWidth, h: window.innerHeight }; fn(); };
      window.addEventListener("resize", resized);
      return () => window.removeEventListener("resize", resized);
    },
  };
  const root = createRoot(rootElement);
  root.render(<App {...props} platform={{ viewport, ...props.platform }} />);
  return () => root.unmount();
}
