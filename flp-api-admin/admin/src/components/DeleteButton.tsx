import { Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useAdminDelete, type DeletableKind } from '@/api/hooks'
import { ConfirmButton } from '@/components/ConfirmButton'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/error-message'

// Delete with a confirmation. The API refuses (and explains) when payments or batches depend on it.
export function DeleteButton({
  kind,
  id,
  name,
  what,
  consequence,
  goTo,
  compact = false,
}: {
  kind: DeletableKind
  id: string
  name: string
  // "course", "batch", … for the wording.
  what: string
  consequence: string
  // Where to go after deleting from a detail page.
  goTo?: string
  compact?: boolean
}) {
  const remove = useAdminDelete(kind)
  const navigate = useNavigate()
  return (
    <ConfirmButton
      trigger={
        compact ? (
          <Button variant="ghost" size="icon" aria-label={`Delete ${name}`} disabled={remove.isPending}>
            <Trash2 className="text-destructive size-4" />
          </Button>
        ) : (
          <Button variant="outline" className="text-destructive" disabled={remove.isPending}>
            <Trash2 className="size-4" /> Delete {what}
          </Button>
        )
      }
      title={`Delete ${what} "${name}"?`}
      description={`${consequence} This cannot be undone.`}
      confirmLabel={`Delete ${what}`}
      onConfirm={() =>
        remove.mutate(id, {
          onSuccess: () => {
            toast.success(`${what[0]!.toUpperCase()}${what.slice(1)} deleted`)
            if (goTo) navigate(goTo)
          },
          onError: (err) => toast.error(errorMessage(err)),
        })
      }
    />
  )
}
