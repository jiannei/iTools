import { basicSetup } from 'codemirror'
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { Compartment, EditorState, type Text, RangeSetBuilder } from '@codemirror/state'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags, highlightTree } from '@lezer/highlight'
import { json, jsonLanguage } from '@codemirror/lang-json'

const language = new Compartment()
const full = json()

// A minified multi-megabyte line makes CodeMirror parse the entire file as one viewport.
function mode(doc: Text) {
  return doc.length >= 500_000 && doc.length / doc.lines >= 10_000 ? compact : full
}

const style = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--key)' },
  { tag: tags.string, color: 'var(--string)' },
  { tag: tags.number, color: 'var(--number)' },
  { tag: [tags.bool, tags.null], color: 'var(--literal)' },
])

function highlightVisible(view: EditorView) {
  const marks = new RangeSetBuilder<Decoration>()
  for (const { from, to } of view.visibleRanges) {
    // The initial viewport can span the whole line before the first layout pass.
    const snippet = view.state.sliceDoc(from, Math.min(to, from + 20_000))
    highlightTree(jsonLanguage.parser.parse(snippet), style, (start, end, cls) => {
      marks.add(from + start, from + end, Decoration.mark({ class: cls }))
    })
  }
  return marks.finish()
}

const compact = ViewPlugin.define(
  (view) => ({
    decorations: highlightVisible(view),
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged)
        this.decorations = highlightVisible(update.view)
    },
  }),
  { decorations: (plugin) => plugin.decorations },
)

export const extensions = (doc: Text, label = 'JSON 编辑器') => [
  basicSetup,
  language.of(mode(doc)),
  EditorState.transactionExtender.of((tr) => {
    if (!tr.docChanged || mode(tr.newDoc) === mode(tr.startState.doc)) return null
    return { effects: language.reconfigure(mode(tr.newDoc)) }
  }),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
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
  syntaxHighlighting(style),
]
