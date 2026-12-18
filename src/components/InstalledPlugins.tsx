import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  CircleCheck,
  Download,
  LoaderCircle,
  PackageOpen,
  RefreshCw,
  Search,
  SearchX,
  Store,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import type { Installed, PluginAction } from '../core/plugins'
import { jsonListing, type Listing } from '../plugins/catalog'
import { Button } from './ui/button'

export interface ManagementProps {
  installedPlugins: Installed[]
  hasDraft: boolean
  onChange(item: Listing, action: PluginAction): Promise<boolean>
  removed?: Installed
  finishRemoval(): void
}

function canUpdate({ item, release }: Installed) {
  return item.version !== release.version
}

function Identity({ plugin }: { plugin: Installed }) {
  const { item, release } = plugin
  return (
    <>
      <span className="tool-icon">
        <item.icon />
      </span>
      <span className="plugin-name">
        <strong>{item.title}</strong>
        <span className="plugin-version">
          v{release.version}
          {canUpdate(plugin) && (
            <>
              <ArrowRight size={14} />
              <b>v{item.version}</b>
            </>
          )}
        </span>
      </span>
    </>
  )
}

function Notes({ item }: { item: Listing }) {
  return (
    <div className="plugin-notes">
      <h3>v{item.version} 版本说明</h3>
      <ul>
        {item.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </div>
  )
}

export function InstalledPlugins({
  installedPlugins,
  hasDraft,
  onChange,
  removed,
  finishRemoval,
  browse,
}: ManagementProps & { browse(): void }) {
  const [query, setQuery] = useState('')
  const [updatesOnly, setUpdatesOnly] = useState(false)
  const [dialog, setDialog] = useState<{ plugin: Installed; removing: boolean }>()
  const [updating, setUpdating] = useState<string>()
  const [failed, setFailed] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const term = query.trim().toLowerCase()
  const matches = installedPlugins.filter(({ item }) => item.title.toLowerCase().includes(term))
  const updates = matches.filter(canUpdate)
  const visible = updatesOnly ? updates : matches
  const draft = ({ item }: Installed) => hasDraft && item.id === jsonListing.id

  useLayoutEffect(() => {
    const node = modal.current
    if (!node) return
    node.showModal()
    return () => node.close()
  }, [dialog])

  useEffect(() => {
    if (!removed) return
    const timeout = window.setTimeout(finishRemoval, 7000)
    return () => clearTimeout(timeout)
  }, [removed, finishRemoval])

  const leaveManagement = useEffectEvent(() => {
    if (removed) finishRemoval()
  })
  useEffect(() => () => leaveManagement(), [])

  useEffect(() => {
    if (!message) return
    const timeout = window.setTimeout(() => setMessage(''), 3000)
    return () => clearTimeout(timeout)
  }, [message])

  function clear() {
    setQuery('')
    search.current?.focus()
  }

  async function uninstall(plugin: Installed) {
    setDialog(undefined)
    setMessage('')
    if (!(await onChange(plugin.item, 'removeWithUndo'))) return
    setQuery('')
    setUpdatesOnly(false)
  }

  async function undo() {
    if (!removed) return
    if (await onChange(removed.item, 'undo')) {
      setMessage('已恢复 ' + removed.item.title)
      setQuery('')
      setUpdatesOnly(false)
    }
  }

  async function update(plugins: Installed[]) {
    setDialog(undefined)
    setMessage('')
    let completed = 0
    for (const plugin of plugins) {
      if (draft(plugin)) continue
      const { item } = plugin
      setUpdating(item.id)
      const ok = await onChange(item, 'update')
      setFailed((ids) =>
        ok ? ids.filter((id) => id !== item.id) : [...new Set([...ids, item.id])],
      )
      if (ok) completed++
    }
    setUpdating(undefined)
    if (completed === plugins.length) setMessage('已更新 ' + completed + ' 个插件')
  }

  function actions(plugin: Installed, primary = false) {
    const { item } = plugin
    const retry = failed.includes(item.id)
    return (
      <div className="plugin-actions">
        {updating === item.id ? (
          <span role="status">
            <LoaderCircle className="animate-spin" size={16} />
            正在更新
          </span>
        ) : !canUpdate(plugin) ? (
          <span className="plugin-current">
            <CircleCheck size={16} />
            已是最新
          </span>
        ) : (
          <Button
            size="sm"
            variant={primary ? 'default' : 'secondary'}
            className="plugin-update"
            disabled={draft(plugin)}
            onClick={() => void update([plugin])}
          >
            {retry ? <RefreshCw /> : <Download />}
            {retry ? '重试' : primary ? '更新到 v' + item.version : '更新'}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="plugin-remove"
          onClick={() => setDialog({ plugin, removing: true })}
        >
          <Trash2 />
          卸载
        </Button>
      </div>
    )
  }

  function card(plugin: Installed, expanded = false) {
    const { item, release } = plugin
    return (
      <>
        {expanded ? (
          <div className="plugin-heading">
            <Identity plugin={plugin} />
          </div>
        ) : (
          <button
            className="plugin-heading"
            aria-label={'查看' + item.title + '详情'}
            onClick={() => setDialog({ plugin, removing: false })}
          >
            <Identity plugin={plugin} />
            <span className="plugin-details">
              详情
              <ChevronRight size={14} />
            </span>
          </button>
        )}
        {canUpdate(plugin) && draft(plugin) ? (
          <p className="plugin-warning">请先保存并清空草稿，再更新插件。</p>
        ) : failed.includes(item.id) ? (
          <p className="plugin-warning" role="alert">
            更新失败，仍可使用 v{release.version}
          </p>
        ) : (
          <p>{item.description}</p>
        )}
        {expanded && <Notes item={item} />}
        {actions(plugin, expanded)}
      </>
    )
  }

  return (
    <div
      className="market-content installed-plugins"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape' && query) clear()
        else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') search.current?.select()
        else return
        e.preventDefault()
      }}
    >
      <header data-tauri-drag-region>
        <h1 data-tauri-drag-region>我的工具</h1>
        <label className="market-search">
          <Search size={16} />
          <input
            ref={search}
            autoFocus
            placeholder="搜索已安装插件"
            aria-label="搜索已安装插件"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <Button variant="ghost" size="icon-xs" aria-label="清除搜索" onClick={clear}>
              <X />
            </Button>
          )}
        </label>
      </header>
      <div className="plugin-toolbar">
        <div role="group" aria-label="插件筛选">
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={!updatesOnly}
            onClick={() => setUpdatesOnly(false)}
          >
            已安装 <b>{matches.length}</b>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={updatesOnly}
            onClick={() => setUpdatesOnly(true)}
          >
            可更新 <b>{updates.length}</b>
          </Button>
        </div>
        {updates.length > 1 && (
          <Button size="sm" disabled={updates.some(draft)} onClick={() => void update(updates)}>
            <RefreshCw />
            {term ? '更新匹配项' : '全部更新'}
          </Button>
        )}
      </div>
      {!installedPlugins.length ? (
        <div className="plugins-empty">
          <PackageOpen />
          <h2>还没有安装插件</h2>
          <p>从插件市场安装后，便可在这里更新和卸载。</p>
          <Button onClick={browse}>
            <Store />
            去插件市场
          </Button>
        </div>
      ) : !matches.length ? (
        <div className="plugins-empty">
          <SearchX />
          <h2>没有匹配的已安装插件</h2>
          <Button variant="secondary" onClick={clear}>
            清空搜索
          </Button>
        </div>
      ) : !visible.length ? (
        <div className="plugins-empty">
          <CircleCheck />
          <h2>没有待更新的插件</h2>
          <Button variant="secondary" onClick={() => setUpdatesOnly(false)}>
            查看已安装插件
          </Button>
        </div>
      ) : (
        <div className="plugin-cards">
          {visible.map((plugin) => (
            <article key={plugin.item.id} aria-label={plugin.item.title} className="plugin-card">
              {card(plugin)}
            </article>
          ))}
        </div>
      )}
      {dialog && (
        <dialog
          ref={modal}
          className="plugin-dialog"
          aria-label={dialog.removing ? '确认卸载' : '插件详情'}
          onCancel={() => setDialog(undefined)}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDialog(undefined)
          }}
        >
          {dialog.removing ? (
            <div>
              <div className="plugin-heading">
                <span className="tool-icon">
                  <dialog.plugin.item.icon />
                </span>
                <h2>卸载「{dialog.plugin.item.title}」？</h2>
              </div>
              <p>卸载后，搜索栏将不再显示此插件。你可以从插件市场重新安装。</p>
              {draft(dialog.plugin) && (
                <p role="alert" className="plugin-warning">
                  <TriangleAlert size={16} />
                  卸载会清除当前草稿和撤销记录。请先另存需要的内容。
                </p>
              )}
              <div className="plugin-confirm">
                <Button variant="secondary" autoFocus onClick={() => setDialog(undefined)}>
                  取消
                </Button>
                <Button variant="destructive" onClick={() => void uninstall(dialog.plugin)}>
                  确认卸载
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button
                className="plugin-close"
                variant="ghost"
                size="icon-sm"
                aria-label="关闭详情"
                onClick={() => setDialog(undefined)}
              >
                <X />
              </Button>
              {card(dialog.plugin, true)}
            </div>
          )}
        </dialog>
      )}
      {(removed || message) && (
        <div role="status" className="plugin-notice">
          <CircleCheck size={16} />
          {removed ? (
            <>
              已卸载 {removed.item.title}
              <Button size="xs" variant="ghost" onClick={() => void undo()}>
                撤销卸载
              </Button>
            </>
          ) : (
            message
          )}
        </div>
      )}
    </div>
  )
}
