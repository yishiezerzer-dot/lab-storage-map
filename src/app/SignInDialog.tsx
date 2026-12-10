import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isEmail } from '@/data/permissions'
import { isStandIn, useStore } from '@/data/store'

export function SignInDialog() {
  const open = useStore((s) => s.authOpen)
  return open ? <SignInForm /> : null
}

/** Mounted fresh each time the dialog opens. */
function SignInForm() {
  const { signIn, cancelAuth } = useStore.getState()
  const [busy, setBusy] = useState(false)
  const run = async (test?: { name: string; email: string }) => {
    setBusy(true)
    await signIn(test)
    setBusy(false)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && cancelAuth()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-heading font-medium">Sign in to make changes</DialogTitle>
          <DialogDescription>
            Anyone with the link can look around. To add, use or move things, sign in with the Google account that is on
            the lab's members list.
          </DialogDescription>
        </DialogHeader>
        {isStandIn ? (
          <TestSignIn busy={busy} onSubmit={run} />
        ) : (
          <Button size="lg" variant="outline" disabled={busy} onClick={() => void run()} className="w-full gap-3">
            <GoogleMark />
            {busy ? 'Waiting for Google…' : 'Sign in with Google'}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Until the lab's Firebase project is connected there is no Google sign-in: any name and email work. */
function TestSignIn({ busy, onSubmit }: { busy: boolean; onSubmit: (t: { name: string; email: string }) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const valid = name.trim() !== '' && isEmail(email)
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) onSubmit({ name, email })
      }}
    >
      <p className="rounded-md bg-brand-amber/12 px-3 py-2 text-xs text-foreground/80">
        Test mode: the app is not connected to the lab database yet, so this is a pretend sign-in and data stays in
        this browser. The first person to sign in becomes admin.
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="signin-name">Your name</Label>
        <Input id="signin-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="signin-email">Email</Label>
        <Input id="signin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={!valid || busy}>
          Sign in
        </Button>
      </DialogFooter>
    </form>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
