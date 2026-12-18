import { Suspense, useEffect, useRef, useState, useCallback } from 'react'
import { PluginMarket } from './components/PluginMarket'
import { Launcher } from './components/Launcher'
import { jsonListing, type Listing } from './plugins/catalog'
import type { Installed, PluginAction, Plugins } from './core/plugins'
import type { Context } from '@deepseek-ai/cordis'
import type { Command, Input, PageProps, Route } from './core/host'
import { resize, shortcutReady, readClipboard } from './core/platform'

export default function App({
  host,
  plugins,
  failed,
}: {
  host: Context
  plugins: Plugins
  failed: string[]
}) {
  const [busy, setBusy] = useState(false)
  const [marketQuery, setMarketQuery] = useState<string | null>(
    host.commands.items.size ? null : '',
  )
  const market = marketQuery !== null
  const [routes, setRoutes] = useState<(Route & { Page: React.ComponentType<PageProps> })[]>([])
  const [removed, setRemoved] = useState<Installed>()
  const [active, setActive] = useState<string>()
  const [hasDraft, setHasDraft] = useState(false)
  const [drag, setDrag] = useState(false)
  const [ready, setReady] = useState<boolean>()
  const [toast, setToast] = useState(
    failed.length ? failed.join('、') + '未能恢复，请重新安装' : '',
  )
  const timer = useRef<number>(0)
  const loadId = useRef(0)
  const file = useRef<HTMLInputElement>(null)
  const notify = useCallback((text: string) => {
    clearTimeout(timer.current)
    setToast(text)
    timer.current = window.setTimeout(() => setToast(''), 2400)
  }, [])
  const canOpen = host.commands.items.has(jsonListing.command) && !busy
  const openFile = useCallback(() => {
    if (busy) return
    if (canOpen) file.current?.click()
    else {
      setMarketQuery('')
      notify('请先安装 JSON 插件')
    }
  }, [canOpen, busy, notify])
  const cancelLoad = useCallback(() => {
    loadId.current++
  }, [])
  const back = useCallback(
    (hasContent?: boolean) => {
      if (hasContent !== undefined) setHasDraft(hasContent)
      cancelLoad()
      setActive(undefined)
      setToast('')
    },
    [cancelLoad],
  )
  const commands = [...host.commands.items.values()]
  const finishRemoval = useCallback(() => {
    setRemoved(undefined)
    const registered = new Set(host.views.pages.keys())
    setRoutes((prev) => prev.filter((r) => registered.has(r.id)))
    if (!host.commands.items.has(jsonListing.command)) setHasDraft(false)
  }, [host])

  async function changePlugin(item: Listing, action: PluginAction) {
    if (busy) return false
    cancelLoad()
    setToast('')
    setBusy(true)
    try {
      if (action === 'install') {
        await plugins.install(item)
        setMarketQuery(null)
      } else if (action === 'uninstall' || action === 'removeWithUndo') {
        const release = plugins.release(item)
        if (!release) return false
        if (removed) finishRemoval()
        await plugins.uninstall(item)
        // Revoke commands and persistent installation immediately. Keep only the
        // hidden editor alive until undo expires, without serializing the draft.
        if (action === 'removeWithUndo') {
          setRemoved({ item, release })
        } else finishRemoval()
      } else if (action === 'update') {
        await plugins.update(item)
      } else {
        if (removed?.item !== item) return false
        await plugins.install(item, removed.release)
        setRemoved(undefined)
      }
      return true
    } catch {
      const operation =
        action === 'uninstall' || action === 'removeWithUndo'
          ? '卸载'
          : action === 'update'
            ? '更新'
            : '安装'
      notify(item.title + operation + '失败，请重试')
      return false
    } finally {
      setBusy(false)
    }
  }
  function send(data: Input) {
    if (busy) return false
    const target = commands.find((c) => c.accepts(data))
    if (!target) return false
    target.execute(data)
    return true
  }
  async function paste(command: Command, action: string) {
    const id = ++loadId.current
    try {
      const text = await readClipboard()
      if (id !== loadId.current) return
      if (!text) notify('剪贴板没有文本')
      else command.execute({ text }, action)
    } catch {
      if (id === loadId.current) notify('请在搜索栏按 ⌘ V 粘贴')
    }
  }
  async function load(f?: File) {
    if (!f || busy) return
    if (!canOpen) return openFile()
    const id = ++loadId.current
    if (!/\.json$/i.test(f.name)) return notify('请选择 .json 文件')
    try {
      const text = await f.text()
      if (id === loadId.current) send({ text, filename: f.name })
    } catch {
      if (id === loadId.current) notify('文件读取失败')
    }
  }
  useEffect(() => {
    // oxlint-disable-next-line react/immutability -- 在外部 Cordis 服务上注册页面打开回调。
    host.views.open = (next) => {
      cancelLoad()
      const Page = host.views.pages.get(next.id)
      if (!Page) return
      // Keep one mounted view per opened tool, including its unsaved draft and undo stack.
      setRoutes((prev) => {
        const old = prev.find((r) => r.id === next.id)
        const updated = { ...next, Page, input: next.input ?? old?.input }
        return old ? prev.map((r) => (r === old ? updated : r)) : [...prev, updated]
      })
      setActive(next.id)
      setToast('')
    }
    if (failed.length) timer.current = window.setTimeout(() => setToast(''), 3200)
    shortcutReady().then(setReady)
    const startup = import.meta.env.VITE_START_COMMAND
    if (startup) host.commands.items.get(startup)?.execute()
    return () => {
      cancelLoad()
      clearTimeout(timer.current)
    }
  }, [host, cancelLoad, failed])
  useEffect(() => {
    if (!active && market) void resize('market')
  }, [active, market])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.isComposing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        openFile()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [openFile])
  return (
    <main
      className={active ? 'editing' : market ? 'browsing' : 'searching'}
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
      {canOpen && (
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
      )}
      {!active && market && (
        <PluginMarket
          initialQuery={marketQuery}
          commands={commands}
          installedPlugins={plugins.list()}
          busy={busy}
          removed={removed}
          finishRemoval={finishRemoval}
          hasDraft={hasDraft}
          onChange={changePlugin}
          onBack={() => setMarketQuery(null)}
        />
      )}
      {!active && !market && (
        <Launcher
          openMarket={setMarketQuery}
          commands={commands}
          ready={ready}
          hasDraft={hasDraft}
          cancelLoad={cancelLoad}
          paste={paste}
          send={send}
        />
      )}
      {routes.map(({ Page, id, input, action }) => (
        <div key={id} hidden={active !== id} className="page">
          <Suspense fallback={<p>正在加载…</p>}>
            {/* oxlint-disable-next-line react/static-components -- Page 来自插件注册表，组件在注册时创建。 */}
            <Page
              input={input}
              action={action}
              active={active === id}
              openFile={openFile}
              back={back}
              notify={notify}
            />
          </Suspense>
        </div>
      ))}
      {drag && (
        <div className="drop">{canOpen ? '松开以打开 JSON 文件' : '请先安装 JSON 插件'}</div>
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </main>
  )
}
