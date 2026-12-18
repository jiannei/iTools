import { inspect, transform, type Issue, type Operation } from './transform'

export type Job = { text: string; operation?: Operation; indent?: number }
export type Result =
  | { type: 'summary'; bytes: number; issue?: Issue }
  | { type: 'replacement'; text: string }
  | { type: 'error'; message: string }

export function processJob({ text, operation, indent }: Job): Result {
  try {
    if (operation) return { type: 'replacement', text: transform(text, operation, indent) }
    return {
      type: 'summary',
      bytes: new TextEncoder().encode(text).length,
      issue: text ? inspect(text) : undefined,
    }
  } catch (error) {
    return { type: 'error', message: error instanceof Error ? error.message : 'JSON 处理失败' }
  }
}
