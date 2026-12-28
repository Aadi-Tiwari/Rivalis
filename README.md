# Rivalis

In Latin, a *rivalis* was someone who shared the same stream as you. That is where the word rival comes from, and it is what plants in a bed are to each other.

Every plant in the garden is an agent with its own copy of a neural network we trained. The plants work out who is short of water or sun and who is in whose way, share out the water, and tell you what to do next.

Made for CrackleHacks 2026 (theme: Plants).

## Run it

```
npm install
npm run dev
```

The plants' network, the plant finder and the plants' voices all run in the browser, and nothing you do is sent to a server unless you sign in to keep a garden. Run from this folder, only live weather, the city search and signing in need the internet. On a hosted copy each part, like the plant finder or a film, is downloaded the first time you open it. With no connection a scanned garden uses the last weather it saved, or Sacramento's usual weather, and says so.

The voice model is about a gigabyte, so it is not in this folder. Put it in `voices/packed`. Without it the app downloads the same model from [Hugging Face](https://huggingface.co/NotAT7600/rivalis-plant-voice) the first time you talk to a plant.

## What it does

- **Scan.** Take or upload a photo of a bed and mark its corners. A plant finder names what it sees and says when it isn't sure, and the app undoes the camera's perspective to work out where each plant really stands, how wide it is and how tall. The garden grows from those sizes. Photos stay on your device. The two sample photos were taken in June, so they open in a summer with a hard drought, with about half the usual water. Your own photo starts today, with today's weather.
- **Look at everything.** Water, sun, shade, air, roots, heat, cold and wind, for every plant, every week. It also shows which neighbours take each other's sun or share the same soil.
- **Save plants that are going to die.** When the season would kill someone, the garden looks for a way out: a drain pipe in a flood, covers against hail, shade cloth in the heat, a rain barrel or a watering can in a drought, or a later planting day in the cold. It adds one fix at a time, plays the season with each, and checks the whole plan once more before it offers it with one button. More water is the last resort, never more than double. In a drought it is never suggested. When nothing works it says so. After you press Save it goes back to just before the first plant died and plays the same days again, with a switch between the season without the change and the one with it.
- **Real amounts.** Harvests are also shown in kilos of food and water in watering cans of 10 litres. The kilos are a usual home harvest per plant, worked out from two university tables, times how big and healthy each plant gets.
- **Say what to do next.** Add a sprinkler, pour by hand, move a plant, hang shade cloth, spread straw. Every job on the to-do list is played through the rest of the summer first, and only the ones that helped are shown, with how much.
- **Water like a real garden.** Sprinklers cover a circle and water everything inside it, including bare soil. A plant outside every circle gets nothing until you move one or bring a can.
- **What if.** Drop a drought, flood, heat wave, cold snap, smoke, wind or hail on any day, then drag it along the year or stretch it.
- **Say when.** The timeline covers a whole year. It names the day and hour each plant would die, and why. Water is worked out by the day and health by the week, so the hour is an estimate.
- **Run the water yourself.** Set the sprinklers and the cans by hand and compare your harvest with the plants' own choice. The score shows the harvest, how many plants get picked and the water used, because in a wet winter everyone harvests the same and only the water differs.
- **Follow a real garden.** Real weather at your place: what happened, the 16 day forecast, then a typical year.
- **Ask it anything.** Every plant answers in its own words, from its own numbers. This needs a browser that can use the graphics card (WebGPU).
- **Keep it.** Sign in with an email and password to open the same garden on another device. Everything also works without an account.

## Does it work?

200 random gardens each, real Sacramento summers from 2020 to 2025, random seed 2028, which was not used for training or tuning. Food is kilos from an average garden. Harvest is size times health, averaged over plants, so a lettuce counts as much as a zucchini. The gardens draw from 22 of the 38 kinds. Both sides turn the water off in a week with 25 mm of rain.

**Sprinklers.** 300 L a week over two beds. The simple rule is a timer that runs every sprinkler for the same number of minutes. Over all seven troubles that is 32% more food, a 30% bigger harvest and 30% less water.

| Trouble | Food, network | Food, simple | Harvest, network | Harvest, simple | Water, network | Water, simple |
| --- | --- | --- | --- | --- | --- | --- |
| Drought | 3.8 kg | 1.6 kg | 47% | 19% | 2456 L | 3780 L |
| Flood | 6.3 kg | 5.5 kg | 45% | 39% | 2457 L | 4152 L |
| Heat wave | 6.4 kg | 4.7 kg | 65% | 51% | 3828 L | 5352 L |
| Cold snap | 6.7 kg | 5.3 kg | 76% | 62% | 3906 L | 5352 L |
| Smoke | 7.0 kg | 5.9 kg | 77% | 66% | 3715 L | 5352 L |
| Strong wind | 6.0 kg | 4.2 kg | 67% | 50% | 3970 L | 5352 L |
| Hail | 6.7 kg | 5.2 kg | 74% | 61% | 3877 L | 5352 L |

**Watering plant by plant.** The simple rule is the better of "same for every plant" and "more for bigger plants". Over all seven troubles that is 12% more food, a 6% bigger harvest and 30% less water.

| Trouble | Food, network | Food, simple | Harvest, network | Harvest, simple | Water, network | Water, simple |
| --- | --- | --- | --- | --- | --- | --- |
| Drought | 3.5 kg | 2.0 kg | 51% | 47% | 526 L | 820 L |
| Flood | 6.5 kg | 6.2 kg | 48% | 42% | 561 L | 885 L |
| Heat wave | 6.3 kg | 5.7 kg | 67% | 64% | 839 L | 1159 L |
| Cold snap | 6.8 kg | 6.2 kg | 78% | 75% | 840 L | 1162 L |
| Smoke | 7.1 kg | 6.6 kg | 79% | 77% | 801 L | 1162 L |
| Strong wind | 6.0 kg | 5.5 kg | 72% | 68% | 856 L | 1162 L |
| Hail | 6.7 kg | 6.1 kg | 76% | 73% | 837 L | 1162 L |

Run them yourself with `node scripts/benchmark.ts 200 2028` and `node scripts/benchmark.ts 200 2028 "" 300`.

These are results from a simulation, not from real beds.

**What we could check against the real world.** Two things.

How much a plant drinks. `node scripts/check-water.ts` grows a tomato with all the water it wants through the same six summers. It takes 21.2 inches a season (19.0 to 22.8) and 0.33 inches a day at its peak, near the low end of what was measured. The University of California [measured](https://ipm.ucanr.edu/PMG/r783900811.html) 21 to 30 inches a season in tomato fields in California, and 0.30 to 0.35 a day. The figures for the 30 crops the FAO paper lists are the FAO's own, and a test compares every one.

How much harvest thirst costs. The FAO gives a [measured factor](https://www.fao.org/4/x0490e/x0490e0e.htm) for each crop: how much harvest it loses when it gets less water than it wants. Our first growth rule failed this check badly. Plants lost almost nothing until water was down by a third, then died. We fitted a new rule on five crops (beans, cabbage, onion, pepper and watermelon) and checked it on five others (corn, peas, potato, sunflower and tomato). It is typically 3.9 points of harvest off on the first five and 6.4 on the others, and it gets worse past half the water, where our plants suffer more than the FAO's straight line says. `node scripts/check-harvest.ts` prints every crop.

## The plant finder

Two networks work together, both in the browser, so photos never leave the device.

- A small one finds the plants. An EfficientNet-B0 that already knew everyday pictures, trained further on 105,175 openly licensed photos from iNaturalist and Wikimedia Commons, with a bigger network as its teacher.
- A big one names them. It is Pl@ntNet's [PlantCLEF 2024 model](https://zenodo.org/records/10848263) (a DINOv2 ViT-B/14, CC BY 4.0), trained further on our kinds and packed from 349 MB to 71 MB. It needs a graphics card the browser can use. Without one, or on a phone that is saving data, the small one names them too.

Tested on 12,773 photos of 329 kinds, by photographers whose photos we never trained on:

| | First guess right | Right one in the best three |
| --- | --- | --- |
| The big network, as the app runs it | 87.3% | 94.0% |
| The small network | 73.8% | 86.0% |
| The first version of the app | 70.9% | 83.6% |

The first version took its own exam: 12,747 photos of 328 kinds.

When it says it is at least 50% sure of a close-up, it is right 95% of the time (the small one 89%). Pl@ntNet's own training photos are not listed one by one, so it may have seen some of these before. The photos of beds below are the cleaner test.

Whole beds are harder. In 10 photos of real beds with 32 groups of plants it got 26 right, 3 close and 1 wrong, and missed 2. The first version got 24 right, 3 close and 4 wrong, and missed 1. It is weak on leeks, which it takes for lettuce or chard, and on small plants that hide between bigger ones. It shows its doubt, and every name can be changed with a tap.

**Sizes.** We marked the outlines of 20 plants in two photos the method was not adjusted to. It found 19. The width was typically 11% off and the height 15% off, and 17 of the 19 widths were within a quarter. That is their size in the photo. Real centimetres also depend on how big the bed is: the app assumes a phone held at chest height until you type in the bed's width.

`recogniser/` has the scripts, the list of kinds and the credits for the bed photos.

## The voices

Qwen3 1.7B, fine-tuned on conversations written by a larger open model on the same PC. Answers with a made-up number about the garden were thrown out before training. In a check of 80 answers about gardens it had not seen, all 46 that could be marked right or wrong were right, and none had a made-up number. On 20 general questions it got 17 right, and the untrained model 18. That test ran before the model was packed to 4 bits for the browser. The packed model is on [Hugging Face](https://huggingface.co/NotAT7600/rivalis-plant-voice), and a hosted copy downloads it from there. The app checks every answer before you see it: made-up numbers and gloomy talk are asked again, and if that fails the plant says one plain sentence instead. The scripts are in `voices/`.

## Where the numbers come from

- Water use, root depth and how dry each crop can get: FAO Irrigation and Drainage Paper 56, Tables 11, 12, 19 and 22
- How much harvest a thirsty crop loses: the same paper, Table 24
- Temperature limits: UC Cooperative Extension, Vegetable Characteristics
- Hours of sun: Iowa State University Extension
- Weather: [Open-Meteo](https://open-meteo.com/), CC BY 4.0. `scripts/sacramento-year.py` fetches the part of each demo year after the benchmarked season.

Our own estimates, not published figures: what shade, heat and cold cost a plant and how fast it recovers (what thirst costs is fitted to the FAO's figures), how much damage a gale or hailstorm does, how far and how fast a sprinkler waters, how quickly a drain pipe empties the soil, and some values for the plants listed as `ESTIMATED` in `src/sim/species.ts`.

## Made with

React, Three.js, React Three Fiber, GSAP, Vite, the Figtree font (SIL Open Font License). The plants are modelled in Blender with the scripts in `blender/`.

Every film and moving portrait is rendered in Blender from the same plant models, on a home PC. They are animation, not real footage. `blender/film.py` shoots the season and the weather, `blender/weather.py` describes each weather, and `blender/portraits.py` makes the 86 portraits. The two sample photos are by Acabashi (CC BY-SA 4.0) and Brooke Edmunds, Oregon State University (CC BY-SA 2.0), from Wikimedia Commons.
