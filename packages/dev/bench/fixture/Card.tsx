export function Card({ name }: { name: string }) {
  return <div className="flex rounded-md bg-red-200 p-2">{name}</div>;
}
