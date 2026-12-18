import { ListIndentIncrease, Minimize2, Quote, RemoveFormatting, WandSparkles } from 'lucide-react'
import type { Operation } from './transform'

export const operations = [
  { id: 'pretty', title: '格式化', icon: ListIndentIncrease, shortcut: '⌘ Enter' },
  { id: 'minify', title: '压缩', icon: Minimize2, shortcut: '⇧ ⌘ Enter' },
  { id: 'repair', title: '修复', icon: WandSparkles },
  { id: 'escape', title: '转义', icon: Quote },
  { id: 'unescape', title: '去转义', icon: RemoveFormatting },
] satisfies { id: Operation; title: string; icon: typeof Quote; shortcut?: string }[]
