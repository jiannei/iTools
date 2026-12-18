import { Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { isolateHistory } from '@codemirror/commands'
import { setDiagnostics, type Diagnostic } from '@codemirror/lint'
import { extensions } from './extensions'
import { processJob, type Job, type Result } from './jobs'
import type { Issue, Operation } from './transform'

const workerThreshold = 20_000

export interface DocumentInfo {
  empty: boolean
  lines: number
  bytes?: number
  issue?: Issue
  location?: string
  status?: 'checking' | 'converting' | 'failed'
}

function diagnostic(issue: Issue, length: number): Diagnostic {
  return {
    from: issue.offset,
    to: Math.min(length, issue.offset + issue.length),
    severity: issue.warning ? 'warning' : 'error',
    message: issue.message,
  }
}

export function createDocument(
  parent: HTMLElement,
  text: string,
  setInfo: (info: DocumentInfo) => void,
  notify: (message: string) => void,
) {
  let timer = 0
  let worker: Worker | undefined
  let revision = 0
  const initial = Text.of(text.split(/\r\n?|\n/))
  const view = new EditorView({
    parent,
    doc: initial,
    extensions: [
      extensions(initial),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) refresh()
      }),
    ],
  })

  function replace(value: string) {
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      selection: { anchor: 0 },
      scrollIntoView: true,
      annotations: isolateHistory.of('full'),
    })
    view.focus()
  }

  // Keep at most one job in flight. Edits and new operations supersede old work.
  function cancel() {
    revision++
    clearTimeout(timer)
    if (worker?.onmessage) {
      worker.terminate()
      worker = undefined
    }
  }

  function refresh() {
    cancel()
    const doc = view.state.doc
    if (doc.length >= workerThreshold) {
      setInfo({ empty: false, lines: doc.lines, status: 'checking' })
      timer = window.setTimeout(() => run(), 150)
    } else {
      // CodeMirror cannot dispatch diagnostics from inside its update listener.
      const current = revision
      queueMicrotask(() => {
        if (current === revision) run()
      })
    }
  }

  function run(operation?: Operation, indent?: number) {
    const doc = view.state.doc
    if (operation && !doc.length) return
    cancel()
    const current = revision
    const job: Job = { text: doc.toString(), operation, indent }

    function finish(result: Result) {
      if (current !== revision) return
      if (worker) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null
      }
      if (result.type === 'replacement') {
        replace(result.text)
        return
      }
      if (result.type === 'error') {
        notify(result.message)
        if (operation) refresh()
        else setInfo({ empty: !doc.length, lines: doc.lines, status: 'failed' })
        return
      }
      const { bytes, issue } = result
      const line = issue && doc.lineAt(issue.offset)
      setInfo({
        empty: !doc.length,
        lines: doc.lines,
        bytes,
        issue,
        location:
          line && issue
            ? '第 ' + line.number + ' 行，第 ' + (issue.offset - line.from + 1) + ' 列'
            : '',
      })
      view.dispatch(setDiagnostics(view.state, issue ? [diagnostic(issue, doc.length)] : []))
    }

    if (doc.length < workerThreshold) return finish(processJob(job))
    if (operation) setInfo({ empty: false, lines: doc.lines, status: 'converting' })
    function fail() {
      if (current !== revision) return
      worker?.terminate()
      worker = undefined
      finish({ type: 'error', message: '后台处理失败，请重试' })
    }
    try {
      worker ??= new Worker(new URL('./json.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<Result>) => finish(data)
      worker.onerror = worker.onmessageerror = fail
      worker.postMessage(job)
    } catch {
      fail()
    }
  }

  refresh()
  return {
    view,
    replace,
    run,
    destroy() {
      cancel()
      worker?.terminate()
      view.destroy()
    },
  }
}
