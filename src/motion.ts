/** Honours "reduce motion", unless the page is opened with ?motion=full. */
export const MOTION =
  new URLSearchParams(location.search).get('motion') === 'full'
  || !matchMedia('(prefers-reduced-motion: reduce)').matches

if (MOTION) document.documentElement.dataset.motion = 'full'
