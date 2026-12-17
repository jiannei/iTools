import { useCallback, useEffect, useRef, useState } from 'react'
import { EditorView } from '@codemirror/view'
import { isolateHistory, redo, undo } from '@codemirror/commands'
import { closeSearchPanel, openSearchPanel, searchPanelOpen } from '@codemirror/search'
import {
  AlertCircle,
  ArrowLeft,
  Braces,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  FileCode2,
  FolderOpen,
  Minimize2,
  Redo2,
  Save,
  Search,
  Trash2,
  Undo2,
  WandSparkles,
} from 'lucide-react'
import type { PageProps } from '../../core/host'
import { copy, save, readClipboard } from '../../core/platform'
import { extensions } from './extensions'
import { inspect, transform, type Operation } from './transform'

const sample =
  '{"name":"iTools","version":"0.1.0","plugins":[{"id":"json","enabled":true}],"indent":2}'
const operations = [
  ['pretty', '格式化', Braces, '⌘ Enter'],
  ['minify', '压缩', Minimize2, '⇧ ⌘ Enter'],
  ['escape', '转义'],
  ['unescape', '去转义'],
  ['repair', '修复', WandSparkles],
] as const

function summary(view: EditorView) {
  const doc = view.state.doc
  const text = doc.toString()
  const bytes = new TextEncoder().encode(text).length
  const issue = text ? inspect(text) : undefined
  const line = issue && doc.lineAt(issue.offset)
  return {
    empty: text.length === 0,
    lines: doc.lines,
    bytes,
    issue,
    location:
      line && issue
        ? '第 ' + line.number + ' 行，第 ' + (issue.offset - line.from + 1) + ' 列'
        : '',
  }
}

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
    <button aria-label={title} title={title} onClick={onClick} disabled={disabled}>
      <Icon />
    </button>
  )
}

export default function Editor({ input, active, openFile, back, notify }: PageProps) {
  const container = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)
  const [indent, setIndent] = useState(2)
  const [name, setName] = useState('')
  const [info, setInfo] = useState<ReturnType<typeof summary>>()
  const text = () => editor.current!.state.doc.toString()

  const replace = useCallback((value: string) => {
    const view = editor.current!
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      selection: { anchor: 0 },
      scrollIntoView: true,
      annotations: isolateHistory.of('full'),
    })
    view.focus()
  }, [])

  useEffect(() => {
    let timeout = 0
    const view = new EditorView({
      parent: container.current!,
      extensions: [
        extensions,
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return
          clearTimeout(timeout)
          if (update.state.doc.length < 20000) setInfo(summary(update.view))
          else timeout = window.setTimeout(() => setInfo(summary(update.view)), 150)
        }),
      ],
    })
    editor.current = view
    setInfo(summary(view))
    return () => {
      clearTimeout(timeout)
      view.destroy()
    }
  }, [])

  useEffect(() => {
    if (input) {
      replace(input.text)
      // oxlint-disable-next-line react/set-state-in-effect -- 加载新文档时同步文件名，另存为后可独立更新。
      setName(input.filename ?? '')
    }
  }, [input, replace])

  const run = useCallback(
    (op: Operation) => {
      if (!text()) return
      try {
        replace(transform(text(), op, indent))
      } catch (e) {
        notify((e as Error).message)
      }
    },
    [indent, notify, replace],
  )

  const saveFile = useCallback(async () => {
    try {
      const filename = await save(text())
      if (filename) {
        setName(filename)
        notify('已保存')
      }
    } catch {
      notify('保存失败，请检查目标位置')
    }
  }, [notify])

  const copyAll = useCallback(async () => {
    if (!text()) return
    try {
      await copy(text())
      notify('已复制全部内容')
    } catch {
      notify('无法写入剪贴板')
    }
  }, [notify])

  async function paste() {
    try {
      const value = await readClipboard()
      if (value) replace(value)
      else notify('剪贴板没有文本')
    } catch {
      notify('请使用 ⌘ V 粘贴')
    }
  }

  useEffect(() => {
    if (!active) return
    const view = editor.current!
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
        } else back()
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
  }, [active, back, run, saveFile, copyAll])

  const issue = info?.issue
  const empty = info?.empty ?? true

  return (
    <section className="editor">
      <header>
        <IconButton title="返回启动器  Esc" onClick={back} icon={ArrowLeft} />
        <span className="divider" />
        <div className="badge mini">JSON</div>
        <strong>JSON 工具</strong>
        <span className="filename">{name}</span>
        <span className="spacer" />
        <IconButton
          title="查找与替换  ⌘ F"
          onClick={() => openSearchPanel(editor.current!)}
          icon={Search}
        />
        <IconButton title="打开文件  ⌘ O" onClick={openFile} icon={FolderOpen} />
        <IconButton title="另存为  ⌘ S" onClick={saveFile} icon={Save} />
        <button className="primary" title="复制全部  ⇧ ⌘ C" onClick={copyAll} disabled={empty}>
          <Copy />
          复制
        </button>
      </header>
      <div className="toolbar">
        {operations.map(([op, label, Icon, shortcut]) => (
          <button
            key={op}
            title={shortcut ? label + '  ' + shortcut : label}
            disabled={empty}
            onClick={() => run(op)}
          >
            {Icon && <Icon />}
            {label}
          </button>
        ))}
        <span className="spacer" />
        <IconButton title="撤销  ⌘ Z" onClick={() => undo(editor.current!)} icon={Undo2} />
        <IconButton title="重做  ⇧ ⌘ Z" onClick={() => redo(editor.current!)} icon={Redo2} />
        <span className="divider" />
        <IconButton
          title="清空"
          onClick={() => {
            replace('')
            setName('')
          }}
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
              <button onClick={paste}>
                <ClipboardPaste />
                粘贴
              </button>
              <button onClick={openFile}>
                <FolderOpen />
                打开文件
              </button>
              <button onClick={() => replace(transform(sample, 'pretty', indent))}>载入示例</button>
            </div>
          </div>
        )}
      </div>
      <footer>
        {issue ? (
          <button
            className={issue.warning ? 'warning' : 'error'}
            onClick={() => {
              const v = editor.current!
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
        <span>{info?.bytes ?? 0} B</span>
        <span className="divider" />
        UTF-8
        <select
          aria-label="格式化缩进"
          value={indent}
          onChange={(e) => setIndent(Number(e.target.value))}
        >
          <option value="2">缩进 2</option>
          <option value="4">缩进 4</option>
        </select>
      </footer>
    </section>
  )
}
