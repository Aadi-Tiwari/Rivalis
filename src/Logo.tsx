import { NAME } from './name.ts'

/** A water drop with a leaf's midrib inside it, and the name. */
export function Logo() {
  return (
    <a href="#" className="logo">
      <svg viewBox="0 0 24 28" aria-hidden="true">
        <path className="drop" d="M12 1C7.2 8 2.5 12.6 2.5 18a9.5 9.5 0 0 0 19 0C21.5 12.6 16.8 8 12 1Z" />
        <path className="vein" d="M12 27.5V10.5M12 21.5l5-4.4M12 17.6l-4.4-3.9" />
      </svg>
      <span>{NAME}</span>
    </a>
  )
}
