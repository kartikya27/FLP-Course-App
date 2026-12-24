import { Fragment } from 'react'

const URL_PATTERN = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g

// Message text with web links made clickable (http and https only).
export function Linkified({ text }: { text: string }) {
  const parts = text.split(URL_PATTERN)
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a key={i} href={part} target="_blank" rel="noreferrer noopener" className="text-primary break-all underline underline-offset-2">
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  )
}
