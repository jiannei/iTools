import { withoutCredentials } from './credentials'
import { hasBody, methods, paramsOf, validateUrl, type Draft, type Pair } from './request'

export type Collection = 'favorites' | 'history'
export type Entry = {
  id: string
  name: string
  group?: string
  request: Draft
  date: number
  status?: number
  omitted?: boolean
}
const storageKey = (collection: Collection) => 'itools.http.' + collection

// Use an allow-list for automatically recorded headers. The auth field is
// never included, even when a user explicitly bookmarks the request.
export function forRecord(source: Draft, collection: Collection, saveBody: boolean): Draft {
  validateUrl(source.url.trim())
  const safe = withoutCredentials(source)
  const url = safe.url.trim().split('#')[0]
  // A favorite is editable. Only the history should mirror the active query.
  const params = collection === 'favorites' ? safe.params.filter((p) => p.key) : paramsOf(url)
  const headers = safe.headers.filter(
    (h) =>
      h.key.trim() &&
      (collection === 'favorites' || (h.enabled && /^(accept|content-type)$/i.test(h.key.trim()))),
  )
  const body = saveBody && hasBody(source.method) ? source.body : ''
  return { url, method: source.method, headers, params, body }
}
function validPair(p: Pair) {
  return (
    p && typeof p.key === 'string' && typeof p.value === 'string' && typeof p.enabled === 'boolean'
  )
}
export function readRecords(collection: Collection): Entry[] {
  try {
    const items: Entry[] = JSON.parse(localStorage.getItem(storageKey(collection)) || '[]')
    const entries = items.filter((entry) => {
      const d = entry?.request
      return (
        d &&
        methods.includes(d.method) &&
        typeof d.url === 'string' &&
        typeof d.body === 'string' &&
        Array.isArray(d.headers) &&
        d.headers.every(validPair) &&
        Array.isArray(d.params) &&
        d.params.every(validPair) &&
        typeof entry.id === 'string' &&
        typeof entry.name === 'string' &&
        (entry.group === undefined || typeof entry.group === 'string') &&
        typeof entry.date === 'number' &&
        (entry.status === undefined || typeof entry.status === 'number')
      )
    })
    // Apply current credential rules to older records before displaying or replaying them.
    for (const entry of entries) {
      entry.request = withoutCredentials(entry.request)
      if (!hasBody(entry.request.method)) {
        entry.request.body = ''
        delete entry.omitted
      }
    }
    return entries
  } catch {
    return []
  }
}

export function writeRecords(collection: Collection, items: Entry[]) {
  // A history entry can replay its body for this session only.
  const saved =
    collection === 'favorites'
      ? items
      : items.map(({ request, ...entry }) => ({
          ...entry,
          omitted: entry.omitted || !!request.body,
          request: { ...request, body: '' },
        }))
  localStorage.setItem(storageKey(collection), JSON.stringify(saved))
}
