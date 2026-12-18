import { useMemo, useState } from 'react'
import {
  Braces,
  CircleAlert,
  Copy,
  KeyRound,
  List,
  LoaderCircle,
  Plus,
  Send,
  SlidersHorizontal,
  WandSparkles,
  X,
} from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Kbd } from '../../components/ui/kbd'
import { hasBody, pair, type Draft, type Pair } from './request'
import type { Result } from './transport'
import { transform } from '../json/transform'
import { Code } from './Code'

const fields = [
  ['params', '参数', SlidersHorizontal],
  ['headers', '请求头', List],
  ['body', '请求体', Braces],
  ['auth', '认证', KeyRound],
] as const
export type Tab = (typeof fields)[number][0]
type Shared = { copyText(value: string): void; notify(message: string): void }

function Pairs({
  headers,
  items,
  onChange,
}: {
  headers: boolean
  items: Pair[]
  onChange(items: Pair[]): void
}) {
  const label = headers ? '请求头' : '参数'
  const rows = items.length ? items : [pair()]
  const update = (i: number, patch: Partial<Pair>) =>
    onChange(rows.map((row, index) => (i === index ? { ...row, ...patch } : row)))
  return (
    <div className="http-pairs">
      {rows.map((p, i) => (
        <div className="http-row" key={i}>
          <input
            type="checkbox"
            checked={p.enabled}
            aria-label={'启用' + label + (i + 1)}
            onChange={(e) => update(i, { enabled: e.target.checked })}
          />
          <input
            spellCheck={false}
            disabled={!p.enabled}
            aria-label={label + '名' + (i + 1)}
            placeholder={label + '名'}
            value={p.key}
            onChange={(e) => update(i, { key: e.target.value })}
          />
          <input
            spellCheck={false}
            disabled={!p.enabled}
            aria-label={label + '值' + (i + 1)}
            placeholder="值"
            value={p.value}
            onChange={(e) => update(i, { value: e.target.value })}
          />
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={'删除' + label + (i + 1)}
            onClick={() => onChange(items.filter((_, j) => i !== j))}
          >
            <X />
          </Button>
        </div>
      ))}
      <Button
        variant="ghost"
        size="sm"
        className="http-add"
        onClick={() => onChange([...rows, pair()])}
      >
        <Plus />
        添加{label}
      </Button>
    </div>
  )
}
export function RequestPanel({
  draft,
  update,
  tab,
  choose,
  compact,
  copyText,
  notify,
}: Shared & {
  draft: Draft
  update(p: Partial<Draft>): void
  tab?: Tab
  choose(t: Tab): void
  compact: boolean
}) {
  const panel = tab && (
    <div className="http-fields">
      {(tab === 'params' || tab === 'headers') && (
        <Pairs
          key={tab}
          headers={tab === 'headers'}
          items={draft[tab]}
          onChange={(rows) => update(tab === 'params' ? { params: rows } : { headers: rows })}
        />
      )}
      {tab === 'auth' && (
        <label className="http-auth">
          Bearer Token
          <input
            type="password"
            autoComplete="off"
            aria-label="Bearer Token"
            value={draft.token ?? ''}
            placeholder="仅用于当前请求，不写入记录"
            onChange={(e) => update({ token: e.target.value })}
          />
        </label>
      )}
      {tab === 'body' && (
        <>
          <div className="http-aux">
            <Braces /> {hasBody(draft.method) ? 'JSON / 文本' : draft.method + ' 不发送请求体'}
            <div className="spacer" />
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                try {
                  update({ body: transform(draft.body, 'pretty') })
                } catch {
                  notify('JSON 格式错误，无法格式化')
                }
              }}
            >
              <WandSparkles />
              格式化
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="复制请求体"
              onClick={() => copyText(draft.body)}
            >
              <Copy />
            </Button>
          </div>
          <Code value={draft.body} onChange={(body) => update({ body })} />
        </>
      )}
    </div>
  )
  return (
    <section className="http-request" aria-label="请求配置" data-tab={tab}>
      <div className="http-bar">
        {fields.map(([id, title, Icon]) => {
          const count =
            id === 'params' || id === 'headers'
              ? draft[id].filter((p) => p.enabled && p.key).length
              : 0
          return (
            <Button
              key={id}
              variant="ghost"
              size="sm"
              aria-pressed={tab === id}
              aria-label={title}
              onClick={() => choose(id)}
            >
              {compact && <Icon />}
              {title}
              {count > 0 && <span className="http-count">{count}</span>}
              {((id === 'body' && draft.body && hasBody(draft.method)) ||
                (id === 'auth' && draft.token)) && <i className="http-dot" />}
            </Button>
          )
        })}
      </div>
      {panel}
    </section>
  )
}

const messages: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  204: 'No Content',
  301: 'Moved Permanently',
  302: 'Found',
  304: 'Not Modified',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Unavailable',
  504: 'Gateway Timeout',
}
function display(value: string) {
  if (value.length > 250000 || !/^\s*[[{]/.test(value)) return value
  try {
    return transform(value, 'pretty')
  } catch {
    return value
  }
}
function size(bytes: number) {
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MiB'
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KiB'
  return bytes + ' B'
}

export function ResponsePanel({
  result,
  error,
  busy,
  edited,
  copyText,
}: {
  result?: Result
  error: string
  busy: boolean
  edited: boolean
  copyText: Shared['copyText']
}) {
  const [headers, setHeaders] = useState(false)
  const [raw, setRaw] = useState(false)
  const formatted = useMemo(() => display(result?.body ?? ''), [result])
  const body = raw ? result?.body : formatted
  const status = result?.status ?? 0
  return (
    <section className="http-response" aria-label="响应">
      <div className="http-bar">
        <Button variant="ghost" size="sm" aria-pressed={!headers} onClick={() => setHeaders(false)}>
          响应体
        </Button>
        <Button variant="ghost" size="sm" aria-pressed={headers} onClick={() => setHeaders(true)}>
          响应头
        </Button>
        <div className="spacer" />
        {result && (
          <div className="http-stats" aria-live="polite">
            <b className={status >= 400 ? 'failed' : status >= 300 ? 'redirect' : ''}>
              {status} <span>{messages[status]}</span>
            </b>
            <span>{result.elapsed} ms</span>
            <span>{size(result.bytes)}</span>
          </div>
        )}
        {result && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="复制响应"
            title="复制响应"
            onClick={() =>
              copyText(headers ? result.headers.map((h) => h.join(': ')).join('\n') : (body ?? ''))
            }
          >
            <Copy />
          </Button>
        )}
      </div>
      {edited && (busy || result || error) && (
        <div className="http-aux http-stale" role="status">
          <CircleAlert />
          {busy ? '请求已修改，正在等待原请求返回' : '请求已修改，以下为上次发送的结果'}
        </div>
      )}
      {busy ? (
        <div className="http-empty" role="status">
          <LoaderCircle className="animate-spin" />
          正在请求…
        </div>
      ) : error ? (
        <div className="http-empty failed" role="alert">
          <CircleAlert />
          {error}
        </div>
      ) : !result ? (
        <div className="http-empty">
          <Send />
          <strong>等待发送请求</strong>
          <span>
            输入地址后按 <Kbd>⌘</Kbd> <Kbd>↵</Kbd> 发送
          </span>
        </div>
      ) : headers ? (
        <div className="http-heads">
          {result.headers.map(([k, v], i) => (
            <div key={i}>
              <span>{k}</span>
              <span>{v}</span>
            </div>
          ))}
          {!result.headers.length && <div>无响应头</div>}
        </div>
      ) : !result.body ? (
        <div className="http-empty">无响应内容</div>
      ) : (
        <>
          {formatted !== result.body && (
            <div className="http-aux">
              <Braces />
              JSON
              <div className="spacer" />
              <Button variant="ghost" size="xs" aria-pressed={!raw} onClick={() => setRaw(false)}>
                格式化
              </Button>
              <Button variant="ghost" size="xs" aria-pressed={raw} onClick={() => setRaw(true)}>
                原文
              </Button>
            </div>
          )}
          <Code value={body ?? ''} />
        </>
      )}
    </section>
  )
}
