import { getAccessToken } from '@/lib/auth-token'
import { ApiError } from '@/lib/api'

export const MAX_PDF_MB = 30

// Sends a lesson's PDF to the API (which keeps it in private Bunny Storage), reporting progress.
// XMLHttpRequest rather than fetch, because fetch can't report upload progress.
export async function uploadLessonPdf(lessonId: string, file: File, onProgress: (percent: number) => void): Promise<void> {
  const token = await getAccessToken()
  const base = import.meta.env.VITE_API_URL.replace(/\/+$/, '')
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', `${base}/v1/admin/lessons/${lessonId}/pdf`)
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('Content-Type', 'application/pdf')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      let code = 'HTTP_ERROR'
      let message = `Upload failed (${xhr.status})`
      try {
        const body = JSON.parse(xhr.responseText) as { error?: { code?: string; message?: string } }
        code = body.error?.code ?? code
        message = body.error?.message ?? message
      } catch {
        // Not JSON: keep the generic message.
      }
      if (xhr.status === 413) message = `The PDF is too big. The limit is ${MAX_PDF_MB} MB.`
      reject(new ApiError(xhr.status, code, message))
    }
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', 'Could not reach the FLP server. Check your internet and try again.'))
    xhr.send(file)
  })
}
