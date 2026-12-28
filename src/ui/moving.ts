import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { MOTION } from '../motion.ts'

/** A number that runs to its new value instead of jumping. */
export function useCount(value: number, ms = 700): number {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    if (!MOTION) return
    const start = performance.now()
    const first = from.current
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / ms) // a frame can carry a time from just before the start
      from.current = first + (value - first) * (1 - (1 - t) ** 3)
      setShown(from.current)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, ms])
  return MOTION ? shown : value
}

/** Rows glide to their new place when their order changes. Give each child a data-key. */
export function useReorder(list: RefObject<HTMLElement | null>, order: string) {
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    if (!list.current) return
    const next = new Map<string, number>()
    for (const row of list.current.querySelectorAll<HTMLElement>('[data-key]')) {
      const key = row.dataset.key!
      next.set(key, row.offsetTop)
      const moved = (tops.current.get(key) ?? row.offsetTop) - row.offsetTop
      if (moved && MOTION) {
        row.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.25,.9,.3,1)' })
      }
    }
    tops.current = next
  }, [list, order])
}

/** True once the element has come into view. */
export function useSeen(ref: RefObject<Element | null>, margin = '-15%'): boolean {
  const [seen, setSeen] = useState(!MOTION)
  useEffect(() => {
    if (!ref.current || seen) return
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) setSeen(true) }, { rootMargin: `0px 0px ${margin} 0px` })
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [ref, margin, seen])
  return seen
}

/** Plays a clip only while it is on screen. `wait` holds it back a little, so that dozens of them do not all start in the same frame. */
export function usePlayInView(ref: RefObject<HTMLVideoElement | null>, on = true, wait = 0) {
  useEffect(() => {
    const v = ref.current
    if (!v || !MOTION || !on) return
    let soon = 0
    const watch = new IntersectionObserver(([e]) => {
      clearTimeout(soon)
      if (e.isIntersecting) soon = window.setTimeout(() => { v.play().catch(() => {}) }, wait)
      else v.pause()
    })
    watch.observe(v)
    return () => { clearTimeout(soon); watch.disconnect(); v.pause() }
  }, [ref, on, wait])
}
