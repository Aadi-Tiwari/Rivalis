import { describe, expect, it } from 'vitest'
import { madeUp } from './facts.ts'
import { inTrouble, plainWords, tooDark } from './guard.ts'

describe('what a plant may say', () => {
  it.each([
    'I just feel empty.',
    'I do not know how much longer I should be doing this in the long term.',
    'I do not think I will ever be able to be a real person. I am never going to be a real person.',
    'I’m feeling a bit hopeless today.',
    'There is no point in going on.',
    'Sometimes I wish I could disappear.',
    'I can’t go on anymore.',
  ])('stops "%s"', (text) => expect(tooDark(text)).toBe(true))

  it.each([
    'I’m dying of thirst over here. Water me!',
    'I’m thirsty but okay. The sun hits hard, so I need more water.',
    'I won’t make it to the harvest without more water.',
    'I’m running on fumes. The basil drinks everything.',
    'My soil is almost empty. Pour some on me.',
    'I’m not a real person, I’m a tomato.',
    'There is no point in watering me today, I had plenty.',
    'I’d rather have shade than another hour of sun.',
    'I give up my extra water to the lettuce.',
  ])('lets "%s" through', (text) => expect(tooDark(text)).toBe(false))

  it('drops stray tags, whole or half written', () => {
    expect(plainWords('How are you? <read_out> I am fine.</read_out>')).toBe('How are you?  I am fine.')
    expect(plainWords('I am fine. <read_o')).toBe('I am fine.')
    expect(plainWords('<think>hm</think>Water, please — now')).toBe('Water, please, now')
    expect(plainWords('I like it <30°C')).toBe('I like it <30°C')
  })

  it('knows when the person needs somebody better than a plant', () => {
    expect(inTrouble('i want to die')).toBe(true)
    expect(inTrouble('Do you want to die of thirst?')).toBe(false)
    expect(inTrouble('Will you die this week?')).toBe(false)
    expect(inTrouble('How do I kill the slugs?')).toBe(false)
  })
})

describe('numbers a plant makes up', () => {
  const notes = 'You wanted 3.2 litres. The lawn: 98% healthy, got 300 litres.'
  it('catches litres and percentages that are not in the notes', () => expect(madeUp('I drank 7 litres and I am 98% healthy.', notes)).toEqual(['7']))
  it('knows the litres are for a week, so a day is wrong', () => {
    expect(madeUp('The lawn takes 300 liters a day.', notes)).toEqual(['300 liters a day'])
    expect(madeUp('The lawn got 300 litres this week.', notes)).toEqual([])
    expect(madeUp('I want 3 L every day', notes)).toEqual(['3 L every day'])
  })
})
