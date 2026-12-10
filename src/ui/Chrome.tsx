// The app's fixed UI around the 3D map: toolbar, passcode prompt, empty state, toast.
import { Box, BrickWall, CloudOff, Home, Keyboard, Loader2, LockOpen, Lock, Plus, Redo2, SquareDashed, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { prefs } from '@/data/cache'
import { newId } from '@/data/ops'
import { isMockApi, useStore } from '@/data/store'
import { starterSnapshot } from '@/data/starter'
import { MOCK_PASSCODE } from '@/config'
import { Field } from './fields'
import { RoomsDialog } from './RoomsDialog'

export function Toolbar() {
  const editMode = useStore((s) => s.editMode)
  const roomTool = useStore((s) => s.roomTool)
  const undoCount = useStore((s) => s.undoCount)
  const redoCount = useStore((s) => s.redoCount)
  const [roomsOpen, setRoomsOpen] = useState(false)
  const { setEditMode, setRoomTool, flyTo, undo, redo, setShortcutsOpen } = useStore.getState()
  const iconBtn = 'h-11 w-11 rounded-xl bg-white/95 shadow-md'

  return (
    <div className="flex items-center gap-2">
      <StatusBadge />
      {editMode && (
        <>
          <Button variant="outline" className="h-11 rounded-xl bg-white/95 shadow-md" onClick={addUnit}>
            <Plus /> <span className="hidden sm:inline">Unit</span>
          </Button>
          <Button variant="outline" className="h-11 rounded-xl bg-white/95 shadow-md" onClick={addWall}>
            <BrickWall /> <span className="hidden sm:inline">Wall</span>
          </Button>
          <Button
            variant="outline"
            aria-pressed={roomTool}
            className={`h-11 rounded-xl shadow-md ${roomTool ? 'bg-blue-50 text-blue-700 ring-2 ring-blue-500' : 'bg-white/95'}`}
            onClick={() => setRoomTool(!roomTool)}
          >
            <SquareDashed /> <span className="hidden sm:inline">Rooms</span>
          </Button>
          <Button variant="outline" className={iconBtn} aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!undoCount} onClick={() => void undo()}>
            <Undo2 />
          </Button>
          <Button variant="outline" className={iconBtn} aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!redoCount} onClick={() => void redo()}>
            <Redo2 />
          </Button>
          <Button variant="outline" className={`${iconBtn} hidden md:inline-flex`} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (Ctrl+/)" onClick={() => setShortcutsOpen(true)}>
            <Keyboard />
          </Button>
        </>
      )}
      <Button
        variant="outline"
        className="h-11 rounded-xl bg-white/95 shadow-md"
        aria-label="Show the whole lab"
        title="Show the whole lab"
        onClick={() => flyTo('overview')}
      >
        <Home />
      </Button>
      <Button
        className={`h-11 rounded-xl shadow-md ${editMode ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-white/95 text-slate-800 ring-1 ring-slate-200 hover:bg-white'}`}
        aria-pressed={editMode}
        onClick={() => setEditMode(!editMode)}
      >
        {editMode ? <LockOpen /> : <Lock />}
        <span className="hidden sm:inline">{editMode ? 'Editing' : 'Edit'}</span>
      </Button>
      {roomsOpen && <RoomsDialog onClose={() => setRoomsOpen(false)} />}
      <ShortcutsDialog />
      {editMode && roomTool && (
        <div className="absolute inset-x-3 bottom-3 z-20 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl bg-white/95 p-3 text-sm text-slate-700 shadow-xl ring-1 ring-slate-200">
          <p className="min-w-[200px] flex-1">
            <b>Room shapes:</b> drag a blue ball to move a room, a blue bar to resize it.
          </p>
          <Button size="sm" variant="outline" onClick={() => setRoomsOpen(true)}>
            Exact sizes &amp; pieces
          </Button>
          <Button size="sm" onClick={() => setRoomTool(false)}>
            Done
          </Button>
        </div>
      )}
    </div>
  )
}

/** New unit near the middle of the selected unit's room (or the first room), then select it. */
async function addUnit() {
  const { db, selectedUnitId, mutate, select } = useStore.getState()
  const roomId = db.units.find((u) => u.id === selectedUnitId)?.roomId ?? db.rooms.find((r) => !r.partOf)?.id
  const room = db.rooms.find((r) => r.id === roomId)
  if (!room) return
  const id = newId('unit')
  const ok = await mutate({
    type: 'upsert',
    entity: 'units',
    record: { id, roomId: room.id, name: 'New cabinet', type: 'cabinet', x: +(room.width / 2).toFixed(1), z: +(room.depth / 2).toFixed(1), rotation: 0, width: 1, depth: 0.5, height: 2 },
  })
  if (!ok) return
  for (let i = 1; i <= 4; i++) {
    await mutate({ type: 'upsert', entity: 'sections', record: { id: newId('sec'), unitId: id, kind: 'shelf', index: i, label: `Shelf ${i}` } })
  }
  select(id, null, false)
}

const SHORTCUTS: [string, string][] = [
  ['Ctrl+Z', 'Undo'],
  ['Ctrl+Y  or  Ctrl+Shift+Z', 'Redo'],
  ['Ctrl+C / Ctrl+X / Ctrl+V', 'Copy / cut / paste the selected cabinet (shelves and drawers, not the items)'],
  ['Ctrl+D', 'Duplicate the selected cabinet'],
  ['Delete  or  Backspace', 'Delete the selected cabinet (asks first if it holds items)'],
  ['R  /  Shift+R', 'Rotate 90° clockwise / anticlockwise'],
  ['Arrow keys', 'Move 10 cm (Shift: 50 cm, Alt: 1 cm), as seen on screen'],
  ['Alt while dragging', 'Move or resize freely, without the 10 cm steps'],
  ['Esc  or  click empty floor', 'Deselect'],
  ['Ctrl+/', 'This list'],
]

function ShortcutsDialog() {
  const open = useStore((s) => s.shortcutsOpen)
  const { setShortcutsOpen } = useStore.getState()
  return (
    <Dialog open={open} onOpenChange={setShortcutsOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Editing shortcuts work in Edit mode with a cabinet selected. Undo and redo work everywhere.</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {SHORTCUTS.map(([keys, what]) => (
            <div key={keys} className="contents">
              <dt>
                <kbd className="rounded-md border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-xs whitespace-nowrap text-slate-700">{keys}</kbd>
              </dt>
              <dd className="text-slate-600">{what}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}

/** A 2 m wall in the middle of the room (same height as the room walls); drag, resize and rotate it like a unit. */
async function addWall() {
  const { db, selectedUnitId, mutate, select } = useStore.getState()
  const roomId = db.units.find((u) => u.id === selectedUnitId)?.roomId ?? db.rooms.find((r) => !r.partOf)?.id
  const room = db.rooms.find((r) => r.id === roomId)
  if (!room) return
  const id = newId('wall')
  const ok = await mutate({
    type: 'upsert',
    entity: 'units',
    record: { id, roomId: room.id, name: 'Wall', type: 'wall', x: +(room.width / 2).toFixed(1), z: +(room.depth / 2).toFixed(1), rotation: 0, width: 2, depth: 0.1, height: 0.45 },
  })
  if (ok) select(id, null, false)
}

function StatusBadge() {
  const status = useStore((s) => s.status)
  const saving = useStore((s) => s.saving > 0)
  if (saving)
    return (
      <span className="flex h-8 items-center gap-1.5 rounded-full bg-white/95 px-3 text-xs font-medium text-slate-600 shadow ring-1 ring-slate-200">
        <Loader2 className="size-3.5 animate-spin" /> Saving
      </span>
    )
  if (status === 'offline')
    return (
      <span className="flex h-8 items-center gap-1.5 rounded-full bg-amber-50 px-3 text-xs font-medium text-amber-800 shadow ring-1 ring-amber-200">
        <CloudOff className="size-3.5" /> Offline · read-only
      </span>
    )
  if (isMockApi)
    return (
      <span
        className="hidden h-8 items-center rounded-full bg-violet-50 px-3 text-xs font-medium text-violet-700 ring-1 ring-violet-200 lg:flex"
        title={`Not connected to the Google Sheet yet. Data stays in this browser. Passcode: ${MOCK_PASSCODE}`}
      >
        Demo data
      </span>
    )
  return null
}

export function AuthDialog() {
  const open = useStore((s) => s.authOpen)
  return open ? <AuthForm /> : null
}

/** Mounted fresh each time the prompt opens, so a rejected passcode is not kept around. */
function AuthForm() {
  const { submitAuth, cancelAuth } = useStore.getState()
  const [who, setWho] = useState(prefs.who)
  const [passcode, setPasscode] = useState('')
  return (
    <Dialog open onOpenChange={(o) => !o && cancelAuth()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Who's editing?</DialogTitle>
          <DialogDescription>
            Your name is saved with each change. The lab passcode is asked once on this device.
            {isMockApi && <> (Demo mode passcode: “{MOCK_PASSCODE}”.)</>}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (who.trim() && passcode.trim()) submitAuth(who, passcode)
          }}
        >
          <Field label="Your name">
            <Input autoFocus value={who} onChange={(e) => setWho(e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Lab passcode">
            <Input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} autoComplete="off" />
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={!who.trim() || !passcode.trim()}>
              Continue
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function EmptyState() {
  const status = useStore((s) => s.status)
  const empty = useStore((s) => s.db.rooms.length === 0)
  const [busy, setBusy] = useState(false)
  if (!empty || status === 'loading') return null

  if (status === 'error')
    return (
      <Centered>
        <CloudOff className="mx-auto size-8 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">Can't reach the inventory Sheet</h2>
        <p className="mt-1 text-sm text-slate-500">Check the connection and reload the page.</p>
      </Centered>
    )

  return (
    <Centered>
      <Box className="mx-auto size-8 text-blue-600" />
      <h2 className="mt-3 text-base font-semibold text-slate-900">The inventory is empty</h2>
      <p className="mt-1 text-sm text-slate-500">
        Load the starter layout of the lab (rooms, cabinets, fridges, freezers and a few example items). You can change
        all of it afterwards in Edit mode.
      </p>
      <Button
        className="mt-4"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await useStore.getState().mutate({ type: 'loadStarter', data: starterSnapshot() })
          setBusy(false)
        }}
      >
        {busy ? 'Loading…' : 'Load starter layout'}
      </Button>
    </Centered>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
      <div className="pointer-events-auto max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl ring-1 ring-slate-200">{children}</div>
    </div>
  )
}

export function Toast() {
  const toast = useStore((s) => s.toast)
  if (!toast) return null
  return (
    <div
      role="status"
      className={`fixed bottom-6 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${toast.tone === 'error' ? 'bg-red-600 text-white' : 'bg-slate-900 text-white'}`}
    >
      {toast.text}
    </div>
  )
}
