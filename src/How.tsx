import { useState } from 'react'

const STEPS = [
  ['photo', 'Take a photo', 'The app finds your plants and works out where each one stands. No garden? Open ours and play with that.'],
  ['garden', 'Every plant gets its own AI', 'It looks at its soil, its sun, its neighbours and the real weather where you live, and plays the coming months forward.'],
  ['todo', 'You get a short list of what to do', 'Who needs water, who is in danger and on which day, and what fixes it. Every job on the list was tried in the simulation first.'],
] as const

/** The whole project in three steps, with pictures of the real app. */
export function How() {
  const [at, setAt] = useState(0)
  return (
    <section className="how" id="how">
      <div className="inner">
        <div>
          <h2>How it works</h2>
          <ol>
            {STEPS.map(([id, title, text], i) => (
              <li key={id}><button type="button" aria-pressed={at === i} onClick={() => setAt(i)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setAt(i) }}><b>{i + 1}</b><span><strong>{title}</strong>{text}</span></button></li>
            ))}
          </ol>
        </div>
        <div className="how-shots">
          {STEPS.map(([id, title], i) => <img key={id} src={`/how/${id}.webp`} alt={`${title}, in the app`} data-on={at === i} width={1440} height={960} />)}
        </div>
      </div>
    </section>
  )
}
