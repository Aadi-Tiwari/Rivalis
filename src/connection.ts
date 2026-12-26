const EVERY = 8000

/**
 * On some networks a connection to our host dies after about 15 quiet seconds without anybody being told. The browser then
 * waits ten seconds before it opens a new one. A tiny request now and then keeps it open, so the next page never waits.
 */
export function stayConnected() {
  if (location.hostname === 'localhost') return
  setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) fetch('/logo.svg', { method: 'HEAD', cache: 'no-store' }).catch(() => {})
  }, EVERY)
}
