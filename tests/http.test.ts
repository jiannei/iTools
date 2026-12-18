import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from '../src/core/host'
import * as plugin from '../src/plugins/http'
import {
  credentialPrompt,
  hasCredentials,
  isSensitiveKey,
  originOf,
  trackCredentials,
  withoutCredentials,
} from '../src/plugins/http/credentials'
import {
  draft,
  editDraft,
  pair,
  paramsOf,
  parseCurl,
  payload,
  withParams,
} from '../src/plugins/http/request'
import { forRecord } from '../src/plugins/http/records'

test('HTTP registers and releases its own launcher and view', async () => {
  const ctx = await createHost()
  const fiber = ctx.plugin(plugin)
  await fiber
  const cmd = ctx.commands.items.get('http.open')!
  assert.ok(cmd.accepts({ text: 'https://example.com?q=x' }))
  assert.ok(cmd.accepts({ text: "curl -X GET 'http://localhost'" }))
  assert.equal(cmd.accepts({ text: '{}' }), false)
  assert.equal(cmd.accepts({ text: 'https://example.com', filename: 'x.json' }), false)
  assert.ok(ctx.views.pages.has('http.client'))
  await fiber.dispose()
  assert.equal(ctx.commands.items.size + ctx.views.pages.size, 0)
  await ctx.fiber.dispose()
})

test('query editing keeps duplicate keys, unicode, empty values and fragments', () => {
  const url = 'https://example.com/path?a=1&a=2&name=林+知&empty=#part'
  const rows = paramsOf(url)
  assert.deepEqual(rows, [pair('a', '1'), pair('a', '2'), pair('name', '林 知'), pair('empty')])
  rows[1].enabled = false
  assert.equal(
    withParams(url, rows),
    'https://example.com/path?a=1&name=%E6%9E%97+%E7%9F%A5&empty=#part',
  )
  assert.equal(withParams(url, []), 'https://example.com/path#part')
})

test('multiline curl imports request values, rejects files and extra commands', () => {
  const d = parseCurl(
    "curl --request=PATCH 'https://example.com/?a=1&b=2' \\\n -H 'X-Test: hello world' --data-raw '{\"a\": 123}'",
  )
  assert.equal(d.method, 'PATCH')
  assert.deepEqual(payload(d).headers, [
    ['X-Test', 'hello world'],
    ['Content-Type', 'application/x-www-form-urlencoded'],
  ])
  assert.equal(d.body, '{"a": 123}')
  assert.equal(d.params.length, 2)
  const post = parseCurl("curl --location https://example.com --json '{}'")
  assert.equal(post.method, 'POST')
  assert.deepEqual(payload(post).headers, [
    ['Content-Type', 'application/json'],
    ['Accept', 'application/json'],
  ])
  assert.throws(() => parseCurl("curl 'https://example.com/"))
  assert.throws(() => parseCurl('curl https://example.com -d @file'))
  assert.throws(() => parseCurl('curl https://example.com | something'))
  assert.throws(() => parseCurl('curl https://example.com file:///dev/null'))
  assert.throws(() => parseCurl('curl file:///dev/null'))
})

test('request uses enabled headers, never sends a stale GET body or stores auth fields', () => {
  const d = draft('https://example.com/?access_token=secret1&name=hello#private')
  d.headers.push(pair('X-API-Key', 'secret2'), pair('Cookie', 'secret3'), {
    ...pair('X-Dev', 'ignored'),
    enabled: false,
  })
  d.body = '{"form":"secret4"}'
  d.token = 'secret5'
  assert.equal(payload(d).body, '')
  assert.deepEqual(payload(d).headers.at(-1), ['Authorization', 'Bearer secret5'])
  assert.ok(!JSON.stringify(payload(d)).includes('ignored'))
  d.headers.push(pair('AUTHORIZATION', 'secret6'))
  assert.throws(() => payload(d))
  for (const group of ['favorites', 'history'] as const) {
    const safe = forRecord(d, group, false)
    assert.equal(safe.url, 'https://example.com/?name=hello')
    assert.doesNotMatch(JSON.stringify(safe), /private|secret/)
  }
  assert.throws(() => payload(draft('http://user:password@example.com/')))
  assert.throws(() =>
    payload({ ...draft('https://example.com/'), headers: [pair('X-Data', 'x\r\nbad')] }),
  )
})

test('credentials use the normalized HTTP origin and can be removed without changing the draft', () => {
  const origin = originOf('https://API.example.test:443/a?x=1')
  assert.equal(origin, 'https://api.example.test')
  assert.equal(originOf('https://api.example.test/b#anchor'), origin)
  for (const other of [
    'http://api.example.test',
    'https://api.example.test:444',
    'https://other.example.test',
  ])
    assert.notEqual(originOf(other), origin)
  assert.equal(originOf('https://'), undefined)
  const d = draft('https://api.example.test/a')
  d.headers.push(pair('X-Author', 'alice'), { ...pair('cOoKiE', 'private'), enabled: false })
  assert.ok(hasCredentials(d))
  d.headers.push(pair('X-API-Key', 'private'))
  d.token = 'private'
  const safe = withoutCredentials(d)
  assert.equal(hasCredentials(safe), false)
  assert.deepEqual(payload(safe).headers, [
    ['Accept', 'application/json'],
    ['X-Author', 'alice'],
  ])
  assert.equal(d.token, 'private')
  assert.equal(d.headers.length, 4)
})

test('records and credential warnings recognize sensitive names without swallowing author filters', () => {
  for (const name of [
    'auth',
    'aUtHoRiZaTiOn',
    'Proxy-Authorization',
    'X-AUTH-TOKEN',
    'X-CSRFToken',
    'accessToken',
    'refresh_token',
    'X-API-Key',
    'apiKey',
    'Cookie',
    'cOoKiE',
    'JSESSIONID',
    'client_secret',
    'sessionId',
    'password',
    'signature',
    'X-Amz-Credential',
  ])
    assert.ok(isSensitiveKey(name), name)
  for (const name of ['author', 'authorId', 'X-Author', 'authority', 'book_author_name', 'monkey'])
    assert.equal(isSensitiveKey(name), false, name)

  const url = 'https://example.test/posts?author=alice&authorId=42&limit=10'
  const d = draft(url + '&access_token=private&%61piKey=private')
  d.headers.push(pair('X-Author', 'alice'), pair('aUtHoRiZaTiOn', 'private'))
  for (const group of ['favorites', 'history'] as const) {
    const saved = forRecord(d, group, true)
    assert.equal(saved.url, url)
    assert.deepEqual(saved.params, paramsOf(url))
    assert.doesNotMatch(JSON.stringify(saved), /private/)
    assert.equal(
      saved.headers.some((h) => h.key === 'X-Author'),
      group === 'favorites',
    )
  }
})

test('GET and HEAD never record a draft body, even when saveBody is true', () => {
  const d = draft('https://example.test')
  d.body = 'previous post'
  for (const group of ['favorites', 'history'] as const) {
    for (const method of ['GET', 'HEAD'] as const) {
      d.method = method
      assert.equal(forRecord(d, group, true).body, '')
      assert.equal(payload(d).body, '')
    }
    d.method = 'POST'
    assert.equal(forRecord(d, group, true).body, 'previous post')
    assert.equal(forRecord(d, group, false).body, '')
  }
})

test('favorites keep disabled duplicate parameters but history reflects the transmitted query', () => {
  const d = draft('https://example.test?a=1&a=2&api_key=private&empty=')
  d.params[1].enabled = false
  d.params[2].enabled = false
  d.url = withParams(d.url, d.params)
  d.headers[0].enabled = false
  const favorite = forRecord(d, 'favorites', true)
  assert.deepEqual(favorite.params, [
    pair('a', '1'),
    { ...pair('a', '2'), enabled: false },
    pair('empty'),
  ])
  assert.doesNotMatch(JSON.stringify(favorite), /private/)
  assert.equal(favorite.url, 'https://example.test?a=1&empty=')
  const history = forRecord(d, 'history', true)
  assert.deepEqual(history.params, [pair('a', '1'), pair('empty')])
  assert.deepEqual(history.headers, [])
  assert.equal(history.url, favorite.url)
})

test('cURL ANSI-C quotes decode common escapes and fail closed on unsupported syntax', () => {
  const prefix = 'curl https://example.test '
  const json = parseCurl(prefix + `--data-raw $'{"msg":"abc"}'`)
  assert.equal(payload(json).body, '{"msg":"abc"}')
  const text = parseCurl(prefix + String.raw`-H $'X-Note: it\'s ok' --data-raw $'a\r\nb\t\\end'`)
  assert.deepEqual(text.headers[0], pair('X-Note', "it's ok"))
  assert.equal(text.body, 'a\r\nb\t\\end')
  assert.equal(parseCurl(prefix + String.raw`-d '$HOME\n'`).body, '$HOME\\n')
  assert.throws(() => parseCurl(prefix + String.raw`-d $'bad\x00'`), /转义/)
  assert.throws(() => parseCurl(prefix + `-d $'unclosed`), /引号/)
  assert.throws(() => parseCurl(prefix + `-d $'@file'`), /文件/)
})

test('cross-origin prompts and removal cover the outgoing query without rewriting public fields', () => {
  const query = '?tag=a%20b&access_token=private1&flag&%61pi%5Fkey=private2&tag=%2F&empty=#view'
  const original = draft('https://a.example.test/items' + query)
  const first = trackCredentials(original)
  assert.ok(hasCredentials(original))
  assert.equal(credentialPrompt(payload(original), first.origin), undefined)
  const moved = trackCredentials(
    editDraft(original, { url: 'https://b.example.test/items' + query }),
    first,
  )
  const request = payload(moved.draft)
  const warning = credentialPrompt(request, moved.origin)
  assert.deepEqual(warning, { from: 'https://a.example.test', to: 'https://b.example.test' })
  assert.equal(credentialPrompt(request, moved.origin, warning), undefined)
  assert.ok(
    credentialPrompt({ ...request, url: 'https://c.example.test/' + query }, moved.origin, warning),
  )

  const disabled = { ...pair('extra', 'public'), enabled: false }
  const mixed = {
    ...moved.draft,
    token: 'private3',
    params: [...moved.draft.params, disabled, { ...pair('authKey', 'private4'), enabled: false }],
    headers: [pair('x-authkey', 'private5'), pair('X-Author', 'alice')],
  }
  const clean = withoutCredentials(mixed)
  assert.equal(clean.url, 'https://b.example.test/items?tag=a%20b&flag&tag=%2F&empty=#view')
  assert.deepEqual(clean.params, [...paramsOf(clean.url), disabled])
  assert.deepEqual(clean.headers, [pair('X-Author', 'alice')])
  assert.doesNotMatch(JSON.stringify(clean), /private/)
  assert.equal(credentialPrompt(payload(clean), moved.origin), undefined)
  assert.equal(withoutCredentials({ ...mixed, params: [] }).url, clean.url)
  assert.equal(
    withoutCredentials(draft('https://example.test/?token=value#view')).url,
    'https://example.test/#view',
  )
  assert.equal(mixed.url, request.url)
})

test('disabled query credentials keep their origin but only prompt when actually sent', () => {
  const d = draft('https://a.example.test/path?access_token=private')
  const off = editDraft(d, { params: [{ ...d.params[0], enabled: false }] })
  const moved = trackCredentials(
    editDraft(off, { url: 'https://b.example.test/path' }),
    trackCredentials(off),
  )
  assert.equal(credentialPrompt(payload(moved.draft), moved.origin), undefined)
  const on = trackCredentials(editDraft(moved.draft, { params: d.params }), moved)
  assert.equal(credentialPrompt(payload(on.draft), on.origin)?.from, 'https://a.example.test')
})

test('credential comparisons use names, values and duplicates independently of header positions', () => {
  const original = draft('https://a.example.test')
  original.headers = [pair('Cookie', 'a'), pair('X-AuthKey', 'a'), pair('X-Note', 'b')]
  const moved = trackCredentials(
    {
      ...original,
      url: 'https://b.example.test',
      headers: [pair('X-Note', 'b'), pair('x-authkey', 'a'), pair('COOKIE', 'a')],
    },
    trackCredentials(original),
  )
  assert.equal(moved.origin, 'https://a.example.test')
  for (const headers of [
    [pair('X-API-Key', 'b'), ...moved.draft.headers.slice(1)],
    [...moved.draft.headers, pair('x-authkey', 'a')],
    [pair('X-Note', 'b'), pair('x-authkey', 'other'), pair('Cookie', 'a')],
  ]) {
    const mixed = trackCredentials({ ...moved.draft, headers }, moved)
    assert.equal(mixed.origin, undefined)
    const back = trackCredentials({ ...mixed.draft, url: original.url }, mixed)
    assert.ok(credentialPrompt(payload(back.draft), back.origin))
  }
})

test('sensitive compound names have the same policy for every casing and both storage collections', () => {
  for (const key of ['X-AuthKey', 'X-SessionKey', 'AuthKey', 'X-API-Key', 'sessionKey']) {
    for (const spelling of [key, key.toLowerCase(), key.toUpperCase()]) {
      const d = draft('https://a.example.test/?' + spelling + '=private&authorId=42')
      d.headers.push(pair(spelling, 'private'))
      assert.ok(isSensitiveKey(spelling), spelling)
      assert.ok(
        credentialPrompt(
          payload({ ...d, url: 'https://b.example.test' }),
          'https://a.example.test',
        ),
      )
      for (const collection of ['favorites', 'history'] as const) {
        const saved = forRecord(d, collection, true)
        assert.equal(saved.url, 'https://a.example.test/?authorId=42')
        assert.doesNotMatch(JSON.stringify(saved), /private/)
      }
    }
  }
})

test('URL edits replace only enabled parameters, even with duplicate names', () => {
  const d = draft('https://example.test/a?id=1&id=2&filter=old')
  const hidden = { ...d.params[1], enabled: false }
  const off = editDraft(d, { params: [d.params[0], hidden, d.params[2]] })
  const edited = editDraft(off, { url: 'https://example.test/v2?id=3&filter=new#view' })
  assert.deepEqual(edited.params, [pair('id', '3'), hidden, pair('filter', 'new')])
  assert.equal(
    editDraft(edited, { params: edited.params.map((row) => ({ ...row, enabled: true })) }).url,
    'https://example.test/v2?id=3&id=2&filter=new#view',
  )
  const removedQuery = editDraft(edited, { url: 'https://example.test/v3' })
  assert.deepEqual(removedQuery.params, [hidden])
  assert.deepEqual(draft(removedQuery.url).params, [])
})

test('cURL permits explicitly empty data but rejects missing arguments and empty methods', () => {
  const prefix = 'curl https://example.test/ '
  for (const option of [
    "-d ''",
    '--data ""',
    "--data-raw ''",
    "--data-raw $''",
    '--data-raw=',
    "--data-binary ''",
  ]) {
    const request = payload(parseCurl(prefix + option))
    assert.equal(request.method, 'POST', option)
    assert.equal(request.body, '')
    assert.deepEqual(request.headers, [['Content-Type', 'application/x-www-form-urlencoded']])
  }
  assert.equal(parseCurl(prefix + "-X PUT -d ''").method, 'PUT')
  for (const option of ['-d', '--data-raw', "-X ''", '--url=', "-H ''"])
    assert.throws(() => parseCurl(prefix + option))
})
