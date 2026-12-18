import { test, expect, type Page } from '@playwright/test'

// Exercise multiple bundled versions without adding demo entries to the shipped catalog.
test('cards filter by name, retry a failed update and persist batch updates', async ({ page }) => {
  await page.route('**/src/plugins/catalog.ts*', async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    await route.fulfill({
      response,
      body:
        body +
        `
      const old={version:'0.0.1',load:jsonListing.load}
      jsonListing.previous=[old]
      jsonListing.load=async()=>{
        if(!sessionStorage.getItem('failed')){
          sessionStorage.setItem('failed','yes')
          throw Error('load failed')
        }
        return old.load()
      }
      for(const id of ['time','url']){
        const command=id+'.open'
        const load=async()=>({
          name:id,inject:['commands'],
          apply(ctx){ctx.effect(()=>ctx.commands.register({id:command,title:id,label:id}))}
        })
        catalog.push({...jsonListing,id,command,title:id+' 插件',load,previous:[{version:'0.0.1',load}]})
      }
    `,
    })
  })
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', 'yes')
    for (const id of ['json', 'time', 'url'])
      localStorage.setItem('itools.plugin.' + id, 'installed:0.0.1')
  })
  await page.goto('/')
  await openManagement(page)
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(3)
  const input = page.getByRole('textbox', { name: '搜索已安装插件' })
  await input.fill('unknown')
  await expect(page.getByText('没有匹配的已安装插件')).toBeVisible()
  await page.getByRole('button', { name: '清空搜索' }).click()
  await input.fill('JsOn')
  await expect(cards).toHaveCount(1)
  await page.getByRole('button', { name: '查看JSON 插件详情' }).click()
  await expect(page.getByRole('dialog')).toContainText('版本说明')
  await page.keyboard.press('Escape')
  await expect(input).toHaveValue('JsOn')
  await cards.getByRole('button', { name: '更新', exact: true }).click()
  await expect(cards).toContainText('更新失败，仍可使用 v0.0.1')
  await cards.getByRole('button', { name: '重试' }).click()
  await expect(cards).toContainText('已是最新')
  await input.fill('')
  await page.getByRole('button', { name: /可更新/ }).click()
  await expect(cards).toHaveCount(2)
  await page.getByRole('button', { name: '全部更新' }).click()
  await expect(page.getByText('没有待更新的插件')).toBeVisible()
  await page.reload()
  await openManagement(page)
  await expect(page.getByText('已是最新')).toHaveCount(3)
  await page.setViewportSize({ width: 375, height: 720 })
  await expect(cards.first()).toBeInViewport()
  const panel = page.locator('.installed-plugins')
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

async function openManagement(page: Page) {
  await page.getByRole('button', { name: '插件市场', exact: true }).click()
  await page.getByRole('button', { name: '我的工具' }).click()
  await expect(page.getByRole('heading', { name: '我的工具' })).toBeVisible()
}

test('empty library keeps search and filters above the marketplace shortcut', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '我的工具' }).click()
  const input = page.getByRole('textbox', { name: '搜索已安装插件' })
  const filters = page.getByRole('group', { name: '插件筛选' })
  const installed = filters.getByRole('button', { name: '已安装 0' })
  const updates = filters.getByRole('button', { name: '可更新 0' })
  const empty = page.getByRole('heading', { name: '还没有安装插件' })
  await expect(input).toBeVisible()
  await expect(installed).toHaveAttribute('aria-pressed', 'true')
  await expect(updates).toBeVisible()
  await expect(empty).toBeVisible()
  await input.fill('json')
  await updates.click()
  await expect(updates).toHaveAttribute('aria-pressed', 'true')
  await expect(empty).toBeVisible()
  await expect(input).toHaveValue('json')
  await page.getByRole('button', { name: '去插件市场' }).click()
  await expect(page.getByRole('button', { name: '安装插件' })).toBeVisible()
})

test('one plugin supports name search and installed or updatable filters', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '安装插件' }).click()
  await openManagement(page)
  const input = page.getByRole('textbox', { name: '搜索已安装插件' })
  const filters = page.getByRole('group', { name: '插件筛选' })
  const installed = filters.getByRole('button', { name: /已安装/ })
  const updates = filters.getByRole('button', { name: /可更新/ })
  const card = page.getByRole('article', { name: 'JSON 插件' })
  await expect(input).toBeFocused()
  await expect(installed).toHaveAttribute('aria-pressed', 'true')
  await expect(installed).toContainText('1')
  await expect(updates).toContainText('0')
  await input.fill('unknown')
  await expect(card).toHaveCount(0)
  await expect(page.getByText('没有匹配的已安装插件')).toBeVisible()
  await expect(filters).toBeVisible()
  await input.fill('JsOn')
  await expect(card).toBeVisible()
  await updates.click()
  await expect(updates).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('没有待更新的插件')).toBeVisible()
  await expect(card).toHaveCount(0)
  await installed.click()
  await expect(input).toHaveValue('JsOn')
  await expect(card).toBeVisible()
})

test('one plugin occupies the first column and shows release notes only in details', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '安装插件' }).click()
  await openManagement(page)
  const card = page.getByRole('article', { name: 'JSON 插件' })
  await expect(card).toBeVisible()
  const grid = page.locator('.plugin-cards')
  const width = await grid.evaluate((el) => {
    const gap = parseFloat(getComputedStyle(el).columnGap)
    return (el.clientWidth - gap) / 2
  })
  const box = (await card.boundingBox())!
  expect(box.width).toBeCloseTo(width, 0)
  expect(box.x).toBeCloseTo((await grid.boundingBox())!.x, 0)
  const notes = page.getByRole('heading', { name: /版本说明/ })
  await expect(notes).toHaveCount(0)
  await card.getByRole('button', { name: /详情/ }).click()
  await expect(page.getByRole('dialog', { name: '插件详情' })).toContainText('版本说明')
  await page.getByRole('button', { name: '关闭详情' }).click()
  await expect(notes).toHaveCount(0)
  await expect(card).toBeVisible()
})

test('single installed plugin protects a draft and supports undo', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: '安装插件' }).click()
  const launcher = page.getByRole('combobox', { name: '搜索已安装的插件' })
  await launcher.fill('json')
  await launcher.press('Enter')
  await page.getByText('载入示例').click()
  await page.keyboard.press('Escape')
  await openManagement(page)
  const card = page.getByRole('article', { name: 'JSON 插件' })
  await expect(card).not.toContainText('版本说明')
  await expect(card).toContainText('已是最新')
  await expect(launcher).toHaveCount(0)
  await expect(page.getByRole('button', { name: '我的工具' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('button', { name: '我的工具' })).toContainText('1')
  await expect(page.getByText('功能预览')).toHaveCount(0)
  const remove = card.getByRole('button', { name: '卸载' })
  await remove.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('alert')).toContainText('草稿')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(card).toBeVisible()
  await remove.click()
  await dialog.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: '插件市场', exact: true }).click()
  await page.getByRole('button', { name: '打开工具' }).click()
  await expect(page.getByLabel('JSON 编辑器')).toContainText('iTools')
  const lines = page.locator('.cm-line')
  const originalLines = await lines.count()
  await page.keyboard.press('Meta+Shift+Enter')
  await expect(lines).toHaveCount(1)
  await page.keyboard.press('Escape')
  await openManagement(page)
  await remove.click()
  await dialog.getByRole('button', { name: '确认卸载' }).click()
  await expect(page.getByText('还没有安装插件')).toBeVisible()
  await expect(page.getByRole('button', { name: '我的工具' })).toContainText('0')
  await expect(page.locator('input[type=file]')).toHaveCount(0)
  await expect(page.locator('.cm-content')).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('itools.plugin.json'))).toBeNull()
  await page.getByRole('button', { name: '撤销卸载' }).click()
  await expect(card).toBeVisible()
  await expect(page.getByRole('button', { name: '我的工具' })).toContainText('1')
  await page.keyboard.press('Escape')
  await expect(page.getByText('精选插件')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(launcher).toBeFocused()
  await launcher.fill('json')
  await expect(page.getByRole('option', { name: 'JSON 插件' })).toBeVisible()
  await launcher.press('Enter')
  await expect(page.getByLabel('JSON 编辑器')).toContainText('iTools')
  await expect(lines).toHaveCount(1)
  await page.keyboard.press('Meta+z')
  await expect(lines).toHaveCount(originalLines)
  await page.keyboard.press('Escape')
  await openManagement(page)
  await remove.click()
  await dialog.getByRole('button', { name: '确认卸载' }).click()
  await expect(page.getByRole('button', { name: '撤销卸载' })).toBeVisible()
  await page.clock.fastForward(8000)
  await expect(page.locator('.cm-content')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '撤销卸载' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: '安装插件' })).toBeVisible()
})

test('uninstall errors keep the card, and a successful retry persists', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '安装插件' }).click()
  await openManagement(page)
  await page.evaluate(() => {
    const original = Storage.prototype.removeItem
    Storage.prototype.removeItem = function () {
      Storage.prototype.removeItem = original
      throw Error('storage unavailable')
    }
  })
  const remove = async () => {
    await page.getByRole('button', { name: '卸载', exact: true }).click()
    await page.getByRole('button', { name: '确认卸载' }).click()
  }
  await remove()
  await expect(page.getByRole('status')).toContainText('卸载失败')
  await expect(page.getByRole('article', { name: 'JSON 插件' })).toBeVisible()
  await remove()
  await expect(page.getByText('还没有安装插件')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: '安装插件' })).toBeVisible()
})
