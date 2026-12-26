const pct = (v: number) => `${Math.max(0, Math.min(1, v)) * 100}%`

/** A scale with the comfortable range marked and a pin for where the plant is now. */
export function Meter({ label, text, value, from, to, note }: {
  label: string; text: string; value: number; from: number; to: number; note?: string
}) {
  return (
    <div className="meter" data-ok={value >= from - 0.034 && value <= to + 0.034}>
      <span>{label}</span><span>{text}</span>
      <div className="track">
        <i style={{ left: pct(from), width: pct(Math.min(1, to) - from) }} />
        <b style={{ left: pct(value) }} />
      </div>
      {note && <small>{note}</small>}
    </div>
  )
}
