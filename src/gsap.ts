import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText)

/** Screens with room for a section to hold still while scrolling plays it. The styles ask the same question in landing.css. */
export const ROOM_FOR_STEPS = '(min-width: 901px) and (min-height: 600px)'

export { gsap, useGSAP, ScrollTrigger, SplitText }
