import { Braces, ListIndentIncrease, Minimize2, Quote, WandSparkles } from 'lucide-react'
import type { Plugin } from '@deepseek-ai/cordis'

export interface Release {
  version: string
  load: () => Promise<Plugin>
}

const raw = '{"app":"iTools","id":9223372036854775807,"local":true}'
const pretty = `{
  "app": "iTools",
  "id": 9223372036854775807,
  "local": true
}`

// These read-only examples belong to the listing. Opening a preview must not load the plugin.
export const jsonListing = {
  id: 'json',
  artwork: new URL('../assets/json-stack.svg', import.meta.url).href,
  title: 'JSON 插件',
  icon: Braces,
  category: '开发工具',
  command: 'json.open',
  description: '格式化、压缩、转义与修复 JSON，保留大整数精度。',
  version: '0.1.0',
  notes: [
    '在本地处理 JSON，保留大整数、重复键和数字的原始写法。',
    '大文档在后台校验和转换，减少编辑时的卡顿。',
  ],
  keywords: ['json', '格式化', '压缩', '转义', '修复', '校验', '解析', '去转义'],
  previews: [
    {
      id: 'pretty',
      title: '格式化',
      icon: ListIndentIncrease,
      caption: '展开层级，保留大整数精度',
      before: raw,
      after: pretty,
    },
    {
      id: 'repair',
      title: '修复',
      icon: WandSparkles,
      caption: '补全引号，移除多余的逗号',
      before: "{app:'iTools', local:true,}",
      after: '{\n  "app": "iTools",\n  "local": true\n}',
    },
    {
      id: 'minify',
      title: '压缩',
      icon: Minimize2,
      caption: '移除多余空白，压缩为单行',
      before: pretty,
      after: raw,
    },
    {
      id: 'escape',
      title: '转义',
      icon: Quote,
      caption: '把 JSON 转换成可嵌入的字符串',
      before: '{"app":"iTools","local":true}',
      after: JSON.stringify('{"app":"iTools","local":true}'),
    },
  ] as const,
  load: () => import('./json'),
}

// Only bundled modules can be installed. Retain a previous loader when offering
// an optional upgrade from that release, otherwise restore the current build.
export type Listing = Omit<typeof jsonListing, 'load'> & Release & { previous?: Release[] }
export const catalog: Listing[] = [jsonListing]
