import { useState } from 'react'
import { Eye, EyeOff, Loader2, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

export function PasswordDialog({
  open,
  fileName,
  error,
  processing,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  fileName: string
  error: string | null
  processing: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (password: string) => void
}) {
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)

  function submit() {
    if (!password || processing) return
    onSubmit(password)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <span className="flex size-10 items-center justify-center rounded-full bg-brand-soft text-brand">
            <LockKeyhole className="size-5" />
          </span>
          <DialogTitle>File dilindungi password</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-foreground">{fileName}</span> terkunci. Masukkan passwordnya — file
            dibuka langsung di browser Anda, password tidak dikirim ke mana pun.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="relative">
            <Input
              autoFocus
              type={visible ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Password file"
              aria-label="Password file"
              aria-invalid={error ? true : undefined}
              autoComplete="off"
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setVisible((value) => !value)}
              aria-label={visible ? 'Sembunyikan password' : 'Tampilkan password'}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {error ? (
            <p role="alert" className="text-xs leading-relaxed text-destructive">{error}</p>
          ) : (
            <p className="text-xs text-muted-foreground">Berlaku untuk Excel dan PDF yang diproteksi password.</p>
          )}
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={processing}>Batal</Button>
          <Button onClick={submit} disabled={!password || processing}>
            {processing ? <Loader2 className="size-4 animate-spin" /> : null}
            {processing ? 'Membuka…' : 'Buka file'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}