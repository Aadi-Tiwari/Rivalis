import { expect, test } from 'vitest'
import { winner } from './winner.ts'

const way = (id: string, harvest: number, food: number, water: number) => ({ id, harvest, food, water })

test('a bigger harvest does not win when it brings in clearly less food', () => {
  expect(winner([way('plants', 55, 3.1, 214), way('same', 46, 4.8, 233)])).toBeNull()
})
test('a bigger harvest wins when the food is about the same', () => {
  expect(winner([way('plants', 60, 4.7, 142), way('same', 46, 4.8, 233)])).toBe('plants')
})
test('the same harvest wins only on clearly less water', () => {
  expect(winner([way('plants', 80, 8, 150), way('same', 80, 8, 200)])).toBe('plants')
  expect(winner([way('plants', 80, 8, 190), way('same', 80, 8, 200)])).toBeNull()
})
test('nobody wins an empty harvest', () => {
  expect(winner([way('plants', 0, 0, 10), way('same', 0, 0, 200)])).toBeNull()
})
