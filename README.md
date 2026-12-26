# Rivalis

In Latin, a *rivalis* was someone who shared the same stream as you. That is where the word rival comes from, and it is what plants in a bed are to each other.

Every plant in the garden is an agent with its own copy of a neural network we trained. The plants work out who is short of water or sun and who is in whose way, share out the water, and tell you what to do next.

Made for CrackleHacks 2026 (theme: Plants).

## Run it

```
npm install
npm run dev
```

The plants' network, the plant finder and the plants' voices all run in the browser. After loading, only live weather, the city search and signing in need the internet. With no connection a scanned garden uses the last weather it saved, or Sacramento's usual weather, and says so.

The voice model is about a gigabyte, so it is not in this folder. Put it in `voices/packed`. Without it the app downloads the untrained Qwen3 1.7B from Hugging Face the first time you talk to a plant.

## What it does

- **Scan.** Take or upload a photo of a bed and mark its corners. A plant finder names what it sees and says when it isn't sure, and the app undoes the camera's perspective to work out where each plant really stands. Photos stay on your device. The two sample photos were taken in June, so they open in a summer with a drought. Your own photo starts today, with today's weather.
- **Look at everything.** Water, sun, shade, air, roots, heat, cold and wind, for every plant, every week. It also shows which neighbours take each other's sun or share the same soil.
- **Save plants that are going to die.** When the season would kill someone, the garden looks for a way out: a drain pipe in a flood, covers against hail, shade cloth in the heat, a rain barrel or a watering can in a drought, or a later planting day in the cold. It adds one fix at a time, plays the season with each, and checks the whole plan once more before it offers it with one button. More water is the last resort, never more than double, and never in a drought. When nothing works it says so.
- **Say what to do next.** Add a sprinkler, pour by hand, move a plant, hang shade cloth, spread straw. Every suggestion is played through the rest of the summer first, and only the ones that helped are shown, with how much.
- **Water like a real garden.** Sprinklers cover a circle and water everything inside it, including bare soil. A plant outside every circle gets nothing until you move one or bring a can.
- **What if.** Drop a drought, flood, heat wave, cold snap, smoke, wind or hail on any day, then drag it along the year or stretch it.
- **Say when.** The timeline covers a whole year. It names the day and hour each plant would die, and why. Water is worked out by the day and health by the week, so the hour is an estimate.
- **Run the water yourself.** Set the sprinklers and the cans by hand and compare your harvest with the plants' own choice. The score shows the harvest, how many plants get picked and the water used, because in a wet winter everyone harvests the same and only the water differs.
- **Follow a real garden.** Real weather at your place: what happened, the 16 day forecast, then a typical year.
- **Ask it anything.** Every plant answers in its own words, from its own numbers.
- **Keep it.** Sign in with an email and password to open the same garden on another device. Everything also works without an account.

## Does it work?

200 random gardens each, real Sacramento summers from 2020 to 2025, random seed 2027, which was not used for training or tuning. Harvest is size times health, averaged over plants. Both sides turn the water off in a week with 25 mm of rain.

**Watering plant by plant.** The simple rule is the better of "same for every plant" and "more for bigger plants".

| Trouble | Harvest, network | Harvest, simple | Water, network | Water, simple |
| --- | --- | --- | --- | --- |
| Drought | 75% | 57% | 655 L | 905 L |
| Flood | 77% | 70% | 743 L | 1000 L |
| Heat wave | 84% | 77% | 1020 L | 1285 L |
| Cold snap | 96% | 95% | 1016 L | 1290 L |
| Smoke | 96% | 95% | 986 L | 1290 L |
| Strong wind | 94% | 90% | 1026 L | 1290 L |
| Hail | 96% | 95% | 1019 L | 1290 L |

**Sprinklers.** 300 L a week over two beds. The simple rule is a timer that runs every sprinkler for the same number of minutes.

| Trouble | Harvest, network | Harvest, simple | Water, network | Water, simple |
| --- | --- | --- | --- | --- |
| Drought | 62% | 17% | 2996 L | 3752 L |
| Flood | 72% | 59% | 3271 L | 4160 L |
| Heat wave | 77% | 56% | 4482 L | 5360 L |
| Cold snap | 93% | 80% | 4463 L | 5360 L |
| Smoke | 94% | 85% | 4264 L | 5360 L |
| Strong wind | 85% | 54% | 4567 L | 5360 L |
| Hail | 91% | 74% | 4495 L | 5360 L |

Run them yourself with `node scripts/benchmark.ts 200 2027` and `node scripts/benchmark.ts 200 2027 "" 300`.

These are results from a simulation, not from real beds.

## The plant finder

An EfficientNet-B0 that already knew everyday pictures, trained further on 105,175 pictures to tell 327 kinds of plants apart. The photos are openly licensed, from iNaturalist and Wikimedia Commons. It was tested on 12,747 photos by 946 photographers whose photos it never trained on.

| | First guess right | Right one in the best three |
| --- | --- | --- |
| All 327 kinds | 70.9% | 83.6% |
| The 33 kinds the first version knew | 73.5% | 84.4% |
| The first version, on those 33 | 73.8% | 87.7% |

When it says it is at least 50% sure of a close-up, it is right 90% of the time.

Whole beds are harder. In 10 photos of real beds with 32 groups of plants it got 23 right, 2 close and 6 wrong, and missed 1. The app now splits lookalikes a little more than it did in that test. It is weak on spinach, on rows of young leaves, and on pairs like dill and cilantro. It shows its doubt, and every name can be changed with a tap.

`recogniser/` has the scripts, the list of kinds and the credits for the bed photos.

## The voices

Qwen3 1.7B, fine-tuned on conversations written by a larger open model on the same PC. Answers with a made-up number about the garden were thrown out before training. In a check of 80 answers about gardens it had not seen, all 46 that could be marked right or wrong were right, and none had a made-up number. On 20 general questions it got 17 right, and the untrained model 18. The scripts are in `voices/`.

## Where the numbers come from

- Water use, root depth and how dry each crop can get: FAO Irrigation and Drainage Paper 56, Tables 11, 12, 19 and 22
- Temperature limits: UC Cooperative Extension, Vegetable Characteristics
- Hours of sun: Iowa State University Extension
- Weather: [Open-Meteo](https://open-meteo.com/), CC BY 4.0. `scripts/sacramento-year.py` fetches the part of each demo year after the benchmarked season.

Our own estimates, not published figures: how fast a stressed plant loses health, how much damage a gale or hailstorm does, how far and how fast a sprinkler waters, how quickly a drain pipe empties the soil, and some values for kale, chard, basil, mint, strawberry and fern.

## Made with

React, Three.js, React Three Fiber, Vite, the Figtree font (SIL Open Font License). The plants are modelled in Blender with the scripts in `blender/`.

Every film and moving portrait is rendered in Blender from the same plant models, on a home PC. They are animation, not real footage. `blender/film.py` shoots the season and the weather, `blender/weather.py` describes each weather, and `blender/portraits.py` makes the 86 portraits. The two sample photos are by Acabashi (CC BY-SA 4.0) and Brooke Edmunds, Oregon State University (CC BY-SA 2.0), from Wikimedia Commons.
