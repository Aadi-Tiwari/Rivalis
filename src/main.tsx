import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import './index.css'
import './garden.css'
import './landing.css'
import './scan/scan.css'
import { resume } from './account.ts'
import { stayConnected } from './connection.ts'
import { grow } from './growing.ts'
import { MOTION } from './motion.ts'

const pages = {
  '': () => import('./Landing.tsx'),
  '#scan': () => import('./scan/ScanPage.tsx'),
  '#garden': () => import('./GardenPage.tsx'),
}
const Landing = lazy(pages[''])
const ScanPage = lazy(pages['#scan'])
const GardenPage = lazy(pages['#garden'])
const here = () => (location.hash in pages ? location.hash : '') as keyof typeof pages

// The next page opens as a circle from wherever you clicked.
addEventListener('pointerdown', (e) => {
  document.documentElement.style.setProperty('--click-x', `${e.clientX}px`)
  document.documentElement.style.setProperty('--click-y', `${e.clientY}px`)
}, { passive: true })

function Pages() {
  const [page, setPage] = useState(here)
  useEffect(() => {
    const change = async () => {
      const next = here()
      await pages[next]()
      const show = () => { if (next !== '#scan') grow.start('Growing the garden…'); flushSync(() => setPage(next)); scrollTo(0, 0) }
      if (MOTION && document.startViewTransition) document.startViewTransition(show)
      else show()
    }
    addEventListener('hashchange', change)
    return () => removeEventListener('hashchange', change)
  }, [])
  return (
    <Suspense fallback={null}>
      {page === '#garden' ? <GardenPage /> : page === '#scan' ? <ScanPage /> : <Landing />}
    </Suspense>
  )
}

void resume()
stayConnected()
createRoot(document.getElementById('root')!).render(<StrictMode><Pages /></StrictMode>)
