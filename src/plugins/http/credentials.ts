import type { Draft, Payload } from './request'

// Match entire components or known compound endings. Capitalization cannot be
// used as a word boundary since a header can be lowercased in transit.
const sensitivePart =
  /^(?:auth|oauth2?|authcode|authuser|cookie2?|passw|pwd|session|phpsessid|sig|key)$/
const credentialSuffix =
  /(?:authorization|authentication|cookie|token|secret|password|passwd|credentials?|sessionid|signature|(?:api|auth|session|access|private|secret|client)key)(?:id|value|hash)?$/

export function isSensitiveKey(name: string) {
  return name
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .some((part) => sensitivePart.test(part) || credentialSuffix.test(part))
}

export function originOf(url: string) {
  if (!URL.canParse(url)) return
  const parsed = new URL(url)
  if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.origin
}

export function appendBearer(headers: Payload['headers'], token?: string) {
  if (!token?.trim()) return
  if (/[\r\n\0]/.test(token)) throw new Error('认证令牌不能包含换行符或空字符')
  if (headers.some(([name]) => name.toLowerCase() === 'authorization'))
    throw new Error('请勿同时填写 Authorization 请求头和认证令牌')
  headers.push(['Authorization', 'Bearer ' + token.trim()])
}

// Compare names AND values, independent of row order. Disabled rows retain
// their provenance, but only the outgoing payload can trigger a prompt.
function credentialFields(draft: Draft) {
  const fields: string[] = []
  if (draft.token?.trim()) fields.push(JSON.stringify(['bearer', draft.token.trim()]))
  for (const { key, value } of draft.headers) {
    if (value.trim() && isSensitiveKey(key))
      fields.push(JSON.stringify(['header', key.trim().toLowerCase(), value.trim()]))
  }
  for (const { key, value } of draft.params) {
    if (value && isSensitiveKey(key)) fields.push(JSON.stringify(['query', key, value]))
  }
  return fields.sort()
}

export function hasCredentials(draft: Draft) {
  return credentialFields(draft).length > 0
}

type TrackedDraft = { draft: Draft; origin?: string }

export function trackCredentials(draft: Draft, previous?: TrackedDraft): TrackedDraft {
  const old = previous?.draft
  if (
    old &&
    draft.url === old.url &&
    draft.headers === old.headers &&
    draft.params === old.params &&
    draft.token === old.token
  )
    return { draft, origin: previous.origin }
  const origin = originOf(draft.url)
  if (!previous || origin === previous.origin) return { draft, origin }
  const before = credentialFields(previous.draft)
  if (!before.length) return { draft, origin }
  const after = credentialFields(draft)
  if (!after.length) return { draft, origin }
  // Changing only the destination must never rebind existing credentials.
  // A mix of credentials from different targets has no trusted origin.
  const unchanged = before.length === after.length && before.every((field, i) => field === after[i])
  return { draft, origin: unchanged ? previous.origin : undefined }
}

export type CredentialPrompt = { from?: string; to: string }
export type CredentialChoice = 'remove' | 'include'

export function credentialPrompt(
  request: Payload,
  origin?: string,
  approved?: CredentialPrompt,
): CredentialPrompt | undefined {
  const target = new URL(request.url)
  if (target.origin === origin || (target.origin === approved?.to && approved.from === origin))
    return
  const sensitive = ([key, value]: [string, string]) => value && isSensitiveKey(key)
  if (request.headers.some(sensitive) || [...target.searchParams].some(sensitive))
    return { from: origin, to: target.origin }
}

function cleanUrl(url: string) {
  const start = url.indexOf('?')
  const hash = url.indexOf('#')
  if (start < 0 || (hash >= 0 && hash < start)) return url
  // Decode keys for matching, preserving the exact encoding and order of
  // remaining fields (including duplicates, flags and empty values).
  const fields = url.slice(start + 1, hash < 0 ? undefined : hash).split('&')
  const kept = fields.filter((field) => {
    const [key] = new URLSearchParams(field).keys()
    return !key || !isSensitiveKey(key)
  })
  if (kept.length === fields.length) return url
  return (
    url.slice(0, start) +
    (kept.length ? '?' + kept.join('&') : '') +
    (hash < 0 ? '' : url.slice(hash))
  )
}

export function withoutCredentials(draft: Draft): Draft {
  return {
    ...draft,
    token: undefined,
    headers: draft.headers.filter((h) => !isSensitiveKey(h.key)),
    params: draft.params.filter((p) => !isSensitiveKey(p.key)),
    url: cleanUrl(draft.url),
  }
}
