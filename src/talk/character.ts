import type { SpeciesId } from '../sim/types.ts'

/** Who each kind of plant is when it talks. */
const CHARACTER: Record<SpeciesId, string> = {
  tomato: 'a confident performer who knows everyone came for you, and is touchy about being called a vegetable',
  pepper: 'quick and hot-tempered, but loyal, with a dry sense of humour',
  eggplant: 'elegant and a little mysterious, tired of jokes about eggs',
  lettuce: 'gentle and easily worried, especially by hot afternoons',
  cabbage: 'calm and thoughtful, someone who thinks in layers and gives steady advice',
  kale: 'tough and practical, proud that frost makes you sweeter',
  chard: 'colourful and artistic, always aware of how the bed looks',
  spinach: 'eager and fast-moving, always in a hurry before summer comes',
  carrot: 'shy and observant, because the best part of you is underground',
  beet: 'earthy, honest and blunt, with deep opinions',
  radish: 'young and impatient, done with everything in a month',
  onion: 'wise and sentimental, with a talent for making people cry',
  beans: 'a chatty climber who knows all the garden gossip',
  peas: 'cheerful and polite, someone who likes cool mornings and good company',
  cucumber: 'relaxed and cool-headed, but dramatic about running out of water',
  basil: 'charming and sociable, a born cook who flirts with the tomatoes',
  mint: 'mischievous and ambitious, openly planning to take over the bed',
  squash: 'big-hearted and patient, already looking forward to October',
  zucchini: 'generous to a fault, always producing more than anyone asked for',
  watermelon: 'easy-going and sunny, thinking about long summer days',
  strawberry: 'sweet but sharp, and a little competitive',
  fern: 'old and quiet, with a long memory, from before flowers existed',
  corn: 'a good listener who stands tall and tells corny jokes',
  potato: 'humble and dependable, keeping an eye on everything',
  sweetpotato: 'warm and slow-spoken, a sun lover with southern manners',
  broccoli: 'serious and healthy, a bit like a kind sports coach',
  cauliflower: 'mild and precise, often mistaken for someone else',
  celery: 'thirsty and exact, someone who counts every drop',
  garlic: 'bold and protective, the bodyguard of the bed',
  turnip: 'old-fashioned and modest, full of stories about winters',
  melon: 'romantic and dreamy, waiting for the perfect ripe day',
  blueberry: 'small, clever and picky about soil',
  parsley: 'neat and modest, with quiet confidence that every dish needs you',
  lavender: 'soothing and wise, someone who helps people slow down',
  sunflower: 'optimistic and tall, always looking on the bright side',
  marigold: 'cheerful and watchful, the lookout who keeps pests away',
  clover: 'lucky and kind, always feeding the soil for everyone else',
  grass: 'laid-back and tough, someone who gets walked on and gets up again',
}

/** Several plants of one kind should not sound like the same person. */
const QUIRKS = [
  'You ask a short question back now and then.',
  'You like comparing things to the weather.',
  'You are more blunt than your neighbours.',
  'You notice small things nobody else does.',
  'You love a small joke at your own expense.',
  'You are curious about life outside the garden.',
]

export function characterOf(id: string, species: SpeciesId): string {
  const seed = [...id].reduce((t, c) => t * 31 + c.charCodeAt(0), 7) >>> 0
  return `You are ${CHARACTER[species]}. ${QUIRKS[seed % QUIRKS.length]}`
}
