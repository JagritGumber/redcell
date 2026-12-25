import { useState } from "react";
import { createRoot } from "react-dom/client";

function App() {
  const [n, setN] = useState(0);
  return (<div><p>Clicked {n} times</p><button onClick={() => setN((c) => c + 1)}>Add one</button></div>);
}
createRoot(document.getElementById("root")!).render(<App />);
