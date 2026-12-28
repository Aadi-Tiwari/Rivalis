import { useSyncExternalStore } from 'react'

/** A phone held sideways has room beside the garden and none above or below it. The styles ask the same question in garden.css. */
const SIDEWAYS = '(max-height: 540px) and (min-width: 560px)'

export const sideways = () => matchMedia(SIDEWAYS).matches
/** Whether the panel stands beside the garden. On an upright phone it lies under it. */
export const roomy = () => innerWidth > 900 || sideways()

export type Shape = 'upright' | 'sideways' | 'wide'
const shape = (): Shape => (sideways() ? 'sideways' : roomy() ? 'wide' : 'upright')
const listen = (tell: () => void) => { addEventListener('resize', tell); return () => removeEventListener('resize', tell) }
/** Turning a phone changes this, so whatever was laid out for the old shape is laid out again. */
export const useShape = () => useSyncExternalStore(listen, shape)
