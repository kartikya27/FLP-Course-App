import { Download } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useStaffBatches } from '@/api/hooks'
import { Field, NativeSelect } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { apiDownload } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'
import { cn } from '@/lib/utils'

type Format = 'detailed' | 'register'

// Today and 30 days ago as IST calendar dates (yyyy-mm-dd).
function istDay(offsetDays = 0) {
  return new Date(Date.now() + 5.5 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10)
}

const formats: Array<{ value: Format; title: string; text: string }> = [
  { value: 'detailed', title: 'Detailed', text: 'One row per student per class: online/offline, present/absent, who marked it.' },
  { value: 'register', title: 'Register', text: 'One row per student of a batch, a column per class, and their attendance %.' },
]

// "Export report": a CSV of attendance for a date range, for all classes or one batch.
export function AttendanceExport({ batchId: fixedBatch }: { batchId?: string }) {
  const [open, setOpen] = useState(false)
  // The batch list is only needed once the dialog is open.
  const batches = useStaffBatches(open && !fixedBatch)
  const [batchId, setBatchId] = useState(fixedBatch ?? '')
  const [from, setFrom] = useState(istDay(-30))
  const [to, setTo] = useState(istDay())
  const [format, setFormat] = useState<Format>(fixedBatch ? 'register' : 'detailed')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!from || !to) return setError('Pick both dates')
    if (to < from) return setError('The end date is before the start date')
    if (format === 'register' && !batchId) return setError('Choose a batch for the register')
    setError(null)
    setBusy(true)
    const params = new URLSearchParams({ format, from, to })
    if (batchId) params.set('batchId', batchId)
    try {
      await apiDownload(`/v1/staff/attendance/report?${params.toString()}`, `flp-attendance-${format}.csv`)
      toast.success('Report downloaded')
      setOpen(false)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Download className="size-4" /> Export report
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={submit} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>Export attendance</DialogTitle>
              <DialogDescription>A CSV file that opens in Excel or Google Sheets. Dates are in IST.</DialogDescription>
            </DialogHeader>
            {fixedBatch ? null : (
              <Field id="export-batch" label="Batch">
                <NativeSelect id="export-batch" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                  <option value="">All my classes</option>
                  {(batches.data ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field id="export-from" label="From">
                <Input id="export-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field id="export-to" label="To">
                <Input id="export-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
              </Field>
            </div>
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">Format</legend>
              {formats.map((f) => (
                <label
                  key={f.value}
                  className={cn(
                    'flex cursor-pointer gap-3 rounded-md border p-3 text-sm',
                    format === f.value ? 'border-primary bg-primary/5' : 'hover:bg-muted/50',
                  )}
                >
                  <input type="radio" name="export-format" value={f.value} checked={format === f.value} onChange={() => setFormat(f.value)} className="mt-0.5" />
                  <span>
                    <span className="font-medium">{f.title}</span>
                    <span className="text-muted-foreground block text-xs">{f.text}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {error ? (
              <p role="alert" className="bg-destructive/10 text-destructive rounded-md p-3 text-sm">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                <Download className="size-4" /> {busy ? 'Preparing…' : 'Download CSV'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
