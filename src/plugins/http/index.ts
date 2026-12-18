import { lazy } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '../../core/host'
import { httpListing } from '../catalog'

export const name = 'http'
export const inject = ['commands', 'views']
const Client = lazy(() => import('./Client'))

export function apply(ctx: Context) {
  ctx.effect(() => ctx.views.register('http.client', Client))
  ctx.effect(() =>
    ctx.commands.register({
      id: httpListing.command,
      title: httpListing.title,
      icon: httpListing.icon,
      label: 'HTTP',
      aliases: ['API', '接口调试', 'Postman', 'cURL'],
      detail: '发送请求，查看响应、收藏和历史',
      keywords: httpListing.keywords,
      accepts: ({ text, filename }) => !filename && /^(https?:\/\/\S+$|curl\s)/i.test(text.trim()),
      execute: (input) => ctx.views.open({ id: 'http.client', input }),
    }),
  )
}
