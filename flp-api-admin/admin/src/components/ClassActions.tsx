import { Plus, Square, Video } from 'lucide-react'
import { toast } from 'sonner'
import { useEndClass, useExtendClass, useStartClass } from '@/api/hooks'
import type { AdminLiveClass } from '@/api/types'
import { ConfirmButton } from '@/components/ConfirmButton'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/error-message'
import { formatIstTime } from '@/lib/format'
import { useNow } from '@/lib/use-now'

const START_EARLY_MS = 15 * 60 * 1000

// Run a class: start it as host, give it more time, or end it for everyone.
export function ClassActions({ liveClass: c, compact = false }: { liveClass: AdminLiveClass; compact?: boolean }) {
  const start = useStartClass()
  const extend = useExtendClass()
  const end = useEndClass()
  const now = useNow()
  const startsAt = new Date(c.startsAt).getTime()
  const endsAt = new Date(c.endsAt).getTime()
  const running = c.status === 'live'
  const startable = (c.status === 'scheduled' || running) && now >= startsAt - START_EARLY_MS && now < endsAt

  if (!startable) return null

  const startClass = async () => {
    // Open the tab now (a click) so the browser doesn't block it, then point it at Zoom.
    const tab = window.open('about:blank', '_blank')
    try {
      const { startUrl } = await start.mutateAsync(c.id)
      if (tab) tab.location.href = startUrl
      else window.location.href = startUrl
    } catch (err) {
      tab?.close()
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {c.zoomJoinUrl ? (
        <Button size={compact ? 'sm' : 'default'} onClick={() => void startClass()} disabled={start.isPending}>
          <Video className="size-4" /> Start class
        </Button>
      ) : (
        <span className="text-muted-foreground text-xs">Start from Zoom{c.zoomMeetingId ? ` (meeting ${c.zoomMeetingId})` : ''}</span>
      )}
      {running ? (
        <>
          <Button
            size={compact ? 'sm' : 'default'}
            variant="outline"
            disabled={extend.isPending}
            onClick={() =>
              extend.mutate(
                { id: c.id, minutes: 15 },
                {
                  onSuccess: (updated) => toast.success(`Extended. The class now ends at ${formatIstTime(updated.endsAt)}.`),
                  onError: (err) => toast.error(errorMessage(err)),
                },
              )
            }
          >
            <Plus className="size-4" /> 15 min
          </Button>
          <ConfirmButton
            trigger={
              <Button size={compact ? 'sm' : 'default'} variant="outline" className="text-destructive">
                <Square className="size-3.5 fill-current" /> End class
              </Button>
            }
            title="End this class for everyone?"
            description="Students are removed from the Zoom meeting and can't join again. The recording is saved."
            confirmLabel="End class"
            onConfirm={() =>
              end.mutate(c.id, {
                onSuccess: () => toast.success('Class ended'),
                onError: (err) => toast.error(errorMessage(err)),
              })
            }
          />
        </>
      ) : null}
    </div>
  )
}
