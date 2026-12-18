import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('itools.plugin.json', 'installed'))
})

test('launcher, formatting, keyboard, error recovery and draft', async ({ page }) => {
  page.on('pageerror', (err) => {
    throw err
  })
  await page.goto('/')
  const search = page.getByPlaceholder('搜索已安装的插件')
  await search.fill('json')
  await search.press('Enter')
  const doc = page.getByLabel('JSON 编辑器')
  await expect(doc).toBeVisible()
  await page.getByText('载入示例').click()
  await expect(page.getByText('JSON 有效')).toBeVisible()
  await page.keyboard.press('Meta+Shift+Enter')
  await expect(doc.locator('.cm-line')).toHaveCount(1)
  await page.keyboard.press('Meta+Enter')
  await expect(doc.locator('.cm-line')).not.toHaveCount(1)
  await page.keyboard.press('Meta+f')
  await expect(page.locator('.cm-search')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-search')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(search).toBeVisible()
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await search.fill('json')
  await search.press('Enter')
  await expect(doc).toContainText('iTools')
  await page.getByLabel('清空', { exact: true }).click()
  await page.keyboard.insertText("{bad:'ok',}")
  await expect(page.locator('.error')).toBeVisible()
  await page.getByText('修复', { exact: true }).click()
  await expect(page.locator('.valid')).toBeVisible()
  await page.getByLabel('撤销', { exact: false }).click()
  await expect(page.locator('.error')).toBeVisible()
})
test('open file, preserve integers and download', async ({ page }) => {
  await page.goto('/')
  const text = '{"id":9223372036854775807}'
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(text) })
  await page.getByText('格式化', { exact: true }).click()
  await expect(page.locator('.code')).toContainText('9223372036854775807')
  await page.getByText('压缩', { exact: true }).click()
  const saved = page.waitForEvent('download')
  await page.keyboard.press('Meta+s')
  const stream = await (await saved).createReadStream()
  let content = ''
  for await (const part of stream) content += part.toString()
  expect(content).toEqual(text)
})

test('paste into the launcher and drop into an active editor', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 214 })
  await page.goto('/')
  await page.getByPlaceholder('搜索已安装的插件').waitFor()
  await expect(page.getByRole('combobox')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('option')).toHaveCount(0)
  await page.locator('.query input').evaluate((el) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', '{"pasted":true}')
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    )
  })
  await expect(page.locator('.cm-content')).toContainText('pasted')
  await page.setViewportSize({ width: 920, height: 610 })
  await page.locator('.cm-content').evaluate((el) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(
      new File(['{"dropped":true}'], 'second.json', { type: 'application/json' }),
    )
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
  })
  await expect(page.locator('.cm-content')).toContainText('dropped')
  await expect(page.locator('.filename')).toHaveText('second.json')
  await page.getByLabel('格式化缩进').selectOption('4')
  await page.getByText('格式化', { exact: true }).click()
  await expect(page.locator('.cm-line').nth(1)).toHaveText('    "dropped": true')
  await page.getByText('转义', { exact: true }).click()
  await expect(page.locator('.cm-line')).toHaveCount(1)
  await page.getByText('去转义', { exact: true }).click()
  await expect(page.locator('.cm-line')).toHaveCount(3)
})

test('opening a file resets history, clearing keeps the current document undoable', async ({
  page,
}) => {
  await page.goto('/')
  const file = page.locator('input[type=file]')
  const name = page.locator('.filename')
  const doc = page.getByLabel('JSON 编辑器')
  for (const id of ['first', 'second']) {
    await file.setInputFiles({
      name: id + '.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ id })),
    })
    await expect(name).toHaveText(id + '.json')
  }
  await page.keyboard.press('Meta+z')
  await expect(doc).toHaveText('{"id":"second"}')
  await expect(name).toHaveText('second.json')
  await page.getByLabel('清空', { exact: true }).click()
  await expect(page.getByText('等待输入')).toBeVisible()
  await expect(name).toHaveText('second.json')
  await page.getByLabel('撤销', { exact: false }).click()
  await expect(doc).toHaveText('{"id":"second"}')
  await expect(name).toHaveText('second.json')
  await page.getByLabel('重做', { exact: false }).click()
  await expect(page.getByText('等待输入')).toBeVisible()
  await expect(name).toHaveText('second.json')
})

test('late file contents and read failures cannot supersede a newer file', async ({ page }) => {
  await page.goto('/')
  const release = await page.evaluateHandle(() => {
    const read = File.prototype.text
    let complete: () => void
    const gate = new Promise<void>((resolve) => {
      complete = resolve
    })
    File.prototype.text = async function () {
      if (this.name === 'latest.json') return read.call(this)
      await gate
      if (this.name === 'broken.json') throw new Error('read failed')
      return '"stale"'
    }
    return () => complete()
  })
  for (const name of ['slow.json', 'broken.json', 'latest.json']) {
    await page.locator('input[type=file]').setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from('"latest"'),
    })
  }
  await expect(page.locator('.filename')).toHaveText('latest.json')
  await release.evaluate(async (finish) => {
    finish()
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await expect(page.locator('.filename')).toHaveText('latest.json')
  await expect(page.getByLabel('JSON 编辑器')).toHaveText('"latest"')
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('large documents use a worker for diagnostics, byte counts and transformations', async ({
  page,
}) => {
  await page.goto('/')
  const text =
    '{"id":9223372036854775807,"id":1.00e+3,"nested":{"a":true},"data":[' +
    '"中文",'.repeat(100_000) +
    'null]}'
  const jobs = await page.evaluateHandle(() => {
    const sent: string[] = []
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (job) {
      sent.push(job.operation ?? 'inspect')
      post.call(this, job)
    }
    return sent
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'large.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  })
  await expect(page.locator('footer .warning')).toContainText('重复属性：id')
  await expect(page.locator('.cm-lintRange-warning')).toBeVisible()
  await expect(
    page.locator('.cm-line').getByText('9223372036854775807', { exact: true }),
  ).toBeVisible()
  await expect(page.locator('footer')).toContainText(Buffer.byteLength(text) + ' B')
  await page.getByText('格式化', { exact: true }).click()
  await expect(page.locator('footer')).toContainText('100010 行')
  await expect(page.locator('footer .warning')).toContainText('第 3 行')
  await expect(page.locator('.cm-foldGutter [title="Fold line"]').first()).toBeVisible()
  await page.keyboard.press('Meta+Shift+Enter')
  await expect(page.locator('footer')).toContainText('1 行')
  await expect(page.locator('footer')).toContainText(Buffer.byteLength(text) + ' B')
  expect(await jobs.jsonValue()).toEqual(['inspect', 'pretty', 'inspect', 'minify', 'inspect'])
  await expect(page.getByLabel('JSON 编辑器')).toContainText('9223372036854775807')
})

test('late worker results cannot overwrite subsequent edits', async ({ page }) => {
  await page.goto('/')
  const deliver = await page.evaluateHandle(() => {
    const post = Worker.prototype.postMessage
    let reply: (() => void) | undefined
    Worker.prototype.postMessage = function (job) {
      if (!job.operation) return post.call(this, job)
      const listener = this.onmessage!
      reply = () =>
        listener.call(
          this,
          new MessageEvent('message', {
            data: { type: 'replacement', text: '"stale"' },
          }),
        )
    }
    return () => {
      if (!reply) throw new Error('Expected a background transformation')
      reply()
    }
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'large.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify('a'.repeat(25000))),
  })
  await expect(page.locator('.valid')).toBeVisible()
  await page.getByText('格式化', { exact: true }).click()
  await page.getByLabel('清空', { exact: true }).click()
  await page.keyboard.insertText('{"new":true}')
  await expect(page.locator('.valid')).toBeVisible()
  await deliver.evaluate((reply) => reply())
  await expect(page.getByLabel('JSON 编辑器')).toHaveText('{"new":true}')
})

test('failed background formatting preserves the document and its diagnostics', async ({
  page,
}) => {
  await page.goto('/')
  const text = '[1,]' + ' '.repeat(20_000)
  await page.locator('input[type=file]').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  })
  const error = page.locator('footer .error')
  await expect(error).toContainText('第 1 行，第 4 列')
  await page.keyboard.press('Meta+Enter')
  await expect(page.getByRole('status')).toHaveText('缺少值')
  await expect(error).toContainText('第 1 行，第 4 列')
  await expect(page.locator('.cm-lintRange-error')).toBeVisible()
  await expect(page.getByLabel('JSON 编辑器')).toContainText('[1,]')
  await expect(page.locator('footer')).toContainText('20004 B')
  await page.getByText('修复', { exact: true }).click()
  await expect(page.locator('.valid')).toBeVisible()
  await expect(page.locator('.cm-lintRange-error')).toHaveCount(0)
  await page.keyboard.press('Meta+z')
  await expect(error).toBeVisible()
  await expect(page.locator('.filename')).toHaveText('invalid.json')
})
