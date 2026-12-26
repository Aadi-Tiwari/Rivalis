import { describe, expect, it } from 'vitest'
import { BEDS } from '../sim/beds.ts'
import { SAMPLE_GARDEN } from '../sim/sample.ts'
import { clearOf } from '../sim/things.ts'
import type { PlantState, SpeciesId, Thing } from '../sim/types.ts'
import { DEMO } from '../store.ts'
import { SAG, archAt, clearOver, sheltersOf, topOf, under } from './roofs.ts'

const plant = (species: SpeciesId, x: number, z: number) => ({ id: `${species}-${x}-${z}`, species, x, z, size: 1, alive: true }) as PlantState
const thing = (kind: Thing['kind'], x: number, z: number): Thing => ({ id: `${kind}-${x}-${z}`, kind, x, z })
const [back] = BEDS

describe('roofs that fit', () => {
  const row = [-1.2, -0.7, -0.2].map((x) => plant('tomato', x, back.z))

  it('makes one tunnel out of covers in a row, higher than the tallest plant under it', () => {
    const { tunnels } = sheltersOf(row.map((p) => thing('cover', p.x, p.z)), row, BEDS)
    expect(tunnels).toHaveLength(1)
    expect(tunnels[0].ids).toHaveLength(3)
    for (const p of row) expect(archAt(tunnels[0], p)).toBeGreaterThan(topOf(p))
  })

  it('stays low over lettuce, and inside the bed', () => {
    const low = [plant('lettuce', 1.5, back.z + 0.3)]
    const { tunnels: [t] } = sheltersOf([thing('cover', 1.5, back.z + 0.3)], low, BEDS)
    expect(t.high).toBeLessThan(0.9)
    expect(t.z1).toBeLessThan(back.z + back.depth / 2)
    expect(t.x1).toBeLessThan(back.x + back.width / 2)
  })

  it('keeps two beds apart', () => {
    expect(sheltersOf(BEDS.map((b) => thing('cover', 0, b.z)), [], BEDS).tunnels).toHaveLength(2)
  })

  it('hangs a sail over the plants and over a tunnel, with its posts outside the tunnel', () => {
    const { tunnels: [t], sails: [s] } = sheltersOf([...row.map((p) => thing('cover', p.x, p.z)), thing('shade', -0.7, back.z)], row, BEDS)
    expect(s.high - SAG).toBeGreaterThan(t.high)
    expect(s.z0).toBeLessThan(t.z0)
    expect(s.z1).toBeGreaterThan(t.z1)
  })

  it('leaves no plant in any garden poking out of a roof', () => {
    const plants = [...SAMPLE_GARDEN, ...DEMO.plants].map((p) => ({ ...p, size: 1, alive: true }) as PlantState)
    for (const kind of ['cover', 'shade'] as const) {
      const { tunnels, sails } = sheltersOf(plants.map((p) => thing(kind, p.x, p.z)), plants, BEDS)
      for (const p of plants) {
        for (const t of tunnels) if (under(t, p)) expect(archAt(t, p), p.id).toBeGreaterThan(topOf(p))
        for (const s of sails) if (under(s, p)) expect(s.high - SAG, p.id).toBeGreaterThan(topOf(p))
      }
    }
  })

  it('holds the watering can above whatever is there', () => {
    const shelters = sheltersOf([thing('cover', -0.7, back.z)], row, BEDS)
    expect(clearOver(shelters, row, -0.8, 0, back.z)).toBeGreaterThanOrEqual(shelters.tunnels[0].high)
    expect(clearOver({ tunnels: [], sails: [], walls: [] }, row, 1, 1.5, back.z)).toBe(0)
  })
})

describe('things and plants', () => {
  const stem = [{ x: 0, z: 0 }]
  it('puts a windbreak beside a plant, not through it', () => {
    const at = clearOf('windbreak', { x: 0.2, z: 0 }, stem)
    expect(at.x).toBe(0.2)
    expect(Math.abs(at.z)).toBeGreaterThanOrEqual(0.13)
    expect(Math.abs(at.z)).toBeLessThan(0.2)
  })
  it('puts a barrel next to a plant', () => {
    const at = clearOf('barrel', { x: 0.1, z: 0 }, stem)
    expect(Math.hypot(at.x, at.z)).toBeGreaterThan(0.3)
  })
  it('leaves everything else where it was put', () => {
    expect(clearOf('mulch', stem[0], stem)).toEqual(stem[0])
    expect(clearOf('barrel', { x: 1, z: 0 }, stem)).toEqual({ x: 1, z: 0 })
  })
})
