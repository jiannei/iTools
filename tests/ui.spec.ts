import { test, expect } from '@playwright/test'

test('launcher, formatting, keyboard, error recovery and draft', async ({ page }) => {
  page.on('pageerror', (err) => {
    throw err
  })
  await page.goto('/')
  const search = page.getByPlaceholder('搜索工具或粘贴 JSON')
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
  await page.getByPlaceholder('搜索工具或粘贴 JSON').waitFor()
  const footer = await page.locator('footer').boundingBox()
  expect(footer!.y + footer!.height).toBeLessThanOrEqual(214)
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
