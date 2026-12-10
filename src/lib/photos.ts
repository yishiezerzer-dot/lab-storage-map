// Item photos: one small JPEG per item, stored in the database as a data URL under the item's id.
// A private item's photo is private too (only its owner can load it).
import { useEffect, useState } from 'react'
import { backend } from '@/data/backend'
import { MAX_PHOTO_CHARS } from '@/data/permissions'
import { useStore } from '@/data/store'
import type { Item } from '@/data/types'

/** Loaded photos for this visit: data URL, or null for "no photo". */
const cache = new Map<string, Promise<string | null>>()
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((f) => f())

export function usePhoto(itemId: string | undefined) {
  const uid = useStore((s) => s.user?.uid ?? null)
  const [state, setState] = useState<{ id: string; data: string | null } | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const on = () => setVersion((v) => v + 1)
    listeners.add(on)
    return () => void listeners.delete(on)
  }, [])
  useEffect(() => {
    if (!itemId) return
    let alive = true
    const key = `${itemId}|${uid ?? ''}`
    if (!cache.has(key)) cache.set(key, backend.getPhoto(itemId, uid).catch(() => null))
    void cache.get(key)!.then((data) => alive && setState({ id: itemId, data }))
    return () => {
      alive = false
    }
  }, [itemId, uid, version])
  const current = state && state.id === itemId ? state : null
  return { photo: current?.data ?? null, loading: !!itemId && !current }
}

/** Saves (or with null, removes) an item's photo, private like the item. */
export async function setPhoto(item: Pick<Item, 'id' | 'private' | 'owner'>, data: string | null) {
  const { user, role } = useStore.getState()
  if (!user) throw new Error('Sign in to change photos.')
  if (data) await backend.savePhoto({ id: item.id, itemId: item.id, data, private: item.private, owner: item.owner || user.uid }, user, role)
  else await backend.deletePhoto(item.id, user, role)
  for (const key of [...cache.keys()]) if (key.startsWith(item.id + '|')) cache.delete(key)
  changed()
}

/** Shrinks a picture to a JPEG of at most `max` px on its long side that fits in the database. */
export async function shrinkImage(file: Blob, max = 800): Promise<string> {
  const bitmap = await createImageBitmap(file)
  try {
    for (let size = max, quality = 0.82; size >= 200; size = Math.round(size * 0.8), quality = Math.max(0.6, quality - 0.06)) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff' // transparent PNGs get a white background, not black
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length <= MAX_PHOTO_CHARS) return data
    }
    throw new Error('This picture is too large even when shrunk.')
  } finally {
    bitmap.close()
  }
}
