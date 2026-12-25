import { useState } from "react";
import { Card } from "./Card.tsx";

export default function App() {
  const [n, setN] = useState(3);
  return (
    <div className="flex h-full w-full flex-col gap-4 bg-white p-8 text-black">
      <button className="w-40 rounded-lg bg-red-600 p-3 text-white" onClick={() => setN(n + 1)}>{`count ${n}`}</button>
      <div className="flex flex-col gap-2">{Array.from({ length: 12 }, (_, i) => <Card key={i} name={`Row ${i}`} />)}</div>
    </div>
  );
}
