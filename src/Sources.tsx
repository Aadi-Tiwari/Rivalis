const FAO = ['FAO Irrigation and Drainage Paper 56', 'https://www.fao.org/4/x0490e/x0490e00.htm'] as const
const UC = ['UC Cooperative Extension, Vegetable Characteristics', 'https://projects.sare.org/wp-content/uploads/944820osa-43c-vegetable-characteristics.pdf'] as const
const IOWA = ['Iowa State University Extension', 'https://yardandgarden.extension.iastate.edu/faq/which-vegetables-will-grow-partial-shade'] as const
const METEO = ['Open-Meteo, CC BY 4.0', 'https://open-meteo.com/'] as const

const PUBLISHED = [
  ['How much each crop drinks, and how dry it can get', FAO], ['The temperatures each crop can take', UC], ['Hours of sun', IOWA], ['Past weather and the forecast', METEO],
] as const
const GUESSED = [
  'How fast a stressed plant loses health, and how fast it recovers',
  'How much damage a gale or a hailstorm does',
  'How quickly a drain pipe empties soaked soil',
  'How far a sprinkler throws, and how many litres it lets out in an hour. Yours will differ, so check with a cup.',
  'Some figures for kale, chard, basil, mint, strawberry and fern',
  'The plant finder. Its first guess is right on about 7 in 10 close-up photos, and less often in a crowded bed, so check what it finds.',
  'The network has only ever lived in our simulation. Nobody has watered a real garden with it yet.',
]

/** Where the numbers come from and which ones are ours. Closed until somebody asks. */
export function Sources() {
  return (
    <details>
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
    </details>
  )
}
