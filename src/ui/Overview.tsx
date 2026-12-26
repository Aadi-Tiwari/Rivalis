import { Tabs } from 'radix-ui'
import type { ReactNode } from 'react'
import type { PlantState, WeekResult } from '../sim/types.ts'
import { sunNeed, waterNeed } from '../story.ts'

const plantsOf = (n: number) => (n === 1 ? '1 plant' : `${n} plants`)

/** The state of the garden in a few words, counting every kind of need. */
function headline(plants: PlantState[]): string {
  const water = plants.map((p) => waterNeed(p).state)
  const sun = plants.map((p) => sunNeed(p).state)
  const count = (list: string[], state: string) => list.filter((s) => s === state).length
  const parts = [
    [count(water, 'short'), 'thirsty'], [count(water, 'much'), 'too wet'], [count(sun, 'short'), 'short of sun'], [count(sun, 'much'), 'getting burnt'],
  ].filter(([n]) => n) as [number, string][]
  if (parts.length) return `${plantsOf(parts[0][0])} ${parts[0][1]}${parts[1] ? `, ${parts[1][0]} ${parts[1][1]}` : ''}`
  const dead = count(water, 'dead')
  return dead ? `${plantsOf(dead)} died, the rest are fine` : 'Everyone has what they need'
}

/** The side panel when nothing is picked: what to do, and how everyone is. */
export function Overview({ result, date, planted, todo, everyone }: { result: WeekResult; date: string; planted?: string; todo: ReactNode; everyone: ReactNode }) {
  return (
    <aside className="panel side" aria-label="Your garden right now">
      <header>
        <h2>{headline(result.plants)}</h2>
        <p>{date}{planted && `, planted ${planted}`}</p>
      </header>
      <Tabs.Root className="overview" defaultValue="todo">
        <Tabs.List className="pick" aria-label="What to show">
          <Tabs.Trigger value="todo">To do</Tabs.Trigger>
          <Tabs.Trigger value="everyone">Plants</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="todo">{todo}</Tabs.Content>
        <Tabs.Content value="everyone">{everyone}</Tabs.Content>
      </Tabs.Root>
    </aside>
  )
}
