import type { QuizReportSummary } from '@/api/types'

// "2/3", "1/3 (+1 partly)", or "—" until the answers are marked.
export function quizScore(r: Pick<QuizReportSummary, 'status' | 'correct' | 'partly' | 'total'>): string {
  if (r.status !== 'graded' || r.correct === null) return '—'
  return `${r.correct}/${r.total}${r.partly ? ` (+${r.partly} partly)` : ''}`
}
