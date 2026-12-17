import { createScanner, SyntaxKind, visit, printParseErrorCode } from 'jsonc-parser'
import { jsonrepair } from 'jsonrepair'

export type Issue = { offset: number; length: number; message: string; warning?: boolean }

const messages: Record<string, string> = {
  InvalidSymbol: '无法识别的字符',
  InvalidNumberFormat: '数字格式错误',
  PropertyNameExpected: '属性名需要双引号',
  ValueExpected: '缺少值',
  ColonExpected: '缺少冒号',
  CommaExpected: '缺少逗号',
  CloseBraceExpected: '缺少右花括号 }',
  CloseBracketExpected: '缺少右方括号 ]',
  EndOfFileExpected: '末尾有多余内容',
  InvalidCommentToken: 'JSON 不支持注释',
  UnexpectedEndOfString: '字符串未闭合',
  UnexpectedEndOfNumber: '数字不完整',
  InvalidEscapeCharacter: '无效转义字符',
  InvalidUnicode: '无效 Unicode 转义',
  InvalidCharacter: '非法字符',
}

export function inspect(source: string): Issue | undefined {
  let error: Issue | undefined
  let duplicate: Issue | undefined
  const scopes: Set<string>[] = []
  try {
    visit(
      source,
      {
        onObjectBegin() {
          scopes.push(new Set())
        },
        onObjectEnd() {
          scopes.pop()
        },
        onObjectProperty(key, offset, length) {
          const keys = scopes.at(-1)
          if (keys?.has(key))
            duplicate ??= { offset, length, warning: true, message: '重复属性：' + key }
          keys?.add(key)
        },
        onError(code, offset, length) {
          error ??= {
            offset,
            length,
            message: messages[printParseErrorCode(code)] ?? 'JSON 格式错误',
          }
        },
      },
      { disallowComments: true, allowTrailingComma: false },
    )
  } catch {
    return { offset: 0, length: 1, message: '嵌套层数过多' }
  }
  return error ?? duplicate
}

export type Operation = 'pretty' | 'minify' | 'escape' | 'unescape' | 'repair'

// Copy raw tokens so large integers, exponent notation and duplicate keys survive.
function layout(source: string, spaces: number) {
  const scanner = createScanner(source, true)
  let depth = 0
  let prev: SyntaxKind = SyntaxKind.Unknown
  const out: string[] = []
  const newline = () => {
    if (spaces) out.push('\n', ' '.repeat(depth * spaces))
  }
  for (let kind = scanner.scan(); kind !== SyntaxKind.EOF; kind = scanner.scan()) {
    const closing = kind === SyntaxKind.CloseBraceToken || kind === SyntaxKind.CloseBracketToken
    const afterOpen = prev === SyntaxKind.OpenBraceToken || prev === SyntaxKind.OpenBracketToken
    if (closing) depth--
    if (closing !== afterOpen || prev === SyntaxKind.CommaToken) newline()
    out.push(source.slice(scanner.getTokenOffset(), scanner.getPosition()))
    if (kind === SyntaxKind.ColonToken && spaces) out.push(' ')
    if (kind === SyntaxKind.OpenBraceToken || kind === SyntaxKind.OpenBracketToken) depth++
    prev = kind
  }
  return out.join('')
}

export function transform(source: string, operation: Operation, spaces = 2) {
  if (operation === 'escape') return JSON.stringify(source)
  if (operation === 'unescape') {
    const raw = source.trim()
    try {
      const result = JSON.parse(raw.startsWith('"') ? raw : '"' + source + '"')
      if (typeof result === 'string') return result
    } catch {
      /* show an actionable message below */
    }
    throw new Error('请提供已转义的 JSON 字符串')
  }
  if (operation === 'repair') {
    try {
      source = jsonrepair(source)
    } catch {
      throw new Error('无法自动修复，请检查标记的位置')
    }
  }
  const issue = inspect(source)
  if (issue && !issue.warning) throw new Error(issue.message)
  return layout(source, operation === 'minify' ? 0 : spaces)
}
