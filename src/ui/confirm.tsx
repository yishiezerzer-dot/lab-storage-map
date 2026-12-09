// In-app "Are you sure?" dialog. Replaces window.confirm, which some embedded browsers block silently.
import { create } from 'zustand'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type Ask = { message: string; resolve: (ok: boolean) => void } | null
const useConfirm = create<{ ask: Ask }>(() => ({ ask: null }))

export function confirmAction(message: string): Promise<boolean> {
  return new Promise((resolve) => useConfirm.setState({ ask: { message, resolve } }))
}

export function ConfirmHost() {
  const ask = useConfirm((s) => s.ask)
  if (!ask) return null
  const done = (ok: boolean) => {
    useConfirm.setState({ ask: null })
    ask.resolve(ok)
  }
  return (
    <Dialog open onOpenChange={(o) => !o && done(false)}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Are you sure?</DialogTitle>
          <DialogDescription>{ask.message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => done(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => done(true)}>
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
