import { useId, useState } from 'react'
import { thumbUrl } from '../scene/models.ts'
import { SPECIES } from '../sim/species.ts'
import { BURIED, inside, PICK, search, typeOf, whose, type Kind } from './kinds.ts'
import type { Guess } from './namer.ts'
import type { Spot } from './perspective.ts'

/** Plants that look the same. guesses is null while the recogniser is looking, and empty if it couldn't. */
export interface Look { key: number; kind: Kind; guesses: Guess[] | null; sure: boolean; look: string; /** Somebody chose it, so it is no longer a guess. */ picked: boolean }

const SIZES = [['Seedling', 0.1], ['Half grown', 0.5], ['Full grown', 1]] as const

function Kinds({ list, picked, onPick }: { list: Kind[]; picked: string | null; onPick: (k: Kind) => void }) {
  return (
    <ul className="kinds">
      {list.map((k) => (
        <li key={k.id}>
          <button type="button" aria-pressed={picked === k.id} onClick={() => onPick(k)}><img src={thumbUrl(typeOf(k) ?? k.like)} alt="" width={44} height={44} />{k.name}</button>
        </li>
      ))}
    </ul>
  )
}

function SomethingElse({ names, picked, onPick }: { names: Kind[]; picked: string; onPick: (k: Kind) => void }) {
  const [typed, setTyped] = useState('')
  const field = useId()
  const hits = search(names, typed)
  return (
    <div className="else">
      <label htmlFor={field}>Type its name</label>
      <input id={field} type="text" value={typed} placeholder="Zinnia, leek, dandelion…" autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
      {typed.trim() && !hits.length
        ? <p>We don’t know that one yet. Pick the closest.</p>
        : <Kinds list={typed.trim() ? hits : Object.values(PICK)} picked={picked} onPick={onPick} />}
    </div>
  )
}

export function LookCard({ look, name, number, names, photo, shape, spot, count, open, size, measured, onOpen, onPick, onSize, onApart, onRemove }: {
  look: Look; name: string; number: number; names: Kind[]; photo: string; shape: { width: number; height: number }; spot: Spot; count: number; open: boolean; /** Null while we go by the photo. */ size: number | null; measured: string
  onOpen: () => void; onPick: (k: Kind) => void; onSize: (v: number | null) => void; onApart?: () => void; onRemove: () => void
}) {
  const { kind, guesses, sure, picked } = look
  const settled = picked || sure
  const [other, setOther] = useState(false)
  const pick = (k: Kind) => { onPick(k); setOther(false) }
  const these = count > 1 ? `These ${count} look the same` : 'One plant'
  const wide = 0.14, tall = (wide * shape.width) / shape.height
  const say = !guesses ? 'Looking at it…'
    : picked ? name
    : !guesses.length ? 'What is it?'
    : sure ? name : `Not sure. Maybe ${inside(kind.name)}?`
  const at = (v: number, span: number) => `${Math.max(0, Math.min(1, (v - span / 2) / (1 - span))) * 100}%`
  return (
    <li className="look" data-tone={(number - 1) % 8} data-open={open}>
      <button type="button" className="look-head" aria-expanded={open} onClick={onOpen}>
        <i style={{ backgroundImage: `url(${photo})`, backgroundSize: `${100 / wide}% ${100 / tall}%`, backgroundPosition: `${at(spot.u, wide)} ${at(spot.v - tall * 0.25, tall)}` }}><b>{number}</b></i>
        <span><strong aria-live="polite">{say}</strong><small>{these}{look.look && `, ${look.look}`}{sure && !picked && guesses?.[0] ? `. ${Math.round(guesses[0].sure * 100)}% sure` : ''}</small></span>
      </button>
      {kind.like !== kind.id && kind.name !== SPECIES[kind.like].name && settled && SPECIES[kind.like].name.toLowerCase() !== kind.of && (
        <p>We have no {inside(kind.name)} character yet, so it uses {whose(inside(SPECIES[kind.like].name))} needs for now.</p>
      )}
      {measured && size === null && <p>{measured}, going by the photo.</p>}
      {!picked && !!guesses?.length && BURIED.has(kind.id) && <p>The root is underground, so we went by its leaves.</p>}
      {guesses && (open || !settled) && (
        <>
          {guesses.length > 0 && !other && <Kinds list={guesses} picked={picked || sure ? kind.id : null} onPick={pick} />}
          {other || !guesses.length
            ? <SomethingElse names={names} picked={kind.id} onPick={pick} />
            : <button type="button" className="quiet" onClick={() => setOther(true)}>Something else</button>}
        </>
      )}
      {open && (
        <>
          <div className="choices" role="group" aria-label="How big they are">
            {measured && <button type="button" aria-pressed={size === null} onClick={() => onSize(null)}>As in the photo</button>}
            {SIZES.map(([label, v]) => <button key={label} type="button" aria-pressed={size === v} onClick={() => onSize(v)}>{label}</button>)}
          </div>
          <div className="one">
            {onApart && <button type="button" className="quiet" onClick={onApart}>This one is different</button>}
            <button type="button" className="quiet" onClick={onRemove}>Remove this one</button>
          </div>
        </>
      )}
    </li>
  )
}
