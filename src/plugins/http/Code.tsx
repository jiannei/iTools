import { useLayoutEffect, useRef, useEffectEvent } from 'react'
import { EditorState, Text } from '@codemirror/state'
import { EditorView, placeholder } from '@codemirror/view'
import { extensions } from '../json/extensions'

export function Code({ value, onChange }: { value: string; onChange?(s: string): void }) {
  const container = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)
  const editable = !!onChange
  const change = useEffectEvent((s: string) => onChange?.(s))
  const initial = useEffectEvent(() => Text.of(value.split(/\r\n?|\n/)))
  useLayoutEffect(() => {
    const doc = initial()
    const view = new EditorView({
      parent: container.current!,
      doc,
      extensions: [
        extensions(doc, editable ? '请求体编辑器' : '响应内容'),
        editable ? placeholder('输入 JSON 或文本') : EditorState.readOnly.of(true),
        EditorView.updateListener.of((update) => {
          if (editable && update.docChanged) change(update.state.doc.toString())
        }),
      ],
    })
    editor.current = view
    return () => {
      view.destroy()
      editor.current = null
    }
  }, [editable])
  useLayoutEffect(() => {
    const view = editor.current!
    if (view.state.doc.toString() !== value.replace(/\r\n?/g, '\n'))
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
  }, [value])
  return <div ref={container} className="code http-code" />
}
