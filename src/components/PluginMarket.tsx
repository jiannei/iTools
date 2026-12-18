import { useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  CodeXml,
  Download,
  LayoutGrid,
  Minus,
  MoveDiagonal2,
  PanelsTopLeft,
  Search,
  SearchX,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { Command } from '../core/host'
import { hide, mac } from '../core/platform'
import { catalog, jsonListing, type Listing } from '../plugins/catalog'
import logo from '../../src-tauri/icons/source.svg'
import { Button } from './ui/button'
import { InstalledPlugins, type ManagementProps } from './InstalledPlugins'

type Example = Listing['previews'][number]
const categories = [...new Set(catalog.map((item) => item.category))]

function WindowControls() {
  return (
    <div className="market-controls">
      <button aria-label="隐藏窗口" onClick={hide}>
        <X />
      </button>
      <button aria-label="最小化" onClick={() => void getCurrentWindow().minimize()}>
        <Minus />
      </button>
      <button aria-label="缩放窗口" onClick={() => void getCurrentWindow().toggleMaximize()}>
        <MoveDiagonal2 />
      </button>
    </div>
  )
}

function Preview({ example }: { example: Example }) {
  const [after, setAfter] = useState(true)
  const code = after ? example.after : example.before
  return (
    <section className="market-preview" aria-label="效果预览">
      <h3>
        <PanelsTopLeft size={16} />
        {example.title}预览
      </h3>
      <div className="sample-window">
        <div role="group" aria-label="对比样例">
          <Button variant="ghost" aria-pressed={!after} onClick={() => setAfter(false)}>
            {example.labels?.[0] ?? '原始文本'}
          </Button>
          <Button variant="ghost" aria-pressed={after} onClick={() => setAfter(true)}>
            {example.labels?.[1] ?? example.title + '后'}
          </Button>
        </div>
        <pre aria-live="polite">
          {code
            .split(/("(?:[^"\\]|\\.)*"|\b(?:true|false|null|\d+)\b)/g)
            .map((token, i, tokens) => {
              if (i % 2 === 0) return token
              const key = /^\s*:/.test(tokens[i + 1])
              return (
                <span key={i} className={key ? 'sample-key' : 'sample-value'}>
                  {token}
                </span>
              )
            })}
        </pre>
      </div>
      <p>{example.caption}</p>
    </section>
  )
}

interface MarketProps extends ManagementProps {
  commands: Command[]
  initialQuery: string
  busy: boolean
  onBack(): void
}

export function PluginMarket({
  commands,
  installedPlugins,
  removed,
  finishRemoval,
  initialQuery,
  busy,
  hasDraft,
  onChange,
  onBack,
}: MarketProps) {
  const [managing, setManaging] = useState(false)
  const [query, setQuery] = useState(initialQuery)
  const [category, setCategory] = useState('')
  const [selected, setSelected] = useState<Listing>()
  const [exampleId, setExampleId] = useState('')
  const [removing, setRemoving] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const toolsButton = useRef<HTMLButtonElement>(null)
  const term = query.trim().toLowerCase()
  const matches = catalog.filter(
    (item) =>
      (!category || category === item.category) &&
      [item.title, item.category, ...item.keywords, ...item.previews.map((p) => p.caption)].some(
        (k) => k.toLowerCase().includes(term),
      ),
  )
  const item = selected && matches.includes(selected) ? selected : matches[0]
  const split = !!(term || category || selected)
  // Entering details can unmount the focused button. Keep Esc and ⌘F available.
  useLayoutEffect(() => {
    if (!busy && document.activeElement === document.body) {
      const target = managing ? toolsButton : search
      target.current?.focus({ preventScroll: true })
    }
  }, [busy, split, removing, managing])
  const example =
    item?.previews.find((p) => p.id === exampleId) ??
    item?.previews.find((p) => term && (p.title.includes(term) || p.caption.includes(term))) ??
    item?.previews[0]
  const installed = commands.find((c) => c.id === item?.command)
  const count = installedPlugins.length
  function select(plugin?: Listing, id = '') {
    setSelected(plugin)
    setExampleId(id)
    setRemoving(false)
  }
  function browse(group = '') {
    setManaging(false)
    setQuery('')
    setCategory(group)
    select()
    search.current?.focus()
  }
  function back() {
    if (managing) browse()
    else if (removing) setRemoving(false)
    else if (split) browse()
    else if (count) onBack()
    else hide()
  }
  const actions = item && (
    <div className="market-actions">
      {removing ? (
        <>
          <Button variant="secondary" size="sm" onClick={() => setRemoving(false)}>
            取消
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setRemoving(false)
              void onChange(item, 'uninstall')
            }}
          >
            确认卸载
          </Button>
        </>
      ) : (
        <>
          {installed ? (
            <Button size="sm" onClick={() => installed.execute()}>
              打开工具
            </Button>
          ) : (
            <Button size="sm" onClick={() => void onChange(item, 'install')}>
              <Download />
              安装插件
            </Button>
          )}
          {!split && (
            <Button variant="ghost" size="sm" onClick={() => select(item)}>
              查看详情
              <ChevronRight />
            </Button>
          )}
          {installed && (
            <Button variant="ghost" size="sm" onClick={() => setRemoving(true)}>
              <Trash2 />
              卸载
            </Button>
          )}
        </>
      )}
    </div>
  )
  const warning = removing && (
    <p role="alert">
      {hasDraft && item === jsonListing
        ? '卸载将丢弃当前草稿和撤销记录，确定卸载？'
        : '确定从「我的工具」中移除这个插件？'}
    </p>
  )
  const examples = item && (
    <div className="market-examples">
      {item.previews.map((p) => (
        <Button
          key={p.id}
          variant="ghost"
          aria-pressed={split ? example.id === p.id : undefined}
          onClick={() => select(item, p.id)}
        >
          <span className={'example-icon ' + p.id}>
            <p.icon />
          </span>
          <span>
            {p.title}
            {!split && <small>{p.caption}</small>}
          </span>
          {!split && <ChevronRight />}
        </Button>
      ))}
    </div>
  )
  return (
    <section
      className="market glass"
      aria-label={managing ? 'iTools 我的工具' : 'iTools 插件市场'}
      inert={busy}
      aria-busy={busy}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.defaultPrevented) return
        if (managing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault()
          onBack()
          return
        }
        if (e.key === 'Escape') back()
        else if (managing) return
        else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
          search.current?.select()
        } else if (e.target === search.current && item && e.key === 'Enter')
          select(item, example.id)
        else if (
          e.target === search.current &&
          item &&
          (e.key === 'ArrowDown' || e.key === 'ArrowUp')
        ) {
          const i = matches.indexOf(item) + (e.key === 'ArrowDown' ? 1 : -1)
          select(matches[(i + matches.length) % matches.length])
        } else return
        e.preventDefault()
      }}
    >
      <aside data-tauri-drag-region>
        {mac && <WindowControls />}
        <div className="market-brand" data-tauri-drag-region>
          <img src={logo} alt="" draggable={false} /> iTools
        </div>
        <nav aria-label="市场导航">
          <Button variant="ghost" aria-pressed={!managing && !category} onClick={() => browse()}>
            <Store />
            插件市场
          </Button>
          <Button
            ref={toolsButton}
            variant="ghost"
            aria-pressed={managing}
            onClick={() => setManaging(true)}
          >
            <LayoutGrid />
            我的工具<span aria-hidden="true">{count}</span>
          </Button>
        </nav>
        {!managing &&
          (split && matches.length ? (
            <>
              <h3>插件列表</h3>
              <nav aria-label="插件列表">
                {matches.map((plugin) => (
                  <Button
                    variant="ghost"
                    key={plugin.id}
                    aria-pressed={plugin === item}
                    onClick={() => select(plugin)}
                  >
                    <plugin.icon />
                    {plugin.title}
                  </Button>
                ))}
              </nav>
              <h3>功能预览</h3>
              {examples}
            </>
          ) : (
            <>
              <h3>分类</h3>
              <nav aria-label="插件分类">
                {categories.map((group) => (
                  <Button
                    variant="ghost"
                    key={group}
                    aria-pressed={group === category}
                    onClick={() => browse(group)}
                  >
                    <CodeXml />
                    {group}
                  </Button>
                ))}
              </nav>
              {matches.length > 1 && (
                <>
                  <h3>更多插件</h3>
                  <nav aria-label="更多插件">
                    {matches.slice(1).map((plugin) => (
                      <Button variant="ghost" key={plugin.id} onClick={() => select(plugin)}>
                        <plugin.icon />
                        {plugin.title}
                      </Button>
                    ))}
                  </nav>
                </>
              )}
            </>
          ))}
        <div className="market-local">
          <ShieldCheck size={15} />
          本地安装
        </div>
      </aside>
      {managing ? (
        <InstalledPlugins
          installedPlugins={installedPlugins}
          removed={removed}
          finishRemoval={finishRemoval}
          hasDraft={hasDraft}
          onChange={onChange}
          browse={() => browse()}
        />
      ) : (
        <div className="market-content">
          <header data-tauri-drag-region>
            {split ? (
              <Button size="sm" variant="ghost" onClick={() => browse()}>
                <ChevronLeft />
                返回市场
              </Button>
            ) : (
              <h1 data-tauri-drag-region>插件市场</h1>
            )}
            <label className="market-search">
              <Search size={16} />
              <input
                ref={search}
                autoFocus
                role="combobox"
                aria-label="搜索插件"
                aria-expanded={!!term && !!item}
                aria-controls="market-results"
                placeholder="搜索插件"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  select()
                }}
              />
              {query && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="清除搜索"
                  onClick={() => browse(category)}
                >
                  <X />
                </Button>
              )}
            </label>
          </header>
          <div id="market-results">
            {!item ? (
              <div className="market-empty">
                <SearchX />
                <p>没有匹配的插件</p>
                <Button variant="secondary" onClick={() => browse()}>
                  清空搜索
                </Button>
              </div>
            ) : (
              <article aria-label={item.title}>
                {split ? (
                  <>
                    <div className="market-detail">
                      <span className="tool-icon">
                        <item.icon />
                      </span>
                      <div>
                        <h2>{item.title}</h2>
                        <p>
                          iTools · {item.category}
                          {installed && ' · 已安装'}
                        </p>
                      </div>
                      {actions}
                    </div>
                    {warning || <p>{item.description}</p>}
                    <Preview key={item.id + example.id} example={example} />
                  </>
                ) : (
                  <>
                    <div className="market-hero">
                      {item.artwork && <img src={item.artwork} draggable={false} alt="" />}
                      <h3>
                        <Sparkles size={16} />
                        精选插件
                      </h3>
                      <h2>{item.title}</h2>
                      {warning || <p>{item.description}</p>}
                      {actions}
                    </div>
                    <h3 className="market-section">功能预览</h3>
                    {examples}
                  </>
                )}
              </article>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
