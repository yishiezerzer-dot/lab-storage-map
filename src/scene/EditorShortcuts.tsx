// Keyboard shortcuts, following common editor conventions (Figma, Office). Lives inside the Canvas
// so the arrow keys can move units the way the camera is looking.
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { useStore } from '@/data/store'
import {
  copyUnit,
  cutUnit,
  deleteUnit,
  duplicateUnit,
  flushNudge,
  nudgeUnit,
  pasteUnit,
  rotateUnit,
  selectedUnit,
} from '@/ui/editorActions'

/** Typing in a field keeps the browser's own shortcuts (undo inside the text box, copy text...). */
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

export function EditorShortcuts() {
  const camera = useThree((s) => s.camera)

  useEffect(() => {
    const dir = new THREE.Vector3()

    /** Arrow key -> step on the floor: up = away from you on screen, right = to your right. */
    const arrow = (key: string, step: number): [number, number] => {
      camera.getWorldDirection(dir)
      const fx = Math.abs(dir.x) > Math.abs(dir.z) ? Math.sign(dir.x) : 0
      const fz = fx ? 0 : Math.sign(dir.z) || -1
      const [rx, rz] = [-fz, fx]
      const [ax, az] =
        key === 'ArrowUp' ? [fx, fz] : key === 'ArrowDown' ? [-fx, -fz] : key === 'ArrowRight' ? [rx, rz] : [-rx, -rz]
      return [ax * step, az * step]
    }

    const onKey = async (e: KeyboardEvent) => {
      if (typing(e.target) || document.querySelector('[role="dialog"]')) return
      const s = useStore.getState()
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key

      if ((mod && key === '/') || key === '?') {
        e.preventDefault()
        s.setShortcutsOpen(true)
        return
      }
      if (mod && key === 'z') {
        e.preventDefault()
        await flushNudge()
        if (e.shiftKey) await s.redo()
        else await s.undo()
        return
      }
      if (mod && key === 'y') {
        e.preventDefault()
        await flushNudge()
        await s.redo()
        return
      }
      if (key === 'Escape') {
        await flushNudge()
        s.select(null)
        return
      }

      if (!s.editMode || s.roomTool) return
      if (mod && key === 'v') {
        e.preventDefault()
        await flushNudge()
        await pasteUnit()
        return
      }
      const unit = selectedUnit()
      if (!unit) return

      if (key.startsWith('Arrow')) {
        e.preventDefault()
        const [dx, dz] = arrow(key, e.altKey ? 0.01 : e.shiftKey ? 0.5 : 0.1)
        nudgeUnit(unit, dx, dz)
        return
      }
      await flushNudge()
      const current = selectedUnit()
      if (!current) return
      if (mod && key === 'c') {
        e.preventDefault()
        copyUnit(current)
      } else if (mod && key === 'x') {
        e.preventDefault()
        await cutUnit(current)
      } else if (mod && key === 'd') {
        e.preventDefault() // the browser's "bookmark this page"
        await duplicateUnit(current)
      } else if (key === 'Delete' || key === 'Backspace') {
        e.preventDefault()
        await deleteUnit(current)
      } else if (!mod && key === 'r') {
        await rotateUnit(current, e.shiftKey ? -90 : 90)
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [camera])

  return null
}
