import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import Miew from 'miew'
import 'miew/dist/Miew.min.css'

export type Style3D = 'BS' | 'LC' | 'VW' | 'LN'

export interface Viewer3DHandle {
  /** PNG data URL of the current view. */
  screenshot: (width: number, height: number) => string | null
  resetView: () => void
}

interface MiewInstance {
  init: () => boolean
  run: () => void
  halt: () => void
  setNeedRender: () => void
  load: (source: string, opts: object) => Promise<unknown>
  rep: (index: number, rep: object) => unknown
  set: (path: string, value: unknown) => void
  screenshot: (w: number, h: number) => string
  resetView: () => void
  _onResize: () => void
}

const LABELS = 'not elem C and not elem H'

/**
 * Miew keeps its settings in one global object, and an instance that has been
 * shut down still listens to it. So the app uses a single viewer for its whole
 * life: its element moves into whichever dialog is open and is paused otherwise.
 */
let shared: { miew: MiewInstance; el: HTMLDivElement } | null = null

/**
 * Miew's halt() only takes effect on the next frame, and run() called before
 * then does nothing, so the viewer would stay stopped. Cancel a pending halt.
 */
function resume(m: MiewInstance) {
  const p = m as unknown as { _halting?: boolean; _objectControls?: { enable: (on: boolean) => void }; _interpolator?: { resume: () => void } }
  if (p._halting) {
    p._halting = false
    p._objectControls?.enable(true)
    p._interpolator?.resume()
  } else {
    m.run()
  }
}

function attach(host: HTMLElement): MiewInstance | null {
  if (shared) {
    host.appendChild(shared.el)
    shared.miew._onResize()
    resume(shared.miew)
    return shared.miew
  }
  const el = document.createElement('div')
  el.className = 'size-full'
  host.appendChild(el)
  const miew = new (Miew as unknown as new (o: object) => MiewInstance)({
    container: el,
    settings: { axes: false, fps: false, fog: false, autoPreset: false, editing: false, resolution: 'high' },
  })
  if (!miew.init()) { el.remove(); return null }
  miew.run()
  shared = { miew, el }
  return miew
}

function detach() {
  if (!shared) return
  shared.miew.halt()
  shared.el.remove()
}

/** WebGL molecule viewer (Miew, already shipped with the drawing editor). Drag to rotate, scroll to zoom. */
const Molecule3DViewer = forwardRef<Viewer3DHandle, {
  molfile: string
  style: Style3D
  hydrogens: boolean
  labels: boolean
  spin: boolean
  dark: boolean
}>(function Molecule3DViewer({ molfile, style, hydrogens, labels, spin, dark }, ref) {
  const host = useRef<HTMLDivElement>(null)
  const miew = useRef<MiewInstance | null>(null)
  const loaded = useRef(false)

  useImperativeHandle(ref, () => ({
    screenshot: (w, h) => (miew.current ? miew.current.screenshot(w, h) : null),
    resetView: () => miew.current?.resetView(),
  }))

  useLayoutEffect(() => {
    const el = host.current
    const m = el ? attach(el) : null
    miew.current = m
    // Keep the canvas and the label layer the size of the box (dialog opening animation, window resizes).
    const ro = new ResizeObserver(() => m?._onResize())
    if (el) ro.observe(el)
    return () => { ro.disconnect(); detach(); miew.current = null; loaded.current = false }
  }, [])

  const apply = () => {
    const m = miew.current
    if (!m || !loaded.current) return
    m.rep(0, { mode: style, colorer: 'EL', selector: hydrogens ? 'all' : 'not elem H', material: 'SF' })
    m.rep(1, {
      // Element symbol in its element colour on a small tag, readable over the atoms.
      mode: ['TX', { template: '{{elem}}', horizontalAlign: 'center', verticalAlign: 'middle', showBg: true, bg: dark ? '0x2a2e35' : '0xffffff' }],
      colorer: 'EL',
      selector: labels ? LABELS : 'none',
    })
    m.set('autoRotation', spin ? 0.5 : 0)
  }

  useEffect(() => {
    miew.current?.set('bg.color', dark ? 0x1c1f24 : 0xffffff)
    apply()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark])

  useEffect(() => {
    const m = miew.current
    if (!m) return
    let alive = true
    loaded.current = false
    // Miew's SDF reader wants the record terminator.
    m.load(`${molfile.trimEnd()}\n$$$$\n`, { sourceType: 'immediate', fileType: 'sdf' }).then(() => {
      if (!alive) return
      loaded.current = true
      apply()
      // Fit to the box as it is now (it may have grown while the dialog opened).
      m._onResize()
      m.resetView()
    }).catch(() => { /* replaced by a newer load */ })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [molfile])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(apply, [style, hydrogens, labels, spin])

  return <div ref={host} className="size-full" />
})

export default Molecule3DViewer
