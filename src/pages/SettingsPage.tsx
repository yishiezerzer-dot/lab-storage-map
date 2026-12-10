import { useEffect, useState } from 'react'
import { Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/app/PageHeader'
import { Avatar } from '@/app/AccountRow'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { backend } from '@/data/backend'
import { isEmail, memberChangeProblem, normalizeEmail, sortMembers, type Member, type Role } from '@/data/permissions'
import { useStore } from '@/data/store'
import { CategoriesCard } from './settings/CategoriesCard'
import { DataCard } from './settings/DataCard'
import { GeneralCard } from './settings/GeneralCard'

export function SettingsPage() {
  return (
    <>
      <PageHeader help="members-settings" eyebrow="Settings" title="Settings" description="Who can make changes, and how the app works for the lab." />
      <div className="brand-band mb-6" />
      <div className="grid grid-cols-1 gap-6">
        <MembersCard />
        <CategoriesCard />
        <DataCard />
        <GeneralCard />
        <AboutCard />
      </div>
    </>
  )
}

function MembersCard() {
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const [members, setMembers] = useState<Member[] | null>(null)
  const isAdmin = role === 'admin'

  useEffect(() => {
    if (!isAdmin) return
    return backend.watchMembers(setMembers, () => setMembers([]))
  }, [isAdmin])

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading font-medium">Members</CardTitle>
        <CardDescription>
          Anyone with the link can look. Only people on this list can make changes, after signing in with that Google
          account. Admins also manage this list.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!user ? (
          <p className="text-sm text-muted-foreground">Sign in as an admin to see and change the members list.</p>
        ) : !isAdmin ? (
          <p className="text-sm text-muted-foreground">Only admins can see and change the members list.</p>
        ) : members === null ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <MembersEditor members={members} />
        )}
      </CardContent>
    </Card>
  )
}

function MembersEditor({ members }: { members: Member[] }) {
  const me = useStore((s) => s.user)!
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('member')
  const [busy, setBusy] = useState(false)

  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true)
    try {
      await work()
      toast.success(done)
      return true
    } catch (e) {
      toast.error((e as Error).message || 'That did not work.')
      return false
    } finally {
      setBusy(false)
    }
  }

  const save = (m: Member, done: string) => {
    const problem = memberChangeProblem(members, { type: 'set', member: m })
    if (problem) return toast.error(problem)
    return run(() => backend.saveMember(m, me), done)
  }

  const add = async () => {
    const e = normalizeEmail(email)
    if (members.some((m) => m.email === e)) return toast.error('Already on the list.')
    const ok = await save({ email: e, name: name.trim(), role, addedBy: me.name, addedAt: new Date().toISOString() }, `Added ${name.trim() || e}`)
    if (ok) {
      setEmail('')
      setName('')
      setRole('member')
    }
  }

  return (
    <div className="grid gap-5">
      <ul className="divide-y rounded-lg border">
        {sortMembers(members).map((m) => (
          <li key={m.email} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
            <Avatar name={m.name || m.email} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">
                {m.name || m.email}
                {m.email === me.email && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
              </div>
              <div className="truncate text-xs text-muted-foreground">{m.email}</div>
            </div>
            <Select value={m.role} disabled={busy} onValueChange={(v) => void save({ ...m, role: v as Role }, `${m.name || m.email} is now ${v === 'admin' ? 'an admin' : 'a member'}`)}>
              <SelectTrigger className="h-8 w-28" aria-label={`Role of ${m.name || m.email}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="ghost"
              size="icon"
              disabled={busy}
              aria-label={`Remove ${m.name || m.email}`}
              onClick={() => {
                const problem = memberChangeProblem(members, { type: 'remove', email: m.email })
                if (problem) return toast.error(problem)
                if (!confirm(`Remove ${m.name || m.email} from the members list? They can still look, but no longer make changes.`)) return
                void run(() => backend.removeMember(m.email, me), `Removed ${m.name || m.email}`)
              }}
            >
              <Trash2 className="text-muted-foreground" />
            </Button>
          </li>
        ))}
      </ul>

      <form
        className="grid gap-2 sm:grid-cols-[1.4fr_1fr_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault()
          if (isEmail(email)) void add()
        }}
      >
        <Input type="email" placeholder="Google account email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email of the new member" />
        <Input placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name of the new member" />
        <Select value={role} onValueChange={(v) => setRole(v as Role)}>
          <SelectTrigger className="w-28" aria-label="Role of the new member">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="member">Member</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" disabled={busy || !isEmail(email)}>
          <UserPlus /> Add
        </Button>
      </form>
    </div>
  )
}

function AboutCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading font-medium">About</CardTitle>
        <CardDescription className="grid gap-2">
          <p>The lab’s storage map and inventory: where every reagent and product is, how much is left, and what needs reordering.</p>
          <p>Structures are drawn with Ketcher and searched with RDKit, both running in your browser; names and structures can be looked up on PubChem.</p>
        </CardDescription>
      </CardHeader>
    </Card>
  )
}
