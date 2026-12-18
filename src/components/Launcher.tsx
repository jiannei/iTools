import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CornerDownLeft, PackageOpen, Search, SearchX, Store, X } from 'lucide-react'
import type { Command, Input } from '../core/host'
import { hide, native, resize } from '../core/platform'
import { catalog } from '../plugins/catalog'
import { Button } from './ui/button'
import { Kbd } from './ui/kbd'

interface LauncherProps {
  openMarket(query: string): void
  commands: Command[]
  ready?: boolean
  hasDraft: boolean
  cancelLoad(): void
  paste(command: Command, action: string): void
  send(input: Input): boolean
}

export function Launcher({
  openMarket,
  commands,
  ready,
  hasDraft,
  cancelLoad,
  paste,
  send,
}: LauncherProps) {
  const input = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLElement>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const term = query.trim().toLowerCase()

  // Only the catalog entry point represents an installed plugin, not its actions.
  const installed = catalog.flatMap((plugin) => {
    const command = commands.find((c) => c.id === plugin.command)
    return command ? [{ plugin, command }] : []
  })
  const matches = term
    ? installed.filter(({ plugin, command }) =>
        [plugin.title, command.title, command.label, ...(command.aliases ?? [])].some((name) =>
          name.toLowerCase().includes(term),
        ),
      )
    : []
  const current = Math.min(index, matches.length - 1)
  const selected = matches[current]
  const completion =
    term && selected?.plugin.title.toLowerCase().startsWith(term)
      ? selected.plugin.title.slice(term.length) + ' — 打开'
      : ''

  function search(value: string) {
    cancelLoad()
    setQuery(value)
    setIndex(0)
  }

  function clear() {
    search('')
    input.current?.focus()
  }

  function browse() {
    cancelLoad()
    openMarket('')
  }

  useLayoutEffect(() => {
    const el = panel.current
    if (!el || !native) return
    const observer = new ResizeObserver(() => void resize('launcher', el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const focus = () => input.current?.focus()
    window.addEventListener('focus', focus)
    return () => window.removeEventListener('focus', focus)
  }, [])

  useLayoutEffect(() => {
    const list = panel.current?.querySelector('.results')
    if (list && list.scrollHeight > list.clientHeight) {
      list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
    }
  }, [current, term])

  return (
    <section
      ref={panel}
      className="launcher glass"
      aria-label="我的工具"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        const mod = e.metaKey || e.ctrlKey
        if (e.key === 'Escape') {
          if (query) clear()
          else {
            cancelLoad()
            hide()
          }
        } else if (mod && e.key.toLowerCase() === 'k') {
          input.current?.select()
        } else if (e.target !== input.current || !selected) return
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          setIndex((current + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
        } else if (e.key === 'Enter') selected.command.execute()
        else if (mod && /^[1-5]$/.test(e.key)) {
          const action = selected.command.actions?.[Number(e.key) - 1]
          if (!action) return
          if (hasDraft) selected.command.execute(undefined, action.id)
          else paste(selected.command, action.id)
        } else return
        e.preventDefault()
      }}
    >
      <div className="query" data-tauri-drag-region>
        <span className="search-handle" data-tauri-drag-region>
          <Search size={25} />
        </span>
        <div className="plugin-search">
          {completion && (
            <span className="completion" aria-hidden="true">
              <span>{query}</span>
              <mark>{completion}</mark>
            </span>
          )}
          <input
            autoFocus
            ref={input}
            role="combobox"
            aria-label="搜索已安装的插件"
            aria-autocomplete="list"
            aria-expanded={!!selected}
            aria-controls={selected ? 'results' : undefined}
            aria-activedescendant={selected ? 'result-' + current : undefined}
            spellCheck={false}
            autoComplete="off"
            placeholder="搜索已安装的插件"
            value={query}
            onChange={(e) => search(e.target.value)}
            onPaste={(e) => {
              if (send({ text: e.clipboardData.getData('text') })) e.preventDefault()
            }}
          />
        </div>
        {query && (
          <Button
            className="clear"
            variant="ghost"
            aria-label="清除搜索"
            size="icon-xs"
            onClick={clear}
          >
            <X />
          </Button>
        )}
        {(!term || installed.length > 0) && (
          <Button
            className="market-link"
            aria-label="插件市场"
            variant="ghost"
            size="sm"
            onClick={browse}
          >
            <Store />
            <span>插件市场</span>
          </Button>
        )}
      </div>
      {term && (
        <div className="results">
          {!installed.length ? (
            <div className="empty-tools">
              <PackageOpen size={34} />
              <strong role="status">还没有安装插件</strong>
              <Button size="sm" onClick={browse}>
                <Store />
                去插件市场
              </Button>
            </div>
          ) : !selected ? (
            <div className="empty-tools no-match">
              <SearchX size={34} />
              <strong role="status">没有匹配的已安装插件</strong>
              <Button size="sm" variant="secondary" onClick={clear}>
                清空搜索
              </Button>
            </div>
          ) : (
            <div id="results" role="listbox" aria-label="已安装插件">
              {matches.map(({ plugin, command }, i) => (
                <Button
                  key={plugin.id}
                  id={'result-' + i}
                  role="option"
                  variant="ghost"
                  tabIndex={-1}
                  aria-label={plugin.title}
                  aria-selected={current === i}
                  className="result"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => command.execute()}
                >
                  <span className="tool-icon symbol">
                    <plugin.icon />
                  </span>
                  <span className="plugin-name">{plugin.title}</span>
                  {current === i && (
                    <span className="open-hint" aria-hidden="true">
                      打开{' '}
                      <Kbd>
                        <CornerDownLeft />
                      </Kbd>
                    </span>
                  )}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
      {native && ready === false && <div className="shortcut-warning">⌥ Space 已被占用</div>}
    </section>
  )
}
