import { Popover } from 'radix-ui'
import { CircleQuestionMark } from 'lucide-react'
import { TROUBLES } from '../sim/trouble.ts'
import type { Trouble } from '../sim/types.ts'

/** Reminds you that part of what you are looking at is made up, and which part. */
export function WhatIf({ place, troubles, onRemove }: { place: string; troubles: Trouble[]; onRemove: () => void }) {
  const kinds = [...new Set(troubles.map((t) => TROUBLES[t.kind].name.toLowerCase()))].join(', ').replace(/, ([^,]*)$/, ' and $1')
  return (
    <div className="what-if">
      <p>This is a what-if. {kinds[0].toUpperCase()}{kinds.slice(1)} added by you.</p>
      <Popover.Root>
        <Popover.Trigger className="icon" aria-label="What is real here?"><CircleQuestionMark size={18} /></Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className="panel edit explain" sideOffset={12} collisionPadding={16}>
            <h2>Which part is real?</h2>
            <dl>
              <div><dt>Real</dt><dd>The weather in {place}: the recorded weather up to today, then the forecast for the next 16 days.</dd></div>
              <div><dt>Typical</dt><dd>Past 16 days nobody knows, so it’s the average of the last five years there.</dd></div>
              <div><dt>Made up by you</dt><dd>The coloured strips on the timeline: {kinds}. They’re there to test the garden, not to predict anything.</dd></div>
            </dl>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <button type="button" className="button" onClick={onRemove}>Real weather only</button>
    </div>
  )
}
