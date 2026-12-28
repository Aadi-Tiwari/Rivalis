interface Score { harvest: number; /** Kilos. */ food: number; /** Litres a week. */ water: number }

/** Kilos this close count as the same. */
const CLOSE = 0.95

function beats(a: Score, b: Score) {
  if (a.harvest < b.harvest || a.food < b.food * CLOSE) return false
  return a.harvest > b.harvest || a.food * CLOSE > b.food || a.water < b.water * 0.9
}

/** Which way of watering wins, if one does. It may not trail in the harvest or in kilos, and has to lead in one or use clearly less water. */
export const winner = <T extends Score & { id: string }>(all: T[]): T['id'] | null =>
  all.find((a) => a.harvest > 0 && all.every((b) => a === b || beats(a, b)))?.id ?? null
