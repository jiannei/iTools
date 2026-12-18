import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { redo, undo } from '@codemirror/commands'
import { closeSearchPanel, openSearchPanel, searchPanelOpen } from '@codemirror/search'
import {
  AlertCircle,
  ChevronLeft,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  FileCode2,
  FolderOpen,
  Redo2,
  Save,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react'
import type { PageProps } from '../../core/host'
import { copy, save, readClipboard, resize } from '../../core/platform'
import { createDocument, type DocumentInfo } from './document'
import { transform, type Operation } from './transform'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { operations } from './actions'
import { sample } from './sample'

function IconButton({
  title,
  onClick,
  icon: Icon,
  disabled,
}: {
  title: string
  onClick: () => void
  icon: typeof Copy
  disabled?: boolean
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={title}
          onClick={onClick}
          disabled={disabled}
        >
          <Icon />
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={4}>{title}</TooltipContent>
    </Tooltip>
  )
}

export default function Editor({ input, action, active, openFile, back, notify }: PageProps) {
  const container = useRef<HTMLDivElement>(null)
  const editor = useRef<ReturnType<typeof createDocument>>(null)
  const [indent, setIndent] = useState(2)
  const [name, setName] = useState('')
  const [info, setInfo] = useState<DocumentInfo>()
  useEffect(() => {
    if (active) void resize('editor')
  }, [active])

  useEffect(() => {
    const doc = createDocument(container.current!, input?.text ?? '', setInfo, notify)
    editor.current = doc
    // oxlint-disable-next-line react/set-state-in-effect -- 加载新文档时同步文件名，另存为后可独立更新。
    setName(input?.filename ?? '')
    return () => {
      editor.current = null
      doc.destroy()
    }
  }, [input, notify])

  const run = useCallback((op: Operation) => editor.current!.run(op, indent), [indent])

  const launch = useEffectEvent((id: string) => {
    const op = operations.find((item) => item.id === id)
    if (op) run(op.id)
  })
  useEffect(() => {
    if (active && action) launch(action)
  }, [active, action])

  const leave = useCallback(() => back(!!editor.current?.view.state.doc.length), [back])

  const saveFile = useCallback(async () => {
    try {
      const doc = editor.current!
      const filename = await save(doc.view.state.doc.toString())
      if (filename && doc === editor.current) {
        setName(filename)
        notify('已保存')
      }
    } catch {
      notify('保存失败，请检查目标位置')
    }
  }, [notify])

  const copyAll = useCallback(async () => {
    const { doc } = editor.current!.view.state
    if (!doc.length) return
    try {
      await copy(doc.toString())
      notify('已复制全部内容')
    } catch {
      notify('无法写入剪贴板')
    }
  }, [notify])

  async function paste() {
    try {
      const doc = editor.current!
      const value = await readClipboard()
      if (doc !== editor.current || doc.view.state.doc.length) return
      if (value) doc.replace(value)
      else notify('剪贴板没有文本')
    } catch {
      notify('请使用 ⌘ V 粘贴')
    }
  }

  useEffect(() => {
    if (!active) return
    const view = editor.current!.view
    view.requestMeasure()
    view.focus()
    const handle = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (searchPanelOpen(view.state)) {
          closeSearchPanel(view)
          view.focus()
        } else leave()
      } else if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase()
        if (key === 'enter') run(e.shiftKey ? 'minify' : 'pretty')
        else if (key === 's') void saveFile()
        else if (key === 'c' && e.shiftKey) void copyAll()
        else if (key === 'f') {
          openSearchPanel(view)
          if (e.altKey)
            container.current?.querySelector<HTMLInputElement>('input[name=replace]')?.focus()
        } else return
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', handle, true)
    return () => window.removeEventListener('keydown', handle, true)
  }, [active, leave, run, saveFile, copyAll, input])

  const issue = info?.issue
  const empty = info?.empty ?? true

  return (
    <section className="editor glass">
      <header data-tauri-drag-region>
        <IconButton title="返回 iTools  Esc" onClick={leave} icon={ChevronLeft} />
        <strong data-tauri-drag-region>JSON 编辑器</strong>
        <span data-tauri-drag-region className="filename" title={name}>
          {name}
        </span>
        <span className="spacer" data-tauri-drag-region />
        <IconButton
          title="查找与替换  ⌘ F"
          onClick={() => openSearchPanel(editor.current!.view)}
          icon={Search}
        />
        <IconButton title="打开文件  ⌘ O" onClick={openFile} icon={FolderOpen} />
        <IconButton title="另存为  ⌘ S" onClick={saveFile} icon={Save} />
        <Button
          size="sm"
          variant="ghost"
          className="copy"
          title="复制全部  ⇧ ⌘ C"
          onClick={copyAll}
          disabled={empty}
        >
          <Copy />
          复制
        </Button>
      </header>
      <div className="toolbar">
        {operations.map(({ id: op, title: label, shortcut }) => (
          <Button
            variant="ghost"
            size="sm"
            key={op}
            title={shortcut ? label + '  ' + shortcut : label}
            disabled={empty}
            onClick={() => run(op)}
          >
            {label}
          </Button>
        ))}
        <span className="spacer" />
        <select
          aria-label="格式化缩进"
          value={indent}
          onChange={(e) => setIndent(Number(e.target.value))}
        >
          <option value="2">2 空格</option>
          <option value="4">4 空格</option>
        </select>
        <span className="divider" />
        <IconButton title="撤销  ⌘ Z" onClick={() => undo(editor.current!.view)} icon={Undo2} />
        <IconButton title="重做  ⇧ ⌘ Z" onClick={() => redo(editor.current!.view)} icon={Redo2} />
        <span className="divider" />
        <IconButton
          title="清空"
          onClick={() => editor.current!.replace('')}
          icon={Trash2}
          disabled={empty}
        />
      </div>
      <div className="workspace">
        <div className="code" ref={container} />
        {empty && (
          <div className="empty">
            <div className="glyph">
              <FileCode2 size={34} strokeWidth={1.5} />
            </div>
            <h1>粘贴 JSON 或拖入文件</h1>
            <div className="actions">
              <Button onClick={paste}>
                <ClipboardPaste />
                粘贴
              </Button>
              <Button variant="outline" onClick={openFile}>
                <FolderOpen />
                打开文件
              </Button>
              <Button
                variant="ghost"
                onClick={() => editor.current!.replace(transform(sample, 'pretty', indent))}
              >
                载入示例
              </Button>
            </div>
          </div>
        )}
      </div>
      <footer>
        {info?.status === 'converting' ? (
          '正在转换…'
        ) : info?.status === 'checking' ? (
          '正在校验…'
        ) : info?.status === 'failed' ? (
          '校验失败'
        ) : issue ? (
          <button
            className={issue.warning ? 'warning' : 'error'}
            onClick={() => {
              const v = editor.current!.view
              v.dispatch({
                selection: { anchor: Math.min(issue.offset, v.state.doc.length) },
                scrollIntoView: true,
              })
              v.focus()
            }}
          >
            <AlertCircle />
            <span>
              {info?.location} · {issue.message}
            </span>
          </button>
        ) : empty ? (
          '等待输入'
        ) : (
          <span className="valid">
            <CheckCircle2 />
            JSON 有效
          </span>
        )}
        <span className="spacer" />
        <span>{info?.lines ?? 1} 行</span>
        <span>{info?.bytes ?? '—'} B</span>
        <span className="divider" />
        UTF-8
      </footer>
    </section>
  )
}
