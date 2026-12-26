import { useFrame } from '@react-three/fiber'
import { Vector3, type Object3D } from 'three'

/** 3D points that a piece of HTML should follow. Both sides register under the same id. */
export interface LabelBoard {
  points: Map<string, Object3D>
  tags: Map<string, HTMLElement>
}
export const newBoard = (): LabelBoard => ({ points: new Map(), tags: new Map() })

export const pin = <T,>(map: Map<string, T>, id: string) => (node: T | null) => {
  if (!node) return
  map.set(id, node)
  return () => { if (map.get(id) === node) map.delete(id) }
}

const at = new Vector3()

/** The plant under the pointer always shows its name. */
export const hot = { id: '' }

type Box = { x: number; y: number; w: number; h: number }
const clash = (a: Box, b: Box) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 3 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 2

/**
 * Keeps every tag over its point. When two would overlap, the one with the higher data-rank keeps its place, the other
 * tries a little higher, and if that is taken too it shrinks to a dot until there is room.
 */
export function LabelMover({ board, top }: { board: LabelBoard; top: number }) {
  useFrame(({ camera, size }) => {
    const boxes = [...board.tags].flatMap(([id, tag]) => {
      const point = board.points.get(id)
      if (!point) { tag.style.visibility = 'hidden'; return [] }
      point.getWorldPosition(at).project(camera)
      const small = tag.dataset.tiny === 'true'
      const [w, h] = [tag.offsetWidth, tag.offsetHeight]
      return [{
        tag, depth: at.z, w, h, x: ((at.x + 1) / 2) * size.width, y: ((1 - at.y) / 2) * size.height,
        // A tag that is already showing gets to stay, so names don't flicker while the garden turns.
        rank: id === hot.id ? 9 : Number(tag.dataset.rank ?? 1) + (small ? 0 : 0.5),
      }]
    }).sort((a, b) => b.rank - a.rank || a.depth - b.depth)
    const placed: Box[] = []
    for (const b of boxes) {
      const y = Math.max(b.y - b.h / 2, top + b.h / 2)
      const spot = [0, 1, 2].map((up) => ({ x: b.x, y: y - up * (b.h + 3), w: b.w, h: b.h })).find((s) => s.y - s.h / 2 >= top - 1 && !placed.some((p) => clash(s, p)))
      if (spot) placed.push(spot)
      b.tag.dataset.tiny = String(!spot)
      b.tag.style.visibility = b.depth < 1 ? 'visible' : 'hidden'
      b.tag.style.transform = `translate(${b.x.toFixed(1)}px, ${(spot ? spot.y : y).toFixed(1)}px) translate(-50%, -50%)`
    }
  })
  return null
}
