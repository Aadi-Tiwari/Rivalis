/**
 * Runs the scan page's own plant finder over photos of real beds and compares it with what a person saw in them.
 *
 * npm run dev, then open /recogniser/score.html. Add ?use=tune or ?use=test for half the photos, ?only=name for one,
 * ?open to leave the corners unmarked, ?apart=0.6 to try another value of a setting in namer.ts. The labels are in
 * beds/labels.json, and `python beds_photos.py test` fetches the photos. Choose settings on "tune" only.
 * osu-square-foot is the scan page's second sample, so people have looked at it while choosing settings: it is not a test.
 *
 * A group counts as right when most of its markers carry a kind the label allows as their first guess. Groups labelled
 * "unsure" or "other" are never scored as right or wrong, only for whether the finder admitted it did not know.
 *
 * `kinds` is wide, because the first version had one name for leek and onion and one for the whole cabbage family.
 * `exact` is what is really there: a leek called an onion is right by the first and wrong by the second.
 */
import { MAX_PLANTS } from '../src/sim/beds.ts'
import type { Kind } from '../src/scan/kinds.ts'
import type { Corners, Spot } from '../src/scan/perspective.ts'

interface Label { what: string; look: string; sure: 'sure' | 'likely' | 'unsure' | 'other'; kinds: string[]; exact?: string[]; areas: [number, number][][] }
interface Bed { name: string; use: 'tune' | 'test'; corners: [number, number][]; groups: Label[] }
interface Mark extends Spot { first: string; three: string[]; sure: boolean; group: string; name?: string }

const ask = new URLSearchParams(location.search)

async function look(photo: HTMLImageElement, bed: Bed): Promise<Mark[]> {
  const corners = bed.corners.map(([u, v]) => ({ u, v })) as Corners
  const { findPlants, SETTINGS } = await import('../src/scan/namer.ts')
  for (const key of Object.keys(SETTINGS) as (keyof typeof SETTINGS)[]) SETTINGS[key] = Number(ask.get(key) ?? SETTINGS[key])
  const { plants, groups } = await findPlants(photo, ask.has('open') ? null : corners, MAX_PLANTS, () => {})
  return plants.map((p) => {
    const g = groups[p.group]
    const plain = (x: Kind) => x.of ?? x.id
    return { ...p, first: plain(g.guesses[0]), three: g.guesses.map(plain), sure: g.sure, group: String(p.group), name: g.guesses[0].name }
  })
}

const within = ({ u, v }: Spot, area: [number, number][]) => {
  let inside = false
  area.forEach(([x, y], i) => {
    const [a, b] = area.at(i - 1)!
    if ((y > v) !== (b > v) && u < ((a - x) * (v - y)) / (b - y) + x) inside = !inside
  })
  return inside
}
const commonest = <T,>(list: T[]) => [...new Set(list)].sort((a, b) => list.filter((x) => x === b).length - list.filter((x) => x === a).length)[0]
const COLOUR: Record<string, string> = { right: '#1d7a32', close: '#b07800', wrong: '#b3261e', missed: '#555', admits: '#1d6f8a', bluffs: '#b3261e' }

const beds = (await (await fetch('./beds/labels.json')).json() as Bed[]).filter((b) => (!ask.has('use') || b.use === ask.get('use')) && (!ask.has('only') || b.name === ask.get('only')))
const total: Record<string, Record<string, number>> = {}
const add = (use: string, key: string, n = 1) => { (total[use] ??= {})[key] = (total[use][key] ?? 0) + n }
const report: unknown[] = []

for (const bed of beds) {
  const photo = new Image()
  photo.src = `./beds/photos/${bed.name}.jpg`
  await photo.decode()
  const began = performance.now()
  const marks = await look(photo, bed)
  const seconds = (performance.now() - began) / 1000
  const rows = bed.groups.map((g) => {
    const mine = marks.filter((m) => g.areas.some((a) => within(m, a)))
    const scored = g.sure === 'sure' || g.sure === 'likely'
    const first = commonest(mine.map((m) => m.first))
    const three = mine.find((m) => m.first === first)?.three ?? []
    const sure = mine.filter((m) => m.first === first).some((m) => m.sure)
    const how = !mine.length ? 'missed' : !scored ? (sure ? 'bluffs' : 'admits') : g.kinds.includes(first) ? 'right' : three.some((s) => g.kinds.includes(s)) ? 'close' : 'wrong'
    return { what: g.what, look: g.look, scored, how, sure, first, three, marks: mine.length, right: mine.filter((m) => g.kinds.includes(m.first)).length, group: commonest(mine.map((m) => m.group)) }
  })
  const truth = new Set(bed.groups.filter((g) => g.sure === 'sure' || g.sure === 'likely').map((g) => g.kinds[0]))
  const named = new Set(rows.filter((r) => r.how === 'right').map((r) => bed.groups[rows.indexOf(r)].kinds[0]))
  add(bed.use, 'kinds in the photos', truth.size)
  add(bed.use, 'kinds found', named.size)
  for (const r of rows) {
    if (r.scored) {
      add(bed.use, `groups ${r.how}`)
      if (r.how === 'wrong' || r.how === 'close') add(bed.use, r.sure ? 'mistakes made with confidence' : 'mistakes flagged as unsure')
      add(bed.use, 'markers right', r.right)
      add(bed.use, 'markers on labelled groups', r.marks)
    } else if (r.how !== 'missed') add(bed.use, `no agreed name: ${r.how}`)
  }
  bed.groups.forEach((g, i) => {
    if (!g.exact || g.sure === 'unsure') return
    add(bed.use, `exact name ${!rows[i].marks ? 'missed' : g.exact.includes(rows[i].first) ? 'right' : rows[i].three.some((s) => g.exact!.includes(s)) ? 'close' : 'wrong'}`)
  })
  // Two groups that look different to a person should not end up under one label.
  rows.forEach((a, i) => rows.slice(i + 1).forEach((b) => {
    if (a.look === b.look || !a.marks || !b.marks) return
    add(bed.use, 'different looking pairs')
    if (a.group !== b.group) add(bed.use, 'pairs told apart')
  }))
  // And one group that looks like one plant should not be cut into many.
  for (const g of bed.groups) {
    const mine = marks.filter((m) => g.areas.some((a) => within(m, a))).map((m) => m.group)
    if (mine.length > 1) add(bed.use, mine.filter((m) => m === commonest(mine)).length / mine.length < 0.6 ? 'groups cut up' : 'groups kept whole')
  }
  add(bed.use, 'looks found', new Set(marks.map((m) => m.group)).size)
  add(bed.use, 'markers', marks.length)
  add(bed.use, 'markers off every labelled plant', marks.filter((m) => !bed.groups.some((g) => g.areas.some((a) => within(m, a)))).length)
  add(bed.use, 'seconds', seconds)
  report.push({ name: bed.name, use: bed.use, seconds, rows })

  const figure = document.createElement('figure')
  figure.innerHTML = `<div class="shot"><img src="${photo.src}"><svg viewBox="0 0 1 1" preserveAspectRatio="none">${bed.groups.map((g, i) => g.areas.map((a) => `<polygon points="${a.join(' ')}" fill="none" stroke="${COLOUR[rows[i].how]}" stroke-width="3" vector-effect="non-scaling-stroke"/>`).join('')).join('')}</svg>${marks.map((m) => `<b style="left:${m.u * 100}%;top:${m.v * 100}%;background:hsl(${(Number(m.group) || m.group.length * 7) * 67} 70% 32%)">${m.group} ${m.name ?? m.first}${m.sure ? '' : '?'}</b>`).join('')}</div>
    <figcaption><strong>${bed.name}</strong> (${bed.use}), ${marks.length} markers, ${seconds.toFixed(1)} s<table>${rows.map((r) => `<tr><td style="color:${COLOUR[r.how]}"><strong>${r.how}</strong></td><td>${r.what}</td><td>${r.three.join(', ')}</td></tr>`).join('')}</table></figcaption>`
  document.getElementById('shots')!.append(figure)
}

const lines = Object.entries(total).map(([use, t]) => `${use}\n${Object.entries(t).map(([k, n]) => `  ${k}: ${Number(n.toFixed(1))}`).join('\n')}`)
document.getElementById('sum')!.textContent = lines.join('\n\n')
Object.assign(window, { report: { total, report } })
