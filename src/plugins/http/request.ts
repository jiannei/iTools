import { appendBearer } from './credentials'

export const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
export type Method = (typeof methods)[number]
export type Pair = { key: string; value: string; enabled: boolean }
export type Draft = {
  method: Method
  url: string
  params: Pair[]
  headers: Pair[]
  body: string
  token?: string
}
export type Payload = {
  method: Method
  url: string
  headers: [string, string][]
  body: string
}

export const pair = (key = '', value = ''): Pair => ({ key, value, enabled: true })
export const hasBody = (method: Method) => method !== 'GET' && method !== 'HEAD'

export { hasCredentials, isSensitiveKey, originOf, withoutCredentials } from './credentials'

export function paramsOf(url: string) {
  const path = url.split('#')[0]
  const at = path.indexOf('?')
  if (at === -1) return []
  return [...new URLSearchParams(path.slice(at + 1))].map(([k, v]) => pair(k, v))
}
export function withParams(url: string, params: Pair[]) {
  const query = new URLSearchParams()
  for (const { key, value, enabled } of params) if (enabled && key) query.append(key, value)
  const hash = url.indexOf('#')
  return (
    url.split(/[?#]/)[0] +
    (query.size ? '?' + query.toString() : '') +
    (hash < 0 ? '' : url.slice(hash))
  )
}
export function editDraft(current: Draft, changes: Partial<Draft>): Draft {
  const next = { ...current, ...changes }
  if (changes.url !== undefined) {
    // The URL contains enabled rows only. Fill their slots in order so a
    // path edit keeps disabled rows in place even with duplicate names.
    const active = paramsOf(next.url)
    const rows: Pair[] = []
    let index = 0
    for (const row of current.params) {
      if (!row.enabled) rows.push(row)
      else if (index < active.length) rows.push(active[index++])
    }
    next.params = rows.concat(active.slice(index))
  } else if (changes.params) next.url = withParams(current.url, changes.params)
  return next
}

export function draft(url = ''): Draft {
  return {
    method: 'GET',
    url,
    params: paramsOf(url),
    headers: [pair('Accept', 'application/json')],
    body: '',
  }
}

export function validateUrl(value: string) {
  if (!/^https?:\/\/\S+$/i.test(value) || !URL.canParse(value))
    throw new Error('请输入完整的 HTTP 或 HTTPS 地址')
  const url = new URL(value)
  if (url.username || url.password) throw new Error('请移除地址中的账号和密码')
}
export function payload(d: Draft): Payload {
  const url = d.url.trim()
  validateUrl(url)
  const headers: [string, string][] = []
  for (const h of d.headers) {
    if (!h.enabled || (!h.key && !h.value)) continue
    const key = h.key.trim()
    if (!/^[A-Za-z0-9!#$%&'*+.^_|~-]+$/.test(key) || /[\r\n\0]/.test(h.value))
      throw new Error('请检查请求头名称和值')
    if (/^(host|transfer-encoding|content-length)$/i.test(key))
      throw new Error('请移除客户端自动设置的请求头 ' + key)
    headers.push([key, h.value.trim()])
  }
  const body = hasBody(d.method) ? d.body : ''
  appendBearer(headers, d.token)
  if (body && !headers.some(([name]) => name.toLowerCase() === 'content-type'))
    headers.push(['Content-Type', 'application/json'])
  return { url, method: d.method, headers, body }
}

// Parse a small subset of shell quoting as text. Never execute a command or
// expand variables, substitutions, or references to local files.
const ansiEscapes: Record<string, string> = {
  n: '\n',
  r: '\r',
  t: '\t',
  b: '\b',
  f: '\f',
  v: '\v',
  a: '\x07',
  e: '\x1b',
  '\\': '\\',
  "'": "'",
  '"': '"',
  '?': '?',
}
function words(source: string) {
  const result: string[] = []
  let quote = '',
    word = '',
    started = false
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (!quote && /\s/.test(c)) {
      if (started) result.push(word)
      word = ''
      started = false
    } else if (!quote && c === '$' && source[i + 1] === "'") {
      quote = "$'"
      started = true
      i++
    } else if (quote === "$'") {
      if (c === "'") quote = ''
      else if (c === '\\') {
        const escaped = ansiEscapes[source[++i]]
        if (escaped === undefined) throw new Error("暂不支持此 cURL $'…' 转义，请改用普通引号")
        word += escaped
      } else word += c
    } else if (c === '\\' && quote !== "'") {
      const next = source[++i]
      if (next === undefined) throw new Error('cURL 转义不完整')
      if (next === '\n') continue
      if (quote && !['"', '\\', '$', '\x60'].includes(next)) word += '\\'
      word += next
      started = true
    } else if (!quote && (c === '"' || c === "'")) {
      quote = c
      started = true
    } else if (c === quote) quote = ''
    else {
      if (!quote && /[|;&<>]/.test(c)) throw new Error('请用引号包裹 URL，并且一次只导入一条请求')
      word += c
      started = true
    }
  }
  if (quote) throw new Error('请检查 cURL 引号是否成对')
  if (started) result.push(word)
  return result
}

export function parseCurl(text: string): Draft {
  const args = words(text.trim().replace(/\r\n/g, '\n'))
  if (args.shift() !== 'curl') throw new Error('请粘贴以 curl 开头的命令')
  let url = '',
    method = '',
    json = false,
    body: string | undefined
  const headers: Pair[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    const option = arg.startsWith('--') ? arg.split('=')[0] : arg.slice(0, 2)
    function value(allowEmpty = false) {
      const val =
        arg === option ? args[++i] : arg.slice(option.length + (option.startsWith('--') ? 1 : 0))
      if (val === undefined || (!allowEmpty && val === '')) throw new Error('cURL 选项缺少值')
      return val
    }
    if (['-s', '--silent', '--compressed', '-L', '--location'].includes(arg)) continue
    if (option === '-X' || option === '--request') method = value().toUpperCase()
    else if (option === '-H' || option === '--header') {
      const raw = value(),
        colon = raw.indexOf(':')
      if (colon < 1) throw new Error('请检查 cURL 请求头')
      const name = raw.slice(0, colon).trim()
      if (!/^(content-length|host|transfer-encoding|accept-encoding)$/i.test(name))
        headers.push(pair(name, raw.slice(colon + 1).trim()))
    } else if (['-d', '--data', '--data-raw', '--data-binary', '--json'].includes(option)) {
      if (body !== undefined) throw new Error('暂不支持合并多个请求体')
      json = option === '--json'
      body = value(true)
      if (body.startsWith('@') && option !== '--data-raw') throw new Error('不支持读取本地文件')
    } else if (option === '--url' || !arg.startsWith('-')) {
      if (url) throw new Error('一次只能导入一个地址')
      url = arg === '--url' || arg.startsWith('--url=') ? value() : arg
    } else throw new Error('暂不支持此 cURL 选项：' + option)
  }
  validateUrl(url)
  const verb = methods.find((m) => m === (method || (body === undefined ? 'GET' : 'POST')))
  if (!verb || (body && !hasBody(verb))) throw new Error('不支持此请求方法或请求体')
  if (body !== undefined && !headers.some((h) => h.key.toLowerCase() === 'content-type'))
    headers.push(
      pair('Content-Type', json ? 'application/json' : 'application/x-www-form-urlencoded'),
    )
  if (json && !headers.some((h) => h.key.toLowerCase() === 'accept'))
    headers.push(pair('Accept', 'application/json'))
  return { ...draft(url), method: verb, headers, body: body ?? '' }
}
