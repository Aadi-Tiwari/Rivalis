/** The sprout lives in index.html, so it is on screen before any of our code is. */
interface Grow {
  /** The page is drawn. The sprout finishes growing, then gets out of the way. */
  done: () => void
  /** Covers the page again while the next one loads. */
  start: (text: string) => void
}
declare global { interface Window { grow: Grow } }

export const grow = window.grow
