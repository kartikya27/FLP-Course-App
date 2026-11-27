import { CheckCircle2, FileText, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { MAX_PDF_MB } from '@/lib/upload-pdf'

// Picks the PDF for a PDF lesson. The file is sent when the lesson is saved (a new lesson needs
// saving first). Students read it in the app; it is never offered as a download.
export function PdfPicker({
  hasFile,
  file,
  percent,
  onChange,
}: {
  hasFile: boolean
  file: File | null
  // Upload progress while saving, or null.
  percent: number | null
  onChange: (file: File | null, error?: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const choose = (f: File | undefined) => {
    if (!f) return
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) return onChange(null, 'Choose a PDF file')
    if (f.size > MAX_PDF_MB * 1024 * 1024) return onChange(null, `The PDF is too big. The limit is ${MAX_PDF_MB} MB.`)
    onChange(f)
  }

  return (
    <div
      className={`rounded-lg border border-dashed p-4 ${dragging ? 'border-primary bg-primary/5' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        choose(e.dataTransfer.files[0])
      }}
    >
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        aria-label="PDF file"
        onChange={(e) => {
          choose(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {file ? (
        <div className="flex items-center gap-3">
          <FileText className="text-primary size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-muted-foreground text-xs">
              {percent !== null ? `Uploading… ${percent}%` : `${(file.size / 1024 / 1024).toFixed(1)} MB · uploads when you save`}
            </p>
            {percent !== null ? (
              <div className="bg-muted mt-1 h-1.5 overflow-hidden rounded-full">
                <div className="bg-primary h-full transition-all" style={{ width: `${percent}%` }} />
              </div>
            ) : null}
          </div>
          {percent === null ? (
            <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Remove chosen PDF" onClick={() => onChange(null)}>
              <X className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {hasFile ? (
            <span className="flex items-center gap-1.5 text-sm text-emerald-700">
              <CheckCircle2 className="size-4" /> PDF uploaded
            </span>
          ) : (
            <span className="text-muted-foreground text-sm">No PDF yet. Drop one here or</span>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
            {hasFile ? 'Replace PDF' : 'Choose PDF'}
          </Button>
          <span className="text-muted-foreground w-full text-xs">Up to {MAX_PDF_MB} MB. Students read it in the app; they can't download it.</span>
        </div>
      )}
    </div>
  )
}
