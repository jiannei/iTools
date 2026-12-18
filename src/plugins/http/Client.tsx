import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Send,
  Square,
  SquareTerminal,
  Star,
} from 'lucide-react'
import { Button } from '../../components/ui/button'
import logo from '../../../src-tauri/icons/source.svg'
import { copy, resize } from '../../core/platform'
import type { PageProps } from '../../core/host'
import {
  draft,
  editDraft,
  hasBody,
  methods,
  parseCurl,
  payload,
  validateUrl,
  type Draft,
  type Method,
} from './request'
import {
  credentialPrompt,
  trackCredentials,
  withoutCredentials,
  type CredentialChoice,
} from './credentials'
import { forRecord, readRecords, writeRecords, type Collection, type Entry } from './records'
import { send, type Result } from './transport'
import { RequestPanel, ResponsePanel, type Tab } from './Panels'
import { Library } from './Library'
import { RequestDialog, type Overlay } from './RequestDialog'
import './http.css'

const suggestedTab = (d: Draft) => (hasBody(d.method) ? 'body' : 'params')
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function Client({ active, input, back, notify }: PageProps) {
  const [editor, setEditor] = useState(() => trackCredentials(draft()))
  const req = editor.draft
  const [edited, setEdited] = useState(false)
  const [sidebar, setSidebar] = useState(true)
  const [collection, setCollection] = useState<Collection>('favorites')
  const [tab, setTab] = useState<Tab | undefined>('params')
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modal, setModal] = useState<Overlay>()
  const [favorites, setFavorites] = useState(() => readRecords('favorites'))
  const [history, setHistory] = useState(() => readRecords('history'))
  const persisted = useRef(history)
  useEffect(() => {
    if (history === persisted.current) return
    try {
      writeRecords('history', history)
      persisted.current = history
    } catch {
      notify('本地存储写入失败，历史变更仅在本次会话可用')
    }
  }, [history, notify])
  const [selected, setSelected] = useState<string>()
  const [revision, setRevision] = useState(0)
  const url = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController>(null)
  const current = favorites.find((e) => e.id === selected)

  function cancel() {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
  }
  function load(d: Draft, id?: string) {
    cancel()
    setRevision((n) => n + 1)
    setEditor(trackCredentials(d))
    setEdited(false)
    setSelected(id)
    setModal(undefined)
    setResult(undefined)
    setError('')
    setTab(sidebar || d.body ? suggestedTab(d) : undefined)
    url.current?.focus()
  }
  function importText(text: string) {
    try {
      load(/^curl\s/.test(text) ? parseCurl(text) : draft(text))
    } catch (e) {
      notify(message(e))
    }
  }
  const importInput = useEffectEvent(importText)
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- 消费启动器新传入的粘贴内容，普通切换保留原草稿。
    if (input) importInput(input.text.trim())
  }, [input])
  useEffect(() => {
    if (active) void resize(sidebar ? 'library' : 'http')
  }, [active, sidebar])
  useEffect(() => {
    if (!active) return
    url.current?.focus()
    return () => pending.current?.abort()
  }, [active])
  function update(changes: Partial<Draft>) {
    setEditor((old) => trackCredentials(editDraft(old.draft, changes), old))
    setEdited(true)
  }
  function save(name: string, group: string, withBody: boolean, id?: string) {
    if (!name) throw new Error('请输入收藏名称')
    const entry = {
      id: id ?? crypto.randomUUID(),
      name,
      group,
      request: forRecord(req, 'favorites', withBody),
      date: Date.now(),
    }
    const next = [entry, ...favorites.filter((e) => e.id !== id)]
    writeRecords('favorites', next)
    setFavorites(next)
    setSelected(entry.id)
    setCollection('favorites')
    setModal(undefined)
    notify('已保存收藏')
  }
  function remove(id?: string) {
    try {
      if (collection === 'favorites') {
        const next = favorites.filter((e) => e.id !== id)
        writeRecords('favorites', next)
        setFavorites(next)
      } else {
        const next = id ? history.filter((e) => e.id !== id) : []
        writeRecords('history', next)
        persisted.current = next
        setHistory(next)
      }
      if (id === selected || (!id && !current)) setSelected(undefined)
    } catch {
      notify('无法删除本地记录，请重试')
    }
  }
  function bookmark() {
    try {
      validateUrl(req.url.trim())
      setModal('save')
    } catch (e) {
      notify(message(e))
      url.current?.focus()
    }
  }
  function record(d: Draft, status?: number) {
    const entry: Entry = {
      id: crypto.randomUUID(),
      name: '',
      request: forRecord(d, 'history', true),
      status,
      date: Date.now(),
    }
    setHistory((prev) => [entry, ...prev].slice(0, 50))
  }
  async function submit(choice?: CredentialChoice) {
    if (pending.current) return
    const snapshot = choice === 'remove' ? withoutCredentials(req) : req
    let request
    try {
      request = payload(snapshot)
    } catch (e) {
      notify(message(e))
      return
    }
    const approved = choice === 'include' && typeof modal === 'object' ? modal : undefined
    const prompt = credentialPrompt(request, editor.origin, approved)
    if (prompt) {
      setModal(prompt)
      return
    }
    setModal(undefined)
    if (choice === 'remove') setEditor(trackCredentials(snapshot))
    const controller = new AbortController()
    pending.current = controller
    setEdited(false)
    setBusy(true)
    setError('')
    setResult(undefined)
    let status: number | undefined
    try {
      const reply = await send(request, controller.signal)
      if (!controller.signal.aborted) {
        status = reply.status
        setResult(reply)
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e))
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
        if (!controller.signal.aborted) record(snapshot, status)
      }
    }
  }
  async function copyText(text: string) {
    try {
      await copy(text)
      notify('已复制')
    } catch {
      notify('无法写入剪贴板')
    }
  }
  function leave() {
    cancel()
    setModal(undefined)
    back()
  }
  const key = useEffectEvent((e: KeyboardEvent) => {
    if (e.isComposing || modal || e.defaultPrevented) return
    if (e.key === 'Escape') {
      if (
        e.target instanceof Element &&
        e.target.closest('.cm-editor')?.querySelector('.cm-search')
      )
        return
      leave()
    } else if (e.ctrlKey || e.metaKey) {
      if (e.key === 'Enter') void submit()
      else if (e.key.toLowerCase() === 's') bookmark()
      else if (e.key.toLowerCase() === 'l') url.current?.select()
      else return
    } else return
    e.preventDefault()
    e.stopPropagation()
  })
  useEffect(() => {
    if (!active) return
    const handler = (e: KeyboardEvent) => key(e)
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [active])

  const sideLabel = sidebar ? '收起侧栏' : '展开侧栏'
  const bookmarkLabel = current ? '更新收藏' : '收藏请求'
  const newRequest = () => load(draft())
  return (
    <section
      className={sidebar ? 'http-client http-library glass' : 'http-client http-quick'}
      aria-label="HTTP 请求"
    >
      {sidebar && (
        <Library
          key={collection}
          collection={collection}
          switchTo={setCollection}
          entries={collection === 'favorites' ? favorites : history}
          selected={selected}
          load={(entry) => load(entry.request, entry.id)}
          create={newRequest}
          leave={leave}
          remove={remove}
        />
      )}
      <div className="http-main">
        <header className={sidebar ? '' : 'glass'} data-tauri-drag-region>
          {!sidebar && (
            <>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={leave}
                aria-label="返回启动器"
                title="返回启动器 Esc"
              >
                <ChevronLeft />
              </Button>
              <img src={logo} draggable={false} alt="" data-tauri-drag-region />
              <strong data-tauri-drag-region>iTools</strong>
            </>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              if (!tab) setTab(suggestedTab(req))
              setSidebar(!sidebar)
            }}
            aria-label={sideLabel}
            title={sideLabel}
            aria-expanded={sidebar}
          >
            {sidebar ? <PanelLeftClose /> : <PanelLeftOpen />}
          </Button>
          {sidebar && <Globe size={17} />}
          <h1 data-tauri-drag-region title={current?.name}>
            {current?.name || 'HTTP 请求'}
          </h1>
          <div className="spacer" data-tauri-drag-region />
          {!sidebar && (
            <Button
              variant="ghost"
              size="sm"
              aria-label="新建请求"
              title="新建请求"
              onClick={newRequest}
            >
              <Plus />
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-label="导入 cURL"
            title="导入 cURL"
            onClick={() => setModal('import')}
          >
            <SquareTerminal />
            <span>导入 cURL</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="http-star"
            aria-label={bookmarkLabel}
            title={bookmarkLabel + ' ⌘ S'}
            onClick={bookmark}
          >
            <Star fill={current ? 'currentColor' : 'none'} />
            <span>{current ? '已收藏' : '收藏请求'}</span>
          </Button>
        </header>
        <div className={'http-work ' + (sidebar ? '' : 'glass')}>
          <div className="http-address">
            <div>
              <label data-method={req.method}>
                {req.method}
                <ChevronDown size={14} />
                <select
                  aria-label="请求方法"
                  value={req.method}
                  onChange={(e) => {
                    const method = e.target.value as Method
                    update({ method })
                    if (hasBody(method)) setTab('body')
                    else if (tab === 'body') setTab(sidebar ? 'params' : undefined)
                  }}
                >
                  {methods.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <input
                ref={url}
                aria-label="请求地址"
                spellCheck={false}
                placeholder="输入请求地址，或粘贴 cURL"
                autoComplete="off"
                value={req.url}
                onChange={(e) => update({ url: e.target.value })}
                onPaste={(e) => {
                  const text = e.clipboardData.getData('text').trim()
                  if (/^curl\s/.test(text)) {
                    e.preventDefault()
                    importText(text)
                  }
                }}
              />
            </div>
            <Button
              onClick={busy ? cancel : () => void submit()}
              title={busy ? '取消请求' : '发送请求 ⌘ ↵'}
            >
              {busy ? (
                <>
                  <Square />
                  取消
                </>
              ) : (
                <>
                  <Send />
                  发送
                </>
              )}
            </Button>
          </div>
          <div className="http-panels">
            <RequestPanel
              key={revision}
              draft={req}
              update={update}
              tab={tab}
              choose={(t) => setTab(t === tab ? undefined : t)}
              compact={!sidebar}
              copyText={copyText}
              notify={notify}
            />
            <ResponsePanel
              result={result}
              error={error}
              busy={busy}
              edited={edited}
              copyText={copyText}
            />
          </div>
        </div>
      </div>
      {active && modal && (
        <RequestDialog
          key={typeof modal === 'object' ? 'credentials' : modal}
          mode={modal}
          close={() => setModal(undefined)}
          draft={req}
          current={current}
          favorites={favorites}
          save={save}
          load={load}
          confirm={submit}
        />
      )}
    </section>
  )
}
