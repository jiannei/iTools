import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from '../src/core/host'
import * as plugin from '../src/plugins/json'
import { inspect, transform } from '../src/plugins/json/transform'

test('preserves raw tokens, empty collections and duplicate keys', () => {
  const input =
    '{"id":9223372036854775807,"id":1.00e+3,"s":"a b\\n\\u4e00","kids":[[],{},false,null]}'
  const pretty = transform(input, 'pretty', 4)
  assert.match(pretty, /\n    "id": 9223372036854775807/)
  assert.equal(transform(pretty, 'minify'), input)
  assert.ok(inspect(pretty)?.warning)
  assert.equal(inspect('[{"a":1},{"a":2}]'), undefined)
})
test('invalid JSON is not silently changed', () => {
  for (const text of ['{"a":}', '[1,]', '/*hi*/ {}', '{"x": 01}', 'bad', '{', ' ', 'true true']) {
    assert.ok(inspect(text), text)
    assert.throws(() => transform(text, 'pretty'))
  }
})
test('repair and escape roundtrip', () => {
  const input = "{a:'中文',}"
  assert.equal(transform(input, 'repair'), '{\n  "a": "中文"\n}')
  assert.equal(transform(transform(input, 'escape'), 'unescape'), input)
  assert.equal(transform('{\\"key\\":1}', 'unescape'), '{"key":1}')
})
test('Cordis unregisters both contributions and permits reloading', async () => {
  const ctx = await createHost()
  for (let i = 0; i < 2; i++) {
    const fiber = ctx.plugin(plugin)
    await fiber
    assert.ok(ctx.commands.items.has('json.open'))
    assert.ok(ctx.views.pages.has('json.editor'))
    await fiber.dispose()
    assert.equal(ctx.views.pages.size, 0)
    assert.equal(ctx.commands.items.size, 0)
  }
  await ctx.fiber.dispose()
})

test('market examples match the transformations shipped in the JSON plugin', async () => {
  const { jsonListing } = await import('../src/plugins/catalog')
  for (const example of jsonListing.previews) {
    assert.equal(transform(example.before, example.id), example.after)
  }
})
