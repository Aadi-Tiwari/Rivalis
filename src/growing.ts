/** The sprout lives in index.html, so it is on screen before any of our code is. */
interface Grow {
  /** The page is drawn. The sprout finishes growing, then gets out of the way. */
  done: () => void
  /** Covers the page again while the next one loads. */
  start: (text: string) => void
  /** Still covering the page. When it starts to lift, the window gets a `grown` event. */
  up: boolean
}
declare global { interface Window { grow: Grow } }

export const grow = window.grow
