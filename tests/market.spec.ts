import { test, expect } from '@playwright/test'

test('fresh profile can discover plugins without loading commands or reading files', async ({
  page,
}) => {
  const loaded: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/plugins/json/') && /\.tsx?/.test(request.url()))
      loaded.push(request.url())
  })
  await page.goto('/')
  const search = page.getByRole('combobox')
  await expect(page.getByRole('button', { name: '插件市场' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await search.fill('json')
  await expect(page.getByRole('article', { name: 'JSON 插件' })).toBeVisible()
  await search.press('Enter')
  await search.press('Meta+k')
  await search.press('Meta+1')
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await page.getByRole('button', { name: '我的工具' }).click()
  await expect(page.getByRole('button', { name: '插件市场', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '我的工具' })).toBeVisible()
  await expect(search).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '还没有安装插件' })).toBeVisible()
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(page.getByText('没有匹配的已安装插件')).toHaveCount(0)
  await page.getByRole('button', { name: '去插件市场' }).click()
  await expect(page.getByRole('button', { name: '安装插件' })).toBeVisible()
  await page.getByRole('button', { name: '我的工具' }).click()
  await page.keyboard.press('Meta+k')
  await expect(page.locator('.results')).toHaveCount(0)
  await search.fill('json')
  await expect(page.getByText('还没有安装插件')).toBeVisible()
  await search.evaluate((el) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', '{"a":1}')
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    )
  })
  await page.locator('main').evaluate((el) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['{}'], 'test.json'))
    File.prototype.text = async () => {
      document.body.dataset.read = 'yes'
      return '{}'
    }
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
  })
  await expect(page.getByRole('status')).toContainText('请先安装 JSON 插件')
  await expect(page.getByLabel('JSON 编辑器')).toHaveCount(0)
  expect(await page.locator('body').getAttribute('data-read')).toBeNull()
  expect(loaded).toEqual([])
})

test('installation survives reload, uninstall protects drafts and revokes the tool', async ({
  page,
}) => {
  await page.goto('/')
  const install = page.getByRole('button', { name: '安装插件' })
  await install.click()
  const tool = page.getByRole('option', { name: 'JSON 插件' })
  const input = page.getByPlaceholder('搜索已安装的插件')
  await expect(input).toBeVisible()
  await expect(tool).toHaveCount(0)
  await input.fill('json')
  await expect(tool).toBeVisible()
  await page.reload()
  await input.fill('json')
  await tool.click()
  await page.getByText('载入示例').click()
  await page.keyboard.press('Escape')
  const market = page.getByRole('button', { name: '插件市场' })
  await market.click()
  const remove = page.getByRole('button', { name: '卸载', exact: true })
  await remove.click()
  await expect(page.getByRole('alert')).toContainText('草稿')
  await page.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: '打开工具' }).click()
  await expect(page.getByLabel('JSON 编辑器')).toContainText('iTools')
  await page.keyboard.press('Escape')
  await market.click()
  await remove.click()
  await page.getByRole('button', { name: '确认卸载' }).click()
  await expect(install).toBeVisible()
  await page.getByRole('button', { name: '我的工具' }).click()
  await expect(input).toHaveCount(0)
  await expect(page.getByText('还没有安装插件')).toBeVisible()
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(page.locator('.cm-content')).toHaveCount(0)
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await page.reload()
  await expect(install).toBeVisible()
  await install.click()
  await input.fill('json')
  await tool.click()
  await expect(page.getByLabel('JSON 编辑器')).toHaveText('')
})

test('storage failure rolls back registration and allows retry', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function () {
      Storage.prototype.setItem = save
      throw new Error('quota')
    }
  })
  const install = page.getByRole('button', { name: '安装插件' })
  await install.click()
  await expect(page.getByRole('status')).toContainText('安装失败')
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await install.click()
  await page.getByPlaceholder('搜索已安装的插件').fill('json')
  await expect(page.getByRole('option', { name: 'JSON 插件' })).toBeVisible()
})

test('showcase previews static examples, supports search and opens the installed tool', async ({
  page,
}) => {
  await page.goto('/')
  const search = page.getByRole('combobox')
  await page.getByRole('button', { name: '查看详情' }).click()
  const code = page.locator('.sample-window pre')
  await expect(code).toContainText('9223372036854775807')
  await page.getByRole('button', { name: '原始文本' }).click()
  await expect(code).toHaveText('{"app":"iTools","id":9223372036854775807,"local":true}')
  await page.getByRole('button', { name: '修复', exact: true }).click()
  await expect(page.getByRole('button', { name: '修复后' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: '原始文本' }).click()
  await expect(code).toContainText("{app:'iTools'")
  await page.keyboard.press('Escape')
  await expect(page.getByText('精选插件')).toBeVisible()
  await search.fill('unknown')
  await expect(page.getByText('没有匹配的插件')).toBeVisible()
  await search.fill('压缩')
  await expect(page.getByRole('button', { name: '压缩后' })).toBeVisible()
  await expect(page.locator('.cm-editor')).toHaveCount(0)
  await page.getByRole('button', { name: '安装插件' }).click()
  await page.getByPlaceholder('搜索已安装的插件').fill('json')
  await page.getByRole('option', { name: 'JSON 插件' }).click()
  await expect(page.getByLabel('JSON 编辑器')).toHaveText('')
})
