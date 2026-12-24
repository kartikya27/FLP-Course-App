import { Lock, Megaphone, Reply, Send, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useBatchMessages, useDeleteMessage, useMarkBatchRead, useSendMessage } from '@/api/hooks'
import type { BatchMember, ChatMessage } from '@/api/types'
import { Linkified } from '@/components/Linkified'
import { NativeSelect } from '@/components/Field'
import { ErrorState, LoadingRows } from '@/components/States'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '@/lib/error-message'
import { formatIstDay, formatIstTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const EVERYONE = 'everyone'

function when(at: string) {
  return `${formatIstDay(at)}, ${formatIstTime(at)}`
}

function Quote({ replyTo }: { replyTo: NonNullable<ChatMessage['replyTo']> }) {
  return (
    <div className="border-primary/40 bg-background/60 mb-2 rounded-r border-l-2 py-1 pr-2 pl-2.5 text-[12.5px]">
      <p className="font-medium">{replyTo.senderName}</p>
      <p className="text-muted-foreground line-clamp-2">{replyTo.body}</p>
    </div>
  )
}

function Message({
  m,
  onReply,
  onDelete,
}: {
  m: ChatMessage
  onReply: (m: ChatMessage) => void
  onDelete: (m: ChatMessage) => void
}) {
  const fromStudent = !m.sender.isTeacher
  const audience =
    m.kind === 'announcement'
      ? 'to everyone in the batch'
      : m.kind === 'to_student'
        ? `to ${m.recipient?.name ?? 'one student'} only`
        : 'to teachers only'

  return (
    <li className={cn('group flex', fromStudent ? 'justify-start' : 'justify-end')}>
      <div
        className={cn(
          'max-w-[78%] rounded-lg border px-3.5 py-2.5 text-[14px] leading-relaxed',
          m.kind === 'announcement' && 'border-primary/20 bg-accent',
          m.kind === 'to_student' && 'border-brand-green/40 bg-brand-green/10',
          fromStudent && 'bg-card',
        )}
      >
        <div className="mb-1 flex items-center gap-2 text-[12px]">
          {m.kind === 'announcement' ? <Megaphone className="text-primary size-3.5" /> : <Lock className="text-muted-foreground size-3" />}
          <span className="text-foreground font-semibold">{m.mine ? 'You' : m.sender.name}</span>
          <span className="text-muted-foreground">{audience}</span>
          <span className="text-muted-foreground ml-auto pl-3 whitespace-nowrap">{when(m.createdAt)}</span>
          <span className="flex gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            {fromStudent ? (
              <Button variant="ghost" size="icon" className="size-6" onClick={() => onReply(m)} aria-label={`Reply to ${m.sender.name}`}>
                <Reply className="size-3.5" />
              </Button>
            ) : null}
            <Button variant="ghost" size="icon" className="size-6" onClick={() => onDelete(m)} aria-label="Delete message">
              <Trash2 className="text-destructive size-3.5" />
            </Button>
          </span>
        </div>
        {m.replyTo ? <Quote replyTo={m.replyTo} /> : null}
        <p className="break-words whitespace-pre-wrap">
          <Linkified text={m.body} />
        </p>
      </div>
    </li>
  )
}

// Teacher side of a batch chat. Announcements reach everyone; a student's message comes only to the
// teacher; replies and private messages reach one student. The API enforces all of this.
export function ChatPanel({ batchId, members }: { batchId: string; members: BatchMember[] }) {
  const messages = useBatchMessages(batchId)
  const send = useSendMessage(batchId)
  const remove = useDeleteMessage(batchId)
  const markRead = useMarkBatchRead(batchId)
  const [body, setBody] = useState('')
  const [audience, setAudience] = useState(EVERYONE)
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const count = messages.data?.length ?? 0
  const lastId = messages.data?.at(-1)?.id
  const markReadNow = markRead.mutate

  // Keep the newest message in view, and mark the chat read while it is open.
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
    if (lastId) markReadNow()
  }, [lastId, markReadNow])

  const names = useMemo(() => new Map(members.map((m) => [m.id, m.fullName ?? 'Student'])), [members])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const text = body.trim()
    if (!text) return
    const target = replyTo
      ? { replyToId: replyTo.id }
      : audience === EVERYONE
        ? { kind: 'announcement' as const }
        : { kind: 'to_student' as const, recipientId: audience }
    send.mutate(
      { body: text, ...target },
      {
        onSuccess: () => {
          setBody('')
          setReplyTo(null)
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    )
  }

  return (
    <section className="bg-card flex h-[640px] flex-col rounded-[10px] border" aria-label="Batch chat">
      <div className="border-b px-5 py-3.5">
        <p className="text-[14px] font-semibold">Batch chat</p>
        <p className="text-muted-foreground text-[12.5px]">
          Students see your announcements. Each student's messages come only to you; no other student can read them.
        </p>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto px-5 py-4">
        {messages.isPending ? (
          <LoadingRows rows={4} />
        ) : messages.isError ? (
          <ErrorState error={messages.error} onRetry={() => messages.refetch()} />
        ) : count === 0 ? (
          <p className="text-muted-foreground py-16 text-center text-sm">
            No messages yet. Post a welcome note, the class timings or a link to the notes.
          </p>
        ) : (
          <ol className="space-y-3">
            {messages.data.map((m) => (
              <Message
                key={m.id}
                m={m}
                onReply={(target) => setReplyTo(target)}
                onDelete={(target) =>
                  remove.mutate(target.id, { onSuccess: () => toast.success('Message deleted'), onError: (err) => toast.error(errorMessage(err)) })
                }
              />
            ))}
          </ol>
        )}
      </div>

      <form onSubmit={submit} className="space-y-2 border-t px-5 py-4">
        {replyTo ? (
          <div className="bg-brand-green/10 flex items-start gap-2 rounded-md px-3 py-2 text-[12.5px]">
            <Reply className="mt-0.5 size-3.5 shrink-0" />
            <p className="min-w-0 flex-1">
              Replying privately to <span className="font-semibold">{names.get(replyTo.sender.id) ?? replyTo.sender.name}</span>:{' '}
              <span className="text-muted-foreground">“{replyTo.body.slice(0, 80)}”</span>
            </p>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="text-muted-foreground hover:text-foreground">
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[12.5px]">
            <label htmlFor="chat-audience" className="text-muted-foreground">
              Send to
            </label>
            <NativeSelect id="chat-audience" value={audience} onChange={(e) => setAudience(e.target.value)} className="h-8 w-auto">
              <option value={EVERYONE}>Everyone in the batch</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  Only {m.fullName ?? m.phone ?? 'this student'}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            aria-label="Message"
            rows={2}
            value={body}
            maxLength={2000}
            placeholder={replyTo || audience !== EVERYONE ? 'Write a private message…' : 'Write an announcement or paste a link…'}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
            className="min-h-[44px] resize-none"
          />
          <Button type="submit" disabled={send.isPending || !body.trim()} aria-label="Send">
            <Send className="size-4" />
          </Button>
        </div>
      </form>
    </section>
  )
}
