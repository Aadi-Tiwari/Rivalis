import { Radio } from 'lucide-react'
import { today, type Climate, type Place } from '../climate.ts'
import { updateGarden, type Garden } from '../store.ts'
import { PlaceSearch } from './PlaceSearch.tsx'

const DAYS_BACK = 90

/** Switches between the demo summer and a live garden at a real place. */
export function LiveSetup({ garden, climate: { fetched, note } }: { garden: Garden; climate: Climate }) {
  const inAYear = new Date(Date.now() + 365 * 86_400_000).toLocaleDateString('en-CA')
  const earliest = new Date(Date.now() - DAYS_BACK * 86_400_000).toLocaleDateString('en-CA')

  const go = (p: Place) => {
    updateGarden({ place: p.name, latitude: p.latitude, longitude: p.longitude, startedOn: garden.startedOn ?? today(), troubles: [], pours: [] })
    document.getElementById('live')?.hidePopover()
  }

  return (
    <>
      <button type="button" className="button" title="Go live" popoverTarget="live"><Radio size={18} /><span>{garden.startedOn ? garden.place.split(',')[0] : 'Go live'}</span></button>
      <div id="live" popover="auto" className="panel setup">
        <h2>Follow a real garden</h2>
        <p>Uses the real weather where you live: what already happened, the next 16 days, then a typical year.</p>
        <PlaceSearch onPick={go} />
        {garden.startedOn && (
          <>
            <label htmlFor="started">Planting day</label>
            <input
              id="started" type="date" min={earliest} max={inAYear} value={garden.startedOn}
              onChange={(e) => e.target.value && updateGarden({ startedOn: e.target.value })}
            />
            <p>{note ?? <>Weather from Open-Meteo{fetched && `, updated ${new Date(fetched).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`}.</>}</p>
            <button type="button" className="quiet" onClick={() => updateGarden({ startedOn: null })}>Back to the demo summer</button>
          </>
        )}
      </div>
    </>
  )
}
