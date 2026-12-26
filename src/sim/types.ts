export type SpeciesId =
  | 'tomato' | 'pepper' | 'eggplant'
  | 'lettuce' | 'cabbage' | 'kale' | 'chard' | 'spinach' | 'celery' | 'broccoli' | 'cauliflower'
  | 'carrot' | 'beet' | 'radish' | 'onion' | 'garlic' | 'turnip' | 'potato' | 'sweetpotato'
  | 'beans' | 'peas' | 'cucumber' | 'corn'
  | 'basil' | 'mint' | 'parsley' | 'lavender'
  | 'squash' | 'zucchini' | 'watermelon' | 'melon' | 'strawberry' | 'blueberry'
  | 'sunflower' | 'marigold' | 'clover' | 'grass'
  | 'fern'

export interface Species {
  id: SpeciesId
  name: string
  /** Hours of direct sun a day below which growth slows. */
  sunMin: number
  /** Only for shade plants: hours of direct sun a day that scorch it. */
  sunMax?: number
  /** Average air temperature, C, outside which the crop suffers. */
  coldest: number
  hottest: number
  /** Crop coefficient at full size: water use compared with a lawn. */
  kcMid: number
  /** Metres. */
  rootDepth: number
  /** Share of the stored water it can use up before it goes thirsty. */
  dryLimit: number
  /** Days from planting to a full canopy in good conditions. */
  canopyDays: number
  maxHeight: number
  maxRadius: number
}

/** Types nobody would mistake for each other in a bed. */
export type PlantType = 'lettuce-cos' | 'lettuce-red' | 'lettuce-frilly' | 'lettuce-head' | 'cabbage-red'

/** Metres. +x is east, +z is south, matching the 3D scene. */
export interface Position {
  x: number
  z: number
}

export interface PlantSpec extends Position {
  id: string
  species: SpeciesId
  /** What it really is, when it borrows another plant's character: "Zinnia", or "Cos lettuce". */
  called?: string
  /** A type with a model of its own. It only changes how the plant looks. */
  type?: PlantType
  /** The scan guessed it, was not sure, and nobody put it right. */
  unsure?: boolean
  /** How grown it already is when the season starts. A seedling if missing. */
  startSize?: number
  /** Measured in a photo: how tall and how broad it is, where 1 is usual for its kind at that size. */
  tall?: number
  wide?: number
}

/** How the things around a plant change its week. 1 means no difference, except `warm`, which is degrees C. */
export interface Shelter {
  evaporation: number
  light: number
  wind: number
  hail: number
  warm: number
  /** Share of the extra water a pipe carries off each day. */
  drains: number
}

export interface PlantState extends PlantSpec {
  shelter?: Shelter
  /** 0 = seedling, 1 = full size. */
  size: number
  /** 0 = dead, 1 = thriving. */
  health: number
  /** Litres held around the roots. Above `soilCapacity` the soil is waterlogged. */
  soil: number
  alive: boolean
  sunHours: number
  /** Share of the water it wanted this week that it could not get. */
  waterStress: number
  /** Litres it would have used this week with unlimited water. */
  thirst: number
  /** Share of the week its roots could breathe. */
  air: number
  /** Litres that sank below its roots this week. */
  drained: number
}

export interface WeatherWeek {
  dayOfYear: number
  /** Average of the daily highs, C. */
  tMax: number
  /** Average temperature, C. */
  tMean: number
  /** Reference evapotranspiration, mm per day. */
  et0: number
  /** Rain, mm per week. */
  rain: number
  /** Share of sunlight that gets through. 1 if missing. */
  clear?: number
  /** The ground below is full, so water drains slowly. */
  soaked?: boolean
  /** 0 to 1. Tall plants take the worst of it. */
  wind?: number
  /** 0 to 1. Shreds leaves. */
  hail?: number
}

export type TroubleKind = 'drought' | 'flood' | 'heat' | 'cold' | 'smoke' | 'wind' | 'hail'

export interface Trouble {
  kind: TroubleKind
  /** Weeks since planting. Sevenths are days. */
  fromWeek: number
  weeks: number
  /** 0 to 1. */
  strength: number
}

/** Water someone pours by hand on one spot, all at once. */
export interface Pour extends Position {
  week: number
  litres: number
}

export type SprinklerKind = 'rotor' | 'spray' | 'hose' | 'olla'

export interface Sprinkler extends Position {
  id: string
  kind: SprinklerKind
  /** Metres it throws, or half the length of a hose. */
  reach: number
  /** Radians. Only a hose has a direction. */
  turn?: number
  /** Litres a week when you run it yourself. */
  litres: number
}

/** Who opens the taps, and what they are connected to. */
export interface Watering {
  /** auto: the plants settle it between them. manual: you set every tap. */
  control: 'auto' | 'manual'
  /** You carry a can round, so each plant can have its own amount. Without it a plant only gets what a sprinkler throws. */
  byHand: boolean
  sprinklers: Sprinkler[]
  /** Litres a week from the can for each plant, when you decide. An equal share until you change it. */
  cans: Record<string, number>
}

export type ThingKind = 'mulch' | 'drain' | 'shade' | 'cover' | 'windbreak' | 'barrel' | 'gnome' | 'lamp' | 'stones' | 'bath'

/** Something put in the garden that is not a plant. */
export interface Thing extends Position {
  id: string
  kind: ThingKind
}

export interface GardenConfig {
  latitude: number
  /** What actually happens. */
  weather: WeatherWeek[]
  /** What a typical summer looks like. Plants plan with this, never with the real future. */
  typical: WeatherWeek[]
  /** Water available to the whole garden, litres per week. */
  weeklyWater: number
  /** Plants get no warning of these. */
  troubles?: Trouble[]
  /** Hand watering. It comes out of the same weekly supply. */
  pours?: Pour[]
  /** Every plant watered on its own if missing. */
  watering?: Watering
  things?: Thing[]
}

/**
 * How the hose is run.
 * equal: the same litres for every plant.
 * bySize: more for bigger plants.
 * best: whichever of those two looks better this week.
 * bids: every plant says what each extra litre would do for it, and the water goes where it helps most.
 * brain: every plant asks its trained network, and one price per litre settles it.
 * manual: exactly what the person set.
 */
export type Hose = 'equal' | 'bySize' | 'best' | 'bids' | 'brain' | 'manual' | 'rehearsed'

export interface Plan {
  hose: Hose
  /** Plants may trade planting spots before the season. */
  swaps: boolean
}

/** Two plants trade planting spots before the season starts. Gains are in average season health. */
export interface Swap {
  a: string
  b: string
  gainA: number
  gainB: number
  /** What it does for the whole garden, summed over plants. */
  gainAll: number
}

/** A plant's case for water: its expected health over the next six weeks. */
export interface Bid {
  withNone: number
  withShare: number
  withPlan: number
}

/** Water one plant gave up, compared with an equal split, and who got it. */
export interface Flow {
  from: string
  to: string
  litres: number
}

/** Where one week's water went. */
export interface WaterSplit {
  /** Litres that reached each plant from the can and the sprinklers, spread over the week. */
  litres: Record<string, number>
  /** Hand-poured water that reached each plant's roots, all on the first day. */
  poured: Record<string, number>
  /** Poured or sprinkled water that landed where no roots are. */
  missed: number
  /** Spray that dried up or blew away before it landed. */
  lost: number
  /** Litres each sprinkler let out. */
  runs: Record<string, number>
  /** Litres carried to each plant with a can. */
  cans: Record<string, number>
  /** Water nobody could make good use of. */
  saved: number
}

export interface WeekResult extends WaterSplit {
  week: number
  /** The plants at the end of the week. */
  plants: PlantState[]
  /** What an equal split would have given each living plant. */
  share: number
  bids: Record<string, Bid>
  flows: Flow[]
  waterUsed: number
  /** Litres there were to use, with help from the rain barrels. */
  supply: number
  /** Litres left in the rain barrels. */
  barrel: number
}

export interface Season {
  /** Where everyone ended up after the planting-day swaps. */
  layout: PlantSpec[]
  swaps: Swap[]
  weeks: WeekResult[]
}
