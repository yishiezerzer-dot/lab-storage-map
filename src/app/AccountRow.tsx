import { LogIn, LogOut, Users } from 'lucide-react'
import { useNavigate } from 'react-router'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useStore } from '@/data/store'
import { cn } from '@/lib/utils'

/** Bottom of the sidebar: Sign in, or who you are and what you may do. */
export function AccountRow({ onNavigate }: { onNavigate?: () => void }) {
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const roleKnown = useStore((s) => s.roleKnown)
  const navigate = useNavigate()
  const { openSignIn, signOut } = useStore.getState()

  if (!user)
    return (
      <button
        type="button"
        onClick={() => {
          onNavigate?.()
          openSignIn()
        }}
        className="flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[0.88rem] font-medium text-brand-teal hover:bg-sidebar-accent/70"
      >
        <LogIn className="size-4" strokeWidth={1.75} />
        Sign in
      </button>
    )

  const roleText = !roleKnown ? 'Checking…' : role === 'admin' ? 'Admin' : role === 'member' ? 'Member' : 'Not a member yet'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-sidebar-accent/70">
          <Avatar name={user.name} photo={user.photoURL} />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[0.86rem] font-medium">{user.name}</span>
            <span className={cn('block truncate text-[0.72rem]', roleKnown && !role ? 'text-brand-crimson' : 'text-muted-foreground')}>
              {roleText}
            </span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        </DropdownMenuLabel>
        {roleKnown && !role && (
          <p className="px-2 pb-2 text-xs text-muted-foreground">
            You can look around, but changes need an admin to add you to the members list.
          </p>
        )}
        <DropdownMenuSeparator />
        {role === 'admin' && (
          <DropdownMenuItem
            onSelect={() => {
              onNavigate?.()
              navigate('/settings')
            }}
          >
            <Users /> Members
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Avatar({ name, photo, className }: { name: string; photo?: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
  return photo ? (
    <img src={photo} alt="" referrerPolicy="no-referrer" className={cn('size-8 shrink-0 rounded-full', className)} />
  ) : (
    <span
      aria-hidden
      className={cn('flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-teal/12 text-xs font-medium text-brand-teal', className)}
    >
      {initials || '?'}
    </span>
  )
}
