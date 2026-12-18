import { Braces } from 'lucide-react'
import { jsonListing } from '../catalog'
import { operations } from './actions'
import { sample } from './sample'
import { lazy } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '../../core/host'

export const name = 'json'
export const inject = ['commands', 'views']
// Undoing a removal re-registers the view without replacing the editor in memory.
const Editor = lazy(() => import('./Editor'))
export function apply(ctx: Context) {
  ctx.effect(() => ctx.views.register('json.editor', Editor))
  ctx.effect(() =>
    ctx.commands.register({
      id: jsonListing.command,
      title: 'JSON 工具',
      icon: Braces,
      label: 'JSON',
      detail: '格式化、压缩、转义与修复',
      sample,
      actions: operations,
      keywords: jsonListing.keywords,
      accepts: ({ text, filename }) =>
        !!filename || /^\s*[[{"\d-]|^\s*(true|false|null)\s*$/.test(text),
      execute: (input, action) => ctx.views.open({ id: 'json.editor', input, action }),
    }),
  )
}
