import { lazy } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '../../core/host'

export const name = 'json'
export const inject = ['commands', 'views']
export function apply(ctx: Context) {
  ctx.effect(() =>
    ctx.views.register(
      'json.editor',
      lazy(() => import('./Editor')),
    ),
  )
  ctx.effect(() =>
    ctx.commands.register({
      id: 'json.open',
      title: 'JSON 工具',
      icon: 'JSON',
      detail: '格式化、压缩、转义与修复',
      keywords: ['json', '格式化', '压缩', '转义', '修复', '校验', '解析', '去转义'],
      accepts: ({ text, filename }) =>
        !!filename || /^[\s]*[\[{"\d-]|^\s*(true|false|null)\s*$/.test(text),
      execute: (input) => ctx.views.open({ id: 'json.editor', input }),
    }),
  )
}
