import { useId, type ReactNode } from 'react'
import { Slider, Switch, ToggleGroup, Tooltip } from 'radix-ui'
import type { LucideIcon } from 'lucide-react'

/** A slider with its name on the left and its value on the right. */
export function Slide({ label, value, text, min, max, step = 1, onChange }: {
  label: string; value: number; text: string; min: number; max: number; step?: number; onChange: (v: number) => void
}) {
  const id = useId()
  return (
    <div className="slide">
      <span id={id}>{label}</span><output>{text}</output>
      <Slider.Root className="slider" min={min} max={max} step={step} value={[value]} onValueChange={([v]) => onChange(v)}>
        <Slider.Track className="slider-track"><Slider.Range className="slider-range" /></Slider.Track>
        <Slider.Thumb className="slider-thumb" aria-labelledby={id} aria-valuetext={text} />
      </Slider.Root>
    </div>
  )
}

/** Pick exactly one. */
export function Pick<T extends string>({ label, value, options, onPick }: {
  label: string; value: T; options: readonly (readonly [T, ReactNode])[]; onPick: (v: T) => void
}) {
  return (
    <ToggleGroup.Root className="pick" type="single" aria-label={label} value={value} onValueChange={(v) => { if (v) onPick(v as T) }}>
      {options.map(([v, text]) => <ToggleGroup.Item key={v} value={v}>{text}</ToggleGroup.Item>)}
    </ToggleGroup.Root>
  )
}

export function Flip({ label, on, onFlip }: { label: string; on: boolean; onFlip: (on: boolean) => void }) {
  const id = useId()
  return (
    <div className="flip">
      <Switch.Root id={id} className="switch" checked={on} onCheckedChange={onFlip}><Switch.Thumb className="switch-thumb" /></Switch.Root>
      <label htmlFor={id}>{label}</label>
    </div>
  )
}

/** An icon button that says its name on hover. */
export function IconButton({ icon: Icon, label, side = 'bottom', onClick, disabled }: {
  icon: LucideIcon; label: string; side?: 'bottom' | 'top'; onClick: () => void; disabled?: boolean
}) {
  return (
    <Tip text={label} side={side}>
      <button type="button" className="icon" aria-label={label} onClick={onClick} disabled={disabled}><Icon size={19} /></button>
    </Tip>
  )
}

export function Tip({ text, side, children }: { text: string; side: 'bottom' | 'top'; children: ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal><Tooltip.Content className="tip" side={side} sideOffset={10}>{text}</Tooltip.Content></Tooltip.Portal>
    </Tooltip.Root>
  )
}
