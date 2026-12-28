import { useEffect, useRef } from 'react'
import { ESTIMATED, SPECIES } from './sim/species.ts'

const FAO = ['FAO Irrigation and Drainage Paper 56', 'https://www.fao.org/4/x0490e/x0490e00.htm'] as const
const FAO_YIELD = ['FAO Paper 56, Table 24', 'https://www.fao.org/4/x0490e/x0490e0e.htm'] as const
const UC = ['UC Cooperative Extension, Vegetable Characteristics', 'https://projects.sare.org/wp-content/uploads/944820osa-43c-vegetable-characteristics.pdf'] as const
const IOWA = ['Iowa State University Extension', 'https://yardandgarden.extension.iastate.edu/faq/which-vegetables-will-grow-partial-shade'] as const
const MSU = ['Michigan State University Extension, Table 4', 'https://www.canr.msu.edu/uploads/files/Table%204.pdf'] as const
const RUTGERS = ['Rutgers Cooperative Extension, FS129', 'https://extension.rutgers.edu/fs129'] as const
const NCSU = ['NC State Extension, Gardener Handbook', 'https://content.ces.ncsu.edu/extension-gardener-handbook/14-small-fruits'] as const
const METEO = ['Open-Meteo, CC BY 4.0', 'https://open-meteo.com/'] as const

const PUBLISHED = [
  ['How much each crop drinks, and how dry it can get', FAO], ['How much harvest a crop loses when it is short of water', FAO_YIELD], ['The temperatures each crop can take', UC], ['Hours of sun', IOWA], ['Kilos of food from a row of each vegetable', MSU], ['How many plants fit in that row', RUTGERS], ['Kilos of berries', NCSU], ['Past weather and the forecast', METEO],
] as const
const GUESSED = [
  'What shade, heat and cold cost a plant, and how fast it recovers. What thirst costs is fitted to the FAO’s figures.',
  'How many kilos your garden brings in. We take a usual harvest per plant and scale it by how big and healthy each one gets. Real harvests vary a lot.',
  'How much damage a gale or a hailstorm does',
  'How quickly a drain pipe empties soaked soil',
  'How far a sprinkler throws, and how many litres it lets out in an hour. Yours will differ, so check with a cup.',
  `Some figures for ${ESTIMATED.map((s) => SPECIES[s].name.toLowerCase()).join(', ').replace(/, ([^,]+)$/, ' and $1')}`,
  'The plant finder. Its first guess is right on about 9 in 10 close-up photos, or 7 in 10 on a device without a fast graphics card, and less often in a crowded bed, so check what it finds.',
  'How big your plants are. In the photo it is usually within a fifth, but the bed’s real size is a guess until you type it in.',
  'The network has only ever lived in our simulation. Nobody has watered a real garden with it yet.',
]

/** Where the numbers come from and which ones are ours. Closed until somebody asks. */
export function Sources() {
  const box = useRef<HTMLDetailsElement>(null)
  // The garden's menu links here. The page goes to its top first, so this waits for that.
  useEffect(() => {
    const show = () => {
      if (location.hash !== '#limits' || !box.current) return
      box.current.open = true
      setTimeout(() => box.current?.scrollIntoView({ block: 'start', behavior: 'instant' }), 60)
    }
    show()
    addEventListener('hashchange', show)
    return () => removeEventListener('hashchange', show)
  }, [])
  return (
    <details id="limits" ref={box}>
      <summary>Where our numbers come from</summary>
      <div className="columns-2">
        <div>
          <h3>Published numbers</h3>
          <ul>{PUBLISHED.map(([what, [who, href]]) => <li key={what}>{what}<a href={href}>{who}</a></li>)}</ul>
        </div>
        <div>
          <h3>Our own estimates</h3>
          <ul>{GUESSED.map((g) => <li key={g}>{g}</li>)}</ul>
        </div>
      </div>
      <p>
        The bed in the scan picture was photographed by <a href="https://commons.wikimedia.org/wiki/File:Raised_bed_(30827889786).jpg">Brooke Edmunds, Oregon State University</a> (CC BY-SA 2.0).
        The bigger plant finder is Pl@ntNet’s <a href="https://zenodo.org/records/10848263">PlantCLEF 2024 model</a> (CC BY 4.0), trained further on our plants.
      </p>
    </details>
  )
}
