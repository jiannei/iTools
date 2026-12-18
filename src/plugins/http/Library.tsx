import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Folder, History, Plus, Star, Trash2, X } from 'lucide-react'
import { Button } from '../../components/ui/button'
import logo from '../../../src-tauri/icons/source.svg'
import type { Collection, Entry } from './records'

type Props = {
  collection: Collection
  switchTo(next: Collection): void
  entries: Entry[]
  selected?: string
  load(entry: Entry): void
  create(): void
  leave(): void
  remove(id?: string): void
}

function groupEntries(entries: Entry[]) {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) {
    const group = entry.group || '未分组'
    const list = groups.get(group)
    if (list) list.push(entry)
    else groups.set(group, [entry])
  }
  return groups
}

export function Library({
  collection,
  switchTo,
  entries,
  selected,
  load,
  create,
  leave,
  remove,
}: Props) {
  const isHistory = collection === 'history'
  const [confirm, setConfirm] = useState<string>()
  const activeRow = useRef<HTMLDivElement>(null)
  const active = entries.find((entry) => entry.id === selected)
  useLayoutEffect(() => {
    const row = activeRow.current
    if (!row) return
    const folder = row.closest('details')
    if (folder) folder.open = true
    row.scrollIntoView({ block: 'nearest' })
  }, [active])

  function row(entry: Entry) {
    const { method, url } = entry.request
    const picked = entry.id === selected
    const endpoint = isHistory
      ? /^https?:\/\/(?<host>[^/?#]+)(?<path>.*)$/i.exec(url)?.groups
      : null
    const title = isHistory ? endpoint?.path || '/' : entry.name
    const label = isHistory ? '删除历史记录' : '删除收藏'
    return (
      <div
        key={entry.id}
        className="http-entry"
        data-picked={picked}
        ref={picked ? activeRow : null}
      >
        <button
          className="http-open"
          aria-pressed={picked}
          title={isHistory ? url : title + ' · ' + url}
          onClick={() => {
            setConfirm(undefined)
            load(entry)
          }}
        >
          <b data-method={method}>{method}</b>
          <span>{title}</span>
          {isHistory && (
            <small>
              <span className="http-host">{endpoint?.host || url}</span>
              <b className={!entry.status || entry.status >= 400 ? 'failed' : ''}>
                {entry.status || '失败'}
              </b>
              <time title={new Date(entry.date).toLocaleString()}>
                {new Date(entry.date).toLocaleString('zh-CN', {
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </time>
              {entry.omitted && <span>未保留请求体</span>}
            </small>
          )}
        </button>
        {confirm === entry.id ? (
          <div className="http-delete-confirm">
            <Button
              variant="destructive"
              size="xs"
              onClick={() => {
                remove(entry.id)
                setConfirm(undefined)
              }}
            >
              确认删除
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="取消删除"
              onClick={() => setConfirm(undefined)}
            >
              <X />
            </Button>
          </div>
        ) : (
          <Button
            className="http-delete"
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            title={label}
            onClick={() => (isHistory ? remove(entry.id) : setConfirm(entry.id))}
          >
            <Trash2 />
          </Button>
        )}
      </div>
    )
  }

  return (
    <aside className="http-sidebar" aria-label="请求记录">
      <div className="http-brand" data-tauri-drag-region>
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
      </div>
      <div className="http-switch" role="group" aria-label="请求列表">
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={!isHistory}
          onClick={() => switchTo('favorites')}
        >
          <Star />
          收藏
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={isHistory}
          onClick={() => switchTo('history')}
        >
          <History />
          历史
        </Button>
      </div>
      <div className="http-rail-title">
        <h2>{isHistory ? '最近发送' : '我的请求'}</h2>
        <Button
          variant="ghost"
          size="icon-xs"
          title="新建请求"
          aria-label="新建请求"
          onClick={create}
        >
          <Plus />
        </Button>
      </div>
      <div className="http-entries">
        {!entries.length ? (
          <div className="http-rail-empty">
            {isHistory ? <History /> : <Star />}
            <strong>{isHistory ? '暂无发送记录' : '暂无收藏'}</strong>
            <span>{isHistory ? '保留最近 50 条请求' : '按 ⌘ S 收藏请求'}</span>
          </div>
        ) : isHistory ? (
          entries.map(row)
        ) : (
          [...groupEntries(entries)].map(([group, items]) => (
            <details open key={group}>
              <summary title={group}>
                <ChevronRight />
                <Folder />
                <span>{group}</span>
              </summary>
              {items.map(row)}
            </details>
          ))
        )}
      </div>
      {isHistory && entries.length > 0 && (
        <div className="http-clear">
          {confirm === 'all' && (
            <Button size="xs" variant="ghost" onClick={() => setConfirm(undefined)}>
              取消
            </Button>
          )}
          <Button
            size="xs"
            variant={confirm === 'all' ? 'destructive' : 'ghost'}
            onClick={() => {
              if (confirm === 'all') {
                remove()
                setConfirm(undefined)
              } else setConfirm('all')
            }}
          >
            <Trash2 />
            {confirm === 'all' ? '确认清空' : '清空历史'}
          </Button>
        </div>
      )}
    </aside>
  )
}
