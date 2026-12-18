import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('itools.plugin.json', 'installed'))
})

test('Spotlight lists installed plugins only and clears a failed name search', async ({ page }) => {
  await page.goto('/')
  const input = page.getByRole('combobox', { name: '搜索已安装的插件' })
  const options = page.getByRole('option')
  await expect(input).toBeFocused()
  await expect(page.getByRole('button', { name: '插件市场' })).toBeVisible()
  await expect(input).toHaveAttribute('aria-expanded', 'false')
  await expect(input).not.toHaveAttribute('aria-activedescendant')
  await expect(page.locator('.results')).toHaveCount(0)
  await input.press('Enter')
  await input.fill('   ')
  await input.press('ArrowDown')
  await input.press('Enter')
  await expect(page.locator('.results')).toHaveCount(0)
  await expect(input).toBeFocused()
  await input.fill('jSoN')
  await expect(input).toHaveAttribute('aria-expanded', 'true')
  await expect(options).toHaveCount(1)
  await expect(options).toHaveAccessibleName('JSON 插件')
  await expect(options).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.completion')).toContainText('jSoN 插件 — 打开')
  await input.press('ArrowUp')
  await input.press('ArrowDown')
  await input.press('Meta+k')
  await expect(options).toHaveCount(1)
  await expect(page.getByText(/快捷操作|打开文件|载入示例|格式化/)).toHaveCount(0)
  for (const query of ['修复', 'Base64']) {
    await input.fill(query)
    await expect(options).toHaveCount(0)
    await expect(input).toHaveAttribute('aria-expanded', 'false')
    await input.press('Enter')
    await expect(page.getByText('没有匹配的已安装插件')).toBeVisible()
    await expect(page.getByText('还没有安装插件')).toHaveCount(0)
  }
  await page.getByRole('button', { name: '清空搜索' }).click()
  await expect(input).toHaveValue('')
  await expect(input).toBeFocused()
  await expect(page.locator('.results')).toHaveCount(0)
  await input.fill('xxx')
  await input.press('Escape')
  await expect(input).toHaveValue('')
  await expect(page.locator('.results')).toHaveCount(0)
  await input.fill('json')
  await page.getByRole('button', { name: '清除搜索' }).click()
  await expect(input).toBeFocused()
  await expect(page.locator('.results')).toHaveCount(0)
  await input.fill('json')
  await input.press('Enter')
  await expect(page.getByLabel('JSON 编辑器')).toBeVisible()
})

test('keyboard shortcuts use the draft and preserve history without repeating on return', async ({
  page,
}) => {
  await page.goto('/')
  const input = page.getByRole('combobox', { name: '搜索已安装的插件' })
  await input.fill('json')
  await input.press('Enter')
  await page.getByText('载入示例').click()
  const doc = page.getByLabel('JSON 编辑器')
  const lines = doc.locator('.cm-line')
  await expect(doc).toContainText('iTools')
  const count = await lines.count()
  await page.keyboard.press('Escape')
  await input.fill('json')
  await input.press('Meta+2')
  await expect(lines).toHaveCount(1)
  await page.getByRole('button', { name: /撤销/ }).click()
  await expect(lines).toHaveCount(count)
  await page.keyboard.press('Escape')
  await input.fill('json')
  await input.press('Enter')
  await expect(lines).toHaveCount(count)
  await page.getByRole('button', { name: /重做/ }).click()
  await expect(lines).toHaveCount(1)
})

test('clipboard is only read when a quick action is invoked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        readText() {
          document.body.dataset.read = 'yes'
          return Promise.resolve('{"id":9223372036854775807}')
        },
      },
    })
  })
  await page.goto('/')
  const input = page.getByRole('combobox', { name: '搜索已安装的插件' })
  await input.fill('JSON')
  await expect(page.getByRole('option')).toHaveCount(1)
  expect(await page.locator('body').getAttribute('data-read')).toBeNull()
  await input.press('Meta+1')
  await expect(page.locator('.cm-line')).toHaveCount(3)
  await expect(page.locator('.cm-content')).toContainText('9223372036854775807')
  await expect(page.locator('body')).toHaveAttribute('data-read', 'yes')
  await page.keyboard.press('Meta+z')
  await expect(page.locator('.cm-line')).toHaveCount(1)
})

test('native launcher requests only the height of the visible panel', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 58 })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Macintosh' })
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        async invoke(cmd: string, args: { layout: string; panelHeight: number }) {
          if (cmd === 'set_layout') {
            document.body.dataset.height = String(args.panelHeight)
            document.body.dataset.layout = args.layout
          }
          return true
        },
      },
    })
  })
  await page.goto('/')
  const input = page.getByRole('combobox', { name: '搜索已安装的插件' })
  const panel = page.locator('.launcher')
  const measure = () => panel.evaluate((el: HTMLElement) => el.offsetHeight)
  await expect(input).toBeAttached()
  const home = await measure()
  expect(home).toBeLessThan(80)
  expect(home).toBeGreaterThanOrEqual(58)
  await expect(page.locator('body')).toHaveAttribute('data-height', String(home))
  await page.setViewportSize({ width: 640, height: home })
  await expect(panel).toBeInViewport({ ratio: 1 })
  const top = (await input.boundingBox())!.y
  await input.fill('json')
  const matching = await measure()
  expect(matching).toBeGreaterThan(home)
  await expect(page.locator('body')).toHaveAttribute('data-height', String(matching))
  await page.setViewportSize({ width: 640, height: matching })
  await expect(page.getByRole('option')).toBeInViewport({ ratio: 1 })
  await input.fill('unknown')
  const height = await measure()
  expect(height).toBeGreaterThan(matching)
  await expect(page.locator('body')).toHaveAttribute('data-height', String(height))
  await page.setViewportSize({ width: 640, height })
  await expect(panel).toBeInViewport({ ratio: 1 })
  expect((await input.boundingBox())!.y).toBe(top)
  await input.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-height', String(home))
  await page.getByRole('button', { name: '插件市场' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-layout', 'market')
  await page.setViewportSize({ width: 900, height: 560 })
  await page.getByRole('button', { name: '查看详情' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByText('精选插件')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-layout', 'launcher')
  await expect(page.locator('body')).toHaveAttribute('data-height', String(home))
})
