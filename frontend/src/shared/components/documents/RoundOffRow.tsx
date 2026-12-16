export function RoundOffRow({ value }: { value?: number }) {
  if (!value) return null;
  return (
    <div className="flex justify-between tabular-nums">
      <span>Round Off</span>
      <span>{value > 0 ? '+' : ''}{Number(value).toFixed(2)}</span>
    </div>
  );
}
