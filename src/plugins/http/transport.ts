import { invoke } from '@tauri-apps/api/core'
import { native } from '../../core/platform'
import type { Payload } from './request'

type Reply = {
  status: number
  headers: [string, string][]
  body: string
  bytes: number
}
export type Result = Reply & { elapsed: number }

async function desktop(request: Payload, signal: AbortSignal) {
  const id = crypto.randomUUID()
  const cancel = () => void invoke('cancel_http', { id }).catch(() => {})
  signal.addEventListener('abort', cancel)
  try {
    return await invoke<Reply>('send_http', { id, request })
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

async function browser(request: Payload, signal: AbortSignal): Promise<Reply> {
  const timeout = AbortSignal.timeout(30000)
  const res = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body || undefined,
    signal: AbortSignal.any([signal, timeout]),
    credentials: 'omit',
    redirect: 'manual',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (res.type === 'opaqueredirect') throw new Error('浏览器无法显示重定向响应，请使用桌面端')
  const reader = res.body?.getReader()
  const decoder = new TextDecoder()
  let body = '',
    bytes = 0
  if (reader) {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.length
      if (bytes > 5 * 1024 * 1024) {
        void reader.cancel()
        throw new Error('响应超过 5 MiB，已停止读取')
      }
      body += decoder.decode(chunk.value, { stream: true })
    }
    body += decoder.decode()
  }
  return { status: res.status, headers: [...res.headers], body, bytes }
}

export async function send(request: Payload, signal: AbortSignal): Promise<Result> {
  const start = performance.now()
  try {
    const result = await (native ? desktop : browser)(request, signal)
    return { ...result, elapsed: Math.round(performance.now() - start) }
  } catch (error) {
    if (!native && error instanceof TypeError)
      throw new Error('网络请求失败，请检查地址和跨域设置，或使用桌面端')
    if (error instanceof DOMException && error.name === 'TimeoutError')
      throw new Error('请求超时（30 秒）')
    throw error
  }
}
