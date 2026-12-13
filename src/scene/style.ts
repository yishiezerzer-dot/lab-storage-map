// The map's look: a clean architectural model in the lab's colours. Warm white for ordinary storage,
// muted brand tints for the special kinds, quiet warm grey for what holds nothing.
import type { UnitType } from '@/data/types'

export const TYPE_COLOR: Record<UnitType, string> = {
  cabinet: '#fbfaf7',
  wall_cabinet: '#fbfaf7',
  drawer_unit: '#f3f1ec',
  fridge: '#dfecf6', // cold: cool blue
  freezer: '#cfe1f2',
  fume_hood: '#f9f4ea', // hoods: warm white with an amber band (UnitFront)
  glovebox: '#d5ece8', // gloveboxes: brand teal, softened
  bench: '#e6e0d6',
  instrument: '#dfe2e6',
  wall: '#e6e1d8',
  other: '#e4e1db',
}

/** Floor tints, one per room in order: warm sand, pale teal, pale lavender, pale rose. */
export const FLOOR_TINTS = ['#f7f4ef', '#eaf4f2', '#f1eff7', '#f7eeee', '#eef3ea']
export const WALL_COLOR = '#ebe6de'
export const WALL_TOP = '#a79e90'

export const TEAL = '#1f7b87'
export const TEAL_SOFT = '#3fa3b0'
export const CRIMSON = '#da1e48'
export const HANDLE = '#7a7f86'

/** Containers drawn on an open shelf, tinted by a stable hash of the item so neighbours differ. */
export const GLASS_TINTS = ['#b07a3c', '#d9cfbf', '#8fa9b8', '#f2efe9', '#9b6b4a', '#c7d3c4']

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Exponential approach of `cur` to `to`, frame-rate independent. `speed` ≈ 1 / time constant (s). */
export const damp = (cur: number, to: number, speed: number, dt: number) => to + (cur - to) * Math.exp(-speed * Math.min(dt, 0.1))

/** The intro (camera glide + units rising) plays once per visit. */
export const intro = { start: 0, played: false }
export const INTRO_RISE = 0.55 // seconds each unit takes to rise
export const INTRO_SPREAD = 0.9 // seconds from the first unit to the last
