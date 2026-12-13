// Choose or take a photo for an item; it is shrunk in the browser before it is saved.
import { useRef, useState } from 'react'
import { Camera, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { shrinkImage } from '@/lib/photos'

export function PhotoField({ value, onChange, max, alt = 'The item’s photo' }: { value: string | null; onChange: (data: string | null) => void; max?: number; alt?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const pick = async (f: File) => {
    setBusy(true)
    try {
      onChange(await shrinkImage(f, max))
    } catch (e) {
      toast.error(`Couldn't use this picture: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      {value && <img src={value} alt={alt} className="h-24 w-24 rounded-lg border bg-muted object-cover" />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <Camera />} {value ? 'Change photo' : 'Add a photo'}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            <Trash2 /> Remove
          </Button>
        )}
      </div>
      {/* On a phone, image/* offers the camera as well as the gallery. */}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Photo file"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void pick(f)
        }}
      />
    </div>
  )
}
