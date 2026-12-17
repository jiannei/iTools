import { Suspense, useEffect, useRef, useState, useCallback } from 'react'
import { Search, CornerDownLeft, FolderOpen, X } from 'lucide-react'
import type { Context } from '@deepseek-ai/cordis'
import type { Input, Route } from './core/host'
import { hide, resize, shortcutReady, native } from './core/platform'

export default function App({ host }: { host: Context }) {
  const [route, setRoute] = useState<Route>()
  const [active, setActive] = useState(false)
  const [drag, setDrag] = useState(false)
  const [query, setQuery] = useState('')
  const [ready, setReady] = useState<boolean>()
  const [toast, setToast] = useState('')
  const timer = useRef<number>(0)
  const input = useRef<HTMLInputElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const notify = useCallback((text: string) => {
    clearTimeout(timer.current)
    setToast(text)
    timer.current = window.setTimeout(() => setToast(''), 2400)
  }, [])
  const openFile = useCallback(() => file.current?.click(), [])
  const back = useCallback(() => {
    setActive(false)
    setQuery('')
    setToast('')
  }, [])
  const commands = [...host.commands.items.values()]
  const q = query.trim().toLowerCase()
  const match = commands.find((c) => c.keywords.some((k) => k.includes(q)))
  const Page = route && host.views.pages.get(route.id)
  const hasRoute = !!route
  function send(data: Input) {
    const target = commands.find((c) => c.accepts(data))
    if (!target) return false
    target.execute(data)
    return true
  }
  async function load(f?: File) {
    if (!f) return
    if (!/\.json$/i.test(f.name)) return notify('请选择 .json 文件')
    try {
      send({ text: await f.text(), filename: f.name })
    } catch {
      notify('文件读取失败')
    }
  }
  useEffect(() => {
    // oxlint-disable-next-line react/immutability -- 在外部 Cordis 服务上注册页面打开回调。
    host.views.open = (next) => {
      setRoute((old) => (old?.id === next.id && !next.input ? old : next))
      setActive(true)
      setToast('')
    }
    shortcutReady().then(setReady)
    const startup = import.meta.env.VITE_START_COMMAND
    if (startup) host.commands.items.get(startup)?.execute()
    return () => {
      clearTimeout(timer.current)
    }
  }, [host])
  useEffect(() => {
    if (active || hasRoute) void resize(active)
  }, [active, hasRoute])
  useEffect(() => {
    const focus = () => {
      if (!active) input.current?.focus()
    }
    focus()
    const key = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        openFile()
      } else if (!active && e.key === 'Escape') {
        if (input.current?.value) setQuery('')
        else hide()
      }
    }
    window.addEventListener('focus', focus)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('focus', focus)
      window.removeEventListener('keydown', key)
    }
  }, [active, openFile])
  return (
    <main
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrag(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
      }}
      onDropCapture={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault()
          e.stopPropagation()
          setDrag(false)
          void load(e.dataTransfer.files[0])
        }
      }}
    >
      <input
        hidden
        ref={file}
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          void load(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {!active && (
        <section className="launcher">
          <div className="query">
            <Search size={25} strokeWidth={1.8} />
            <input
              ref={input}
              autoFocus
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索工具或粘贴 JSON"
              onPaste={(e) => {
                const text = e.clipboardData.getData('text')
                if (send({ text })) e.preventDefault()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  if (match) match.execute()
                  else send({ text: query })
                }
              }}
            />
            {query && (
              <button
                aria-label="清除搜索"
                onClick={() => {
                  setQuery('')
                  input.current?.focus()
                }}
              >
                <X />
              </button>
            )}
            <span className="wordmark">iTools</span>
          </div>
          <div className="items">
            <h2>{query ? '搜索结果' : '常用工具'}</h2>
            {match ? (
              <button className="entry" onClick={() => match.execute()}>
                <span className="badge">{match.icon}</span>
                <span>
                  <strong>{match.title}</strong>
                  <small>{match.detail}</small>
                </span>
                <span className="spacer" />
                <kbd>
                  打开 <CornerDownLeft size={14} />
                </kbd>
              </button>
            ) : (
              <div className="no-match">没有匹配的工具</div>
            )}
          </div>
          <footer>
            <button onClick={openFile}>
              <FolderOpen />
              打开文件 <kbd>⌘ O</kbd>
            </button>
            <span className="spacer" />
            {native && ready !== undefined && (ready ? '⌥ Space 唤醒' : '⌥ Space 已被占用')}
          </footer>
        </section>
      )}
      {Page && (
        <div hidden={!active} className="page">
          <Suspense fallback={<p>正在加载…</p>}>
            {/* oxlint-disable-next-line react/static-components -- Page 来自插件注册表，组件在注册时创建。 */}
            <Page
              input={route?.input}
              active={active}
              openFile={openFile}
              back={back}
              notify={notify}
            />
          </Suspense>
        </div>
      )}
      {drag && <div className="drop">松开以打开 JSON 文件</div>}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </main>
  )
}
