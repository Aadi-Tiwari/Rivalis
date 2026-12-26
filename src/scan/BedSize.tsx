import { useState } from 'react'

/** Things most people can picture, by how wide they are in metres. */
const LIKE = [['a door', 0.8], ['a bathtub', 1.7], ['a sofa', 2.2], ['a car, end to end', 4.5]] as const
const UNITS = { metres: 1, feet: 0.3048, steps: 0.75 } as const
type Unit = keyof typeof UNITS

/** The photo gives the bed's shape, but nothing in it says how big that is. So we guess, say so, and let people correct it. */
export function BedSize({ width, depth, told, litres, onTell }: {
  width: number; depth: number; told: boolean; litres: number; onTell: (size: { width: number; depth?: number } | null) => void
}) {
  const [unit, setUnit] = useState<Unit>('metres')
  const by = UNITS[unit]
  const say = (v: number) => Math.round((v / by) * 10) / 10
  const tell = (k: 'width' | 'depth') => (typed: string) => {
    const v = Number(typed) * by
    if (v >= 0.4 && v <= 8) onTell(k === 'width' ? { width: v } : { width, depth: v })
  }
  return (
    <div className="bed-size">
      <p><b>{told ? '' : 'About '}{width.toFixed(1)} by {depth.toFixed(1)} m.</b> {told ? 'Thanks, we use your size.' : 'That’s a guess: a photo can’t show the real size.'}</p>
      <details>
        <summary>{told ? 'Change the size' : 'Put it right (optional)'}</summary>
        <p>The front edge is about as wide as:</p>
        <div className="choices" role="group" aria-label="About how wide the front edge is">
          {LIKE.map(([name, v]) => <button key={name} type="button" aria-pressed={told && Math.abs(width - v) < 0.05} onClick={() => onTell({ width: v })}>{name}</button>)}
        </div>
        <p>Or type it, if you know it:</p>
        <div className="sizes">
          <label>Width<input key={`w${unit}${say(width)}`} type="number" inputMode="decimal" min={0.1} step={0.1} defaultValue={say(width)} onBlur={(e) => tell('width')(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
          <label>Depth<input key={`d${unit}${say(depth)}`} type="number" inputMode="decimal" min={0.1} step={0.1} defaultValue={say(depth)} onBlur={(e) => tell('depth')(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
          <label>In<select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>{Object.keys(UNITS).map((u) => <option key={u}>{u}</option>)}</select></label>
        </div>
        {told && <button type="button" className="quiet" onClick={() => onTell(null)}>Go back to the guess</button>}
      </details>
      <p>The size sets the water, about {litres} litres a week, and how tightly the plants stand.</p>
    </div>
  )
}
