import type { WeekResult } from '../sim/types.ts'
import { litres, moodOf } from '../story.ts'
import type { Spot } from './perspective.ts'
import { useCamera } from './useCamera.ts'

interface Props {
  photo: string
  spots: Record<string, Spot>
  result: WeekResult
  names: Record<string, string>
  selected: string | null
  onSelect: (id: string) => void
}

/** The real garden, with every agent pinned to its plant. Works on the scanned photo or a live camera. */
export function CameraView({ photo, spots, result, names, selected, onSelect }: Props) {
  const camera = useCamera()
  return (
    <div className="real">
      <div className="stage">
        <img src={photo} alt="Your garden" />
        {camera.on && <video ref={camera.video} autoPlay muted playsInline />}
        {result.plants.filter((p) => spots[p.id]).map((p) => (
          <button
            key={p.id} type="button" className="tag" data-mood={moodOf(p)} aria-pressed={p.id === selected}
            style={{ left: `${spots[p.id].u * 100}%`, top: `${spots[p.id].v * 100}%` }} onClick={() => onSelect(p.id)}
          >
            <span>{names[p.id]}</span>
            <b>{litres((result.litres[p.id] ?? 0) + (result.poured[p.id] ?? 0))}</b>
          </button>
        ))}
      </div>
      <p>
        <button type="button" onClick={camera.on ? camera.stop : camera.start}>{camera.on ? 'Back to the photo' : 'Use live camera'}</button>
        {camera.problem || (camera.on ? 'Line the camera up with your scan. Nothing is recorded or sent.' : 'Litres to pour this week, on the real plants.')}
      </p>
    </div>
  )
}
