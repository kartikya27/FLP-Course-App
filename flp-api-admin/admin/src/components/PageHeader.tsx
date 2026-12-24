import type { ReactNode } from 'react'

// Serif page title (the panel's one typographic flourish), plain sans description, actions on the right.
export function PageHeader({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-foreground text-[30px] leading-[1.15] font-semibold tracking-[-0.01em]">
          {title}
        </h1>
        {description ? <p className="text-muted-foreground mt-1.5 max-w-2xl text-[14px] leading-relaxed">{description}</p> : null}
        {children}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </header>
  )
}
