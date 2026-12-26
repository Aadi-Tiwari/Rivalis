import { useState, type FormEvent } from 'react'
import { findPlaces, type Place } from '../climate.ts'

export function PlaceSearch({ onPick }: { onPick: (place: Place) => void }) {
  const [found, setFound] = useState<Place[]>([])
  const [note, setNote] = useState('')

  const search = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const name = String(new FormData(e.currentTarget).get('place')).trim()
    if (name.length < 2) return
    try {
      const places = await findPlaces(name)
      setFound(places)
      setNote(places.length ? '' : `No place called ${name}. Try the nearest city.`)
    } catch {
      setNote('Can’t reach the place search. Check your connection.')
    }
  }
  return (
    <>
      <form className="place" onSubmit={search}>
        <label htmlFor="place">Nearest city</label>
        <div><input id="place" name="place" placeholder="Sacramento" autoComplete="off" /><button type="submit">Find</button></div>
      </form>
      {note && <p role="alert">{note}</p>}
      {found.length > 0 && (
        <ul className="places">
          {found.map((p) => (
            <li key={`${p.latitude},${p.longitude}`}><button type="button" onClick={() => { setFound([]); onPick(p) }}>{p.name}</button></li>
          ))}
        </ul>
      )}
    </>
  )
}
