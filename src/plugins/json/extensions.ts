import { basicSetup } from 'codemirror'
import { EditorView } from '@codemirror/view'
import { EditorState } from '@codemirror/state'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { json } from '@codemirror/lang-json'
import { linter } from '@codemirror/lint'
import { inspect } from './transform'

export const extensions = [
  basicSetup,
  json(),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({ 'aria-label': 'JSON 编辑器', spellcheck: 'false' }),
  EditorState.phrases.of({
    Find: '查找',
    Replace: '替换',
    next: '下一个',
    previous: '上一个',
    all: '全部',
    'match case': '区分大小写',
    'by word': '全字匹配',
    regexp: '正则',
    replace: '替换',
    'replace all': '全部替换',
    'Replace all': '全部替换',
    close: '关闭',
  }),
  syntaxHighlighting(
    HighlightStyle.define([
      { tag: tags.propertyName, color: 'var(--key)' },
      { tag: tags.string, color: 'var(--string)' },
      { tag: tags.number, color: 'var(--number)' },
      { tag: [tags.bool, tags.null], color: 'var(--literal)' },
    ]),
  ),
  linter(
    (view) => {
      const text = view.state.doc.toString()
      const issue = text && inspect(text)
      return issue
        ? [
            {
              from: issue.offset,
              to: Math.min(text.length, issue.offset + issue.length),
              severity: issue.warning ? 'warning' : 'error',
              message: issue.message,
            },
          ]
        : []
    },
    { delay: 220 },
  ),
]
