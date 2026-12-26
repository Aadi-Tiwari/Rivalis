import { CloudLightning, Droplets, Eye, Lightbulb, MousePointer2, ShowerHead, Sprout, type LucideIcon } from 'lucide-react'
import type { SpeciesId, SprinklerKind, ThingKind } from '../sim/types.ts'

/** What a click on the ground does right now. */
export type Tool =
  | { do: 'look' }
  | { do: 'plant'; species: SpeciesId }
  | { do: 'pour'; litres: number }
  | { do: 'sprinkler'; kind: SprinklerKind }
  | { do: 'thing'; kind: ThingKind }

export type DrawerName = 'plant' | 'water' | 'sprinklers' | 'things' | 'weather' | 'views'

export const RAIL: { id: DrawerName | 'look'; name: string; icon: LucideIcon; key: string }[] = [
  { id: 'look', name: 'Select', icon: MousePointer2, key: '1' },
  { id: 'plant', name: 'Plant', icon: Sprout, key: '2' },
  { id: 'water', name: 'Pour', icon: Droplets, key: '3' },
  { id: 'sprinklers', name: 'Sprinklers', icon: ShowerHead, key: '4' },
  { id: 'things', name: 'Things', icon: Lightbulb, key: '5' },
  { id: 'weather', name: 'Weather', icon: CloudLightning, key: '6' },
  { id: 'views', name: 'Views', icon: Eye, key: '7' },
]
