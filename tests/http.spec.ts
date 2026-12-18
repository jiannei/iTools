import { once } from 'node:events'
import { createServer } from 'node:http'
import { test, expect, type Page, type Route } from '@playwright/test'
import { draft, type Payload } from '../src/plugins/http/request'

async function start(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('itools.plugin.http', 'installed:0.1.0')
    localStorage.setItem('itools.plugin.json', 'installed:0.1.0')
  })
  await page.goto('/')
}
const launcher = (page: Page) => page.getByRole('combobox', { name: '搜索已安装的插件' })
async function open(page: Page, name = 'http') {
  await launcher(page).fill(name)
  await launcher(page).press('Enter')
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const address = (page: Page) => page.getByRole('textbox', { name: '请求地址' })
const sidebar = (page: Page) => page.getByRole('complementary', { name: '请求记录' })

async function expectStackedPanels(page: Page) {
  await expect(page.getByRole('button', { name: /左右分栏|上下布局|快捷浮窗/ })).toHaveCount(0)
  const request = await page.getByRole('region', { name: '请求配置' }).boundingBox()
  const response = await page.getByRole('region', { name: '响应' }).boundingBox()
  expect(response!.y).toBeGreaterThanOrEqual(request!.y + request!.height)
  expect(response!.x).toBeCloseTo(request!.x, 0)
}

test('market, launcher paste, real request data and local records', async ({ page }) => {
  const calls: string[] = []
  await page.route('**/example-endpoint*', async (route) => {
    const r = route.request()
    calls.push(r.method() + ' ' + r.url() + ' ' + r.postData() + ' ' + r.headers()['x-test'])
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      headers: { 'X-Example': 'a-value' },
      body: '{"id":9223372036854775807,"ok":true}',
    })
  })
  await page.goto('/')
  await page.getByRole('combobox').fill('postman')
  await expect(page.getByRole('article', { name: 'HTTP 请求' })).toBeVisible()
  await button(page, '安装插件').click()
  await launcher(page).evaluate((el) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData(
      'text/plain',
      "curl 'http://127.0.0.1:5197/example-endpoint?x=1' -H 'X-Test: itools' --data-raw '{\"name\":\"test\"}'",
    )
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    )
  })
  await expect(page.getByLabel('请求体编辑器')).toContainText('test')
  await expect(page.getByRole('combobox', { name: '请求方法' })).toHaveValue('POST')
  expect(calls).toHaveLength(0)
  await button(page, '参数').click()
  await page.getByLabel('参数值1').fill('two')
  await expect(address(page)).toHaveValue(/x=two$/)
  await button(page, '认证').click()
  await page.getByLabel('Bearer Token').fill('private-placeholder')
  await page.keyboard.press('Meta+Enter')
  const out = page.getByLabel('响应内容')
  await expect(out).toContainText('9223372036854775807')
  expect(calls).toEqual([
    'POST http://127.0.0.1:5197/example-endpoint?x=two {"name":"test"} itools',
  ])
  await expect(page.getByText('Created')).toBeVisible()
  await button(page, '请求体').click()
  await expect(page.getByLabel('请求体编辑器')).toContainText('test')
  await expect(out).toContainText('9223372036854775807')
  await button(page, '响应头').click()
  await expect(page.getByText('a-value')).toBeVisible()
  await button(page, '响应体').click()
  await expect(out).toContainText('9223372036854775807')
  await button(page, '收藏请求').click()
  await page.getByLabel('收藏名称').fill('示例请求')
  await page.getByLabel('收藏分组').fill('用户服务')
  await button(page, '保存').click()
  await expect(button(page, '更新收藏')).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    'private-placeholder',
  )
  await page.reload()
  await open(page, 'api')
  await expect(sidebar(page)).toContainText('用户服务')
  await sidebar(page).getByText('用户服务').click()
  await expect(sidebar(page).getByText('示例请求')).toBeHidden()
  await sidebar(page).getByText('用户服务').click()
  await sidebar(page).getByText('示例请求').click()
  await expect(page.getByLabel('请求体编辑器')).toContainText('test')
  await page.keyboard.press('Meta+s')
  await expect(page.getByLabel('收藏分组')).toHaveValue('用户服务')
  await page.getByLabel('收藏分组').fill('联调')
  await button(page, '保存').click()
  await expect(sidebar(page)).toContainText('联调')
  await expect(sidebar(page)).not.toContainText('用户服务')
  await expect(sidebar(page).getByText('示例请求')).toHaveCount(1)
  await button(page, '历史').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(sidebar(page)).toContainText('未保留请求体')
  await sidebar(page)
    .getByText(/example-endpoint/)
    .click()
  await expect(address(page)).toHaveValue(/x=two$/)
  await button(page, '历史').click()
  await button(page, '清空历史').click()
  await button(page, '确认清空').click()
  await expect(page.getByText('暂无发送记录')).toBeVisible()
  await button(page, '收藏').click()
  await button(page, '删除收藏').click()
  await button(page, '确认删除').click()
  await expect(sidebar(page)).toContainText('暂无收藏')
  expect(calls).toHaveLength(1)
})

test('switching tools retains both drafts, handles errors and cancels a pending request', async ({
  page,
}) => {
  await start(page)
  await open(page, 'json')
  await page.getByText('载入示例').click()
  await page.keyboard.press('Escape')
  await open(page, '接口')
  await address(page).fill('file:///invalid')
  await button(page, '发送').click()
  await expect(page.getByRole('status')).toContainText('请输入完整')
  await page.route('**/missing', (route) => route.fulfill({ status: 404, body: 'Not here' }))
  await address(page).fill('http://127.0.0.1:5197/missing')
  await button(page, '发送').click()
  await expect(page.getByLabel('响应内容')).toContainText('Not here')
  await page.keyboard.press('Escape')
  await open(page, 'json')
  await expect(page.getByLabel('JSON 编辑器')).toContainText('iTools')
  await page.keyboard.press('Escape')
  await open(page)
  await expect(address(page)).toHaveValue(/missing$/)
  await expect(page.getByLabel('响应内容')).toContainText('Not here')
  await page.route('**/pending', () => {})
  await address(page).fill('http://127.0.0.1:5197/pending')
  await button(page, '发送').click()
  await button(page, '取消').click()
  await expect(button(page, '发送')).toBeVisible()
  await expect(page.getByText('等待发送请求')).toBeVisible()
})

async function desktop(page: Page) {
  const requests: Payload[] = []
  await page.exposeFunction('captureHttp', (request: Payload) => {
    requests.push(request)
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Macintosh' })
    const bridge = window as typeof window & { captureHttp(request: Payload): Promise<void> }
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        async invoke(cmd: string, args: { layout: string; request: Payload }) {
          if (cmd === 'set_layout') document.body.dataset.layout = args.layout
          if (cmd === 'send_http') {
            await bridge.captureHttp(args.request)
            const body = args.request.body || 'ok'
            return { status: 200, headers: [], bytes: new TextEncoder().encode(body).length, body }
          }
          return true
        },
      },
    })
  })
  await start(page)
  await open(page)
  return requests
}

test('desktop bridge sends the edited body and selects the correct window size', async ({
  page,
}) => {
  await desktop(page)
  await expect(page.locator('body')).toHaveAttribute('data-layout', 'library')
  await address(page).fill('https://api.example.com/v1')
  await page.getByRole('combobox', { name: '请求方法' }).selectOption('POST')
  await page.getByLabel('请求体编辑器').fill('123')
  await page.getByLabel('请求体编辑器').press('Meta+Enter')
  await expect(page.getByLabel('响应内容')).toHaveText('123')
  await page.setViewportSize({ width: 640, height: 380 })
  for (const selector of ['.http-bar', '.http-address', '.http-client header']) {
    expect(
      await page
        .locator(selector)
        .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth)),
    ).toBe(true)
  }
  await button(page, '收起侧栏').click()
  await expect(sidebar(page)).toHaveCount(0)
  await expect(page.locator('body')).toHaveAttribute('data-layout', 'http')
  await expectStackedPanels(page)
  await expect(page.getByLabel('响应内容')).toHaveText('123')
  await button(page, '展开侧栏').click()
  await expect(sidebar(page)).toBeVisible()
  await expect(page.getByLabel('请求体编辑器')).toHaveText('123')
  await expect(page.getByLabel('响应内容')).toHaveText('123')
})

test('a bearer token requires a one-time decision for a different origin', async ({ page }) => {
  const requests = await desktop(page)
  await address(page).fill('https://api.example.test:443/private')
  await button(page, '认证').click()
  await page.getByLabel('Bearer Token').fill('dummy-token')
  await address(page).fill('https://API.example.test/items?page=1')
  await button(page, '发送').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  expect(requests[0].headers).toContainEqual(['Authorization', 'Bearer dummy-token'])

  await address(page).clear()
  await address(page).fill('https://other.example.test/items')
  await page.keyboard.press('Meta+Enter')
  const dialog = page.getByRole('dialog', { name: '确认发送凭据' })
  await expect(dialog).toContainText('https://api.example.test')
  await expect(dialog).toContainText('https://other.example.test')
  await expect(dialog).not.toContainText('dummy-token')
  await expect(button(page, '取消')).toBeFocused()
  await button(page, '取消').click()
  expect(requests).toHaveLength(1)
  await button(page, '发送').click()
  await button(page, '仅本次携带').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  expect(requests[1].headers).toContainEqual(['Authorization', 'Bearer dummy-token'])
  await button(page, '发送').click()
  await expect(dialog).toBeVisible()
  await button(page, '移除凭据并发送').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  expect(requests).toHaveLength(3)
  expect(requests[2].headers).toEqual([['Accept', 'application/json']])
  await expect(page.getByLabel('Bearer Token')).toHaveValue('')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('dummy-token')
})

test('a query credential alone requires confirmation and removal clears the URL, rows and headers', async ({
  page,
}) => {
  const requests = await desktop(page)
  const query = '?access_token=private1&author=alice&%61piKey=private2&limit=10'
  const target = 'https://b.example.test/list'
  const dialog = page.getByRole('dialog', { name: '确认发送凭据' })
  await address(page).fill('https://a.example.test/list' + query)
  await address(page).fill(target + query)
  await button(page, '发送').click()
  await expect(dialog).toContainText('敏感查询参数')
  await expect(dialog).not.toContainText('private')
  expect(requests).toHaveLength(0)
  await button(page, '仅本次携带').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  expect(requests[0].url).toBe(target + query)
  await button(page, '发送').click()
  await button(page, '取消').click()
  expect(requests).toHaveLength(1)
  await address(page).fill('https://a.example.test/list' + query)
  await button(page, '认证').click()
  await page.getByLabel('Bearer Token').fill('private3')
  await address(page).fill(target + query)
  await page.keyboard.press('Meta+Enter')
  await button(page, '移除凭据并发送').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  const clean = target + '?author=alice&limit=10'
  expect(requests[1]).toMatchObject({ url: clean, headers: [['Accept', 'application/json']] })
  await expect(address(page)).toHaveValue(clean)
  await expect(page.getByLabel('Bearer Token')).toHaveValue('')
  await button(page, '参数').click()
  await expect(page.getByLabel('参数名1')).toHaveValue('author')
  await expect(page.getByLabel('参数名2')).toHaveValue('limit')
  await expect(page.getByLabel('参数名3')).toHaveCount(0)
  await page.getByLabel('参数值2').fill('20')
  await expect(address(page)).toHaveValue(target + '?author=alice&limit=20')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('private')
})

test('adding the sensitive header name after its value cannot silently trust the old host', async ({
  page,
}) => {
  const requests = await desktop(page)
  const original = 'https://a.example.test/api'
  await address(page).fill(original)
  await button(page, '认证').click()
  await page.getByLabel('Bearer Token').fill('private-a')
  await address(page).fill('https://b.example.test/api')
  await button(page, '请求头').click()
  await button(page, '添加请求头').click()
  await page.getByLabel('请求头值2').fill('private-b')
  await page.getByLabel('请求头名2').fill('X-API-Key')
  await address(page).fill(original)
  await button(page, '发送').click()
  await expect(page.getByRole('dialog')).toContainText('凭据尚未绑定地址')
  expect(requests).toHaveLength(0)
  await button(page, '移除凭据并发送').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  expect(requests[0].headers).toEqual([['Accept', 'application/json']])
})

test('lowercase compound headers are excluded from records and prompt before switching hosts', async ({
  page,
}) => {
  const requests = await desktop(page)
  await button(page, '导入 cURL').click()
  await page
    .getByLabel('cURL 命令')
    .fill(
      "curl https://a.example.test/ -H 'x-authkey: private1' -H 'x-sessionkey: private2' -H 'X-Author: alice'",
    )
  await button(page, '导入').click()
  await button(page, '收藏请求').click()
  await page.getByLabel('收藏名称').fill('测试请求')
  await button(page, '保存').click()
  await address(page).fill('https://b.example.test/')
  await button(page, '发送').click()
  await expect(page.getByRole('dialog')).toContainText('https://a.example.test')
  expect(requests).toHaveLength(0)
  await button(page, '移除凭据并发送').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  expect(requests[0].headers).toEqual([['X-Author', 'alice']])
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('private')
  await sidebar(page).getByText('测试请求').click()
  await button(page, '请求头').click()
  await expect(page.getByLabel('请求头名1')).toHaveValue('X-Author')
  await expect(page.getByLabel('请求头名2')).toHaveCount(0)
})

test('cURL imports send an explicit empty body as a POST and report a missing argument', async ({
  page,
}) => {
  const requests = await desktop(page)
  const url = 'https://api.example.test/empty'
  for (const data of ["-d ''", "--data-raw ''"]) {
    await button(page, '导入 cURL').click()
    await page.getByLabel('cURL 命令').fill('curl ' + url + ' ' + data)
    await button(page, '导入').click()
    await expect(page.getByLabel('请求方法')).toHaveValue('POST')
    await button(page, '发送').click()
    await expect(page.getByLabel('响应内容')).toHaveText('ok')
    expect(requests.at(-1)).toEqual({
      url,
      method: 'POST',
      body: '',
      headers: [['Content-Type', 'application/x-www-form-urlencoded']],
    })
  }
  await button(page, '导入 cURL').click()
  await page.getByLabel('cURL 命令').fill('curl ' + url + ' -d')
  await button(page, '导入').click()
  await expect(page.getByRole('alert')).toContainText('缺少值')
  expect(requests).toHaveLength(2)
})

test('the local server receives an empty POST without credentials after a port change', async ({
  page,
}) => {
  const calls: string[] = []
  const server = createServer((req, res) => {
    let bytes = 0
    req.on('data', (chunk: Buffer) => {
      bytes += chunk.length
    })
    req.on('end', () => {
      calls.push(
        [
          req.method,
          req.url,
          req.headers['content-type'],
          bytes,
          req.headers.authorization ?? 'none',
        ].join(' '),
      )
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.end('received')
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const endpoint = server.address()
    if (!endpoint || typeof endpoint === 'string') throw new Error('Missing HTTP test port')
    await start(page)
    await open(page)
    const path = '/empty?api_key=private&author=alice'
    await button(page, '导入 cURL').click()
    await page
      .getByLabel('cURL 命令')
      .fill(
        `curl '${new URL(page.url()).origin}${path}' -H 'Authorization: Bearer private' --data-raw ''`,
      )
    await button(page, '导入').click()
    await address(page).fill('http://127.0.0.1:' + endpoint.port + path)
    await button(page, '发送').click()
    await button(page, '移除凭据并发送').click()
    await expect(page.getByLabel('响应内容')).toHaveText('received')
    expect(calls).toEqual(['POST /empty?author=alice application/x-www-form-urlencoded 0 none'])
  } finally {
    server.close()
  }
})

test('a disabled favorite parameter survives editing the URL path and saving again', async ({
  page,
}) => {
  await start(page)
  await open(page)
  await address(page).fill('https://example.test/api?author=alice&page=2')
  await page.getByLabel('启用参数2').uncheck()
  await button(page, '收藏请求').click()
  await page.getByLabel('收藏名称').fill('分页')
  await button(page, '保存').click()
  await button(page, '新建请求').click()
  await expect(page.getByLabel('参数名2')).toHaveCount(0)
  await sidebar(page).getByText('分页').click()
  const next = 'https://example.test/api/v2?author=alice'
  await address(page).fill(next)
  await expect(page.getByLabel('参数值2')).toBeDisabled()
  await button(page, '更新收藏').click()
  await button(page, '保存').click()
  await page.reload()
  await open(page)
  await sidebar(page).getByText('分页').click()
  await expect(address(page)).toHaveValue(next)
  await expect(page.getByLabel('参数值2')).toHaveValue('2')
  await expect(page.getByLabel('启用参数2')).not.toBeChecked()
  await page.getByLabel('启用参数2').check()
  await expect(address(page)).toHaveValue(next + '&page=2')
})

test('a disabled credential stays bound across edits and mixing credentials does not trust either origin', async ({
  page,
}) => {
  const requests = await desktop(page)
  const original = 'https://a.example.test/path'
  await address(page).fill(original)
  await button(page, '请求头').click()
  await page.getByLabel('请求头名1').fill('Cookie')
  await page.getByLabel('请求头值1').fill('sid=original')
  await page.getByLabel('启用请求头1').uncheck()
  await address(page).fill('https://b.example.test/path')
  await button(page, '发送').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  expect(requests[0].headers).toEqual([])
  await page.getByLabel('启用请求头1').check()
  await button(page, '发送').click()
  await expect(page.getByRole('dialog')).toContainText('https://a.example.test')
  await button(page, '取消').click()
  await button(page, '认证').click()
  await page.getByLabel('Bearer Token').fill('second')
  await address(page).fill(original)
  await button(page, '发送').click()
  await expect(page.getByRole('dialog')).toContainText('凭据尚未绑定地址')
  expect(requests).toHaveLength(1)
})

test('imported headers are protected across port and protocol changes and the cURL body is intact', async ({
  page,
}) => {
  const requests = await desktop(page)
  await button(page, '导入 cURL').click()
  await page
    .getByLabel('cURL 命令')
    .fill(
      "curl https://api.example.test/a -H 'cOoKiE: private' -H 'Authorization: Basic private' " +
        `-H 'X-Api-Key: private' -H 'X-Author: alice' --data-raw $'{"msg":"abc"}'`,
    )
  await button(page, '导入').click()
  await address(page).fill('https://api.example.test:444/a')
  await button(page, '发送').click()
  await expect(page.getByRole('dialog')).toContainText('https://api.example.test:444')
  await page.keyboard.press('Escape')
  await address(page).fill('http://api.example.test/a')
  await button(page, '发送').click()
  await expect(page.getByRole('dialog')).toContainText('http://api.example.test')
  expect(requests).toHaveLength(0)
  await button(page, '移除凭据并发送').click()
  await expect(page.getByLabel('响应内容')).toContainText('abc')
  expect(requests[0]).toEqual({
    url: 'http://api.example.test/a',
    method: 'POST',
    body: '{"msg":"abc"}',
    headers: [
      ['X-Author', 'alice'],
      ['Content-Type', 'application/x-www-form-urlencoded'],
    ],
  })
  await address(page).fill('https://other.example.test/a')
  await button(page, '发送').click()
  await expect.poll(() => requests.length).toBe(2)
  expect(requests[1].headers).toEqual(requests[0].headers)
})

test('favorites restore inactive rows while history excludes them and the unused body', async ({
  page,
}) => {
  const requests = await desktop(page)
  const url = 'https://api.example.test/posts?author=alice&authorId=42&limit=10'
  await address(page).fill(url + '&page=2&access_token=private')
  const method = page.getByLabel('请求方法')
  await method.selectOption('POST')
  await page.getByLabel('请求体编辑器').fill('previous-body')
  await method.selectOption('GET')
  await page.getByLabel('启用参数4').uncheck()
  await page.getByLabel('启用参数5').uncheck()
  await button(page, '收藏请求').click()
  await expect(page.getByLabel('保存请求体')).toHaveCount(0)
  await page.getByLabel('收藏名称').fill('文章列表')
  await button(page, '保存').click()
  await button(page, '发送').click()
  await expect(page.getByLabel('响应内容')).toHaveText('ok')
  expect(requests[0]).toMatchObject({ method: 'GET', url, body: '' })
  await button(page, '历史').click()
  await sidebar(page)
    .getByText(/posts\?/)
    .click()
  await expect(address(page)).toHaveValue(url)
  await expect(page.getByLabel('启用参数4')).toHaveCount(0)
  await button(page, '请求体').click()
  await expect(page.getByLabel('请求体编辑器')).not.toContainText('previous-body')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(
    /private|previous-body/,
  )

  await page.reload()
  await open(page)
  await sidebar(page).getByText('文章列表').click()
  await expect(address(page)).toHaveValue(url)
  await expect(page.getByLabel('启用参数4')).not.toBeChecked()
  await expect(page.getByLabel('参数值4')).toBeDisabled()
  await expect(page.getByLabel('参数值4')).toHaveValue('2')
  await expect(page.getByLabel('启用参数5')).toHaveCount(0)
  await page.getByLabel('启用参数4').check()
  await expect(address(page)).toHaveValue(url + '&page=2')
  await button(page, '历史').click()
  await expect(sidebar(page)).not.toContainText('未保留请求体')
})

test('editing an in-flight request marks its response and keeps the original history snapshot', async ({
  page,
}) => {
  await start(page)
  await open(page)
  let pending: Route | undefined
  await page.route('**/first', (route) => {
    pending = route
  })
  await page.route('**/second', (route) => route.fulfill({ body: 'second reply' }))
  const first = 'http://127.0.0.1:5197/first'
  await address(page).fill(first)
  await button(page, '发送').click()
  await expect.poll(() => !!pending).toBe(true)
  await address(page).fill('http://127.0.0.1:5197/second')
  await expect(page.getByText(/正在等待原请求返回/)).toBeVisible()
  await pending!.fulfill({ body: 'first reply' })
  await expect(page.getByLabel('响应内容')).toHaveText('first reply')
  await expect(page.getByText(/以下为上次发送的结果/)).toBeVisible()
  await button(page, '历史').click()
  await expect(sidebar(page)).toContainText('/first')
  await expect(sidebar(page)).not.toContainText('/second')
  await button(page, '发送').click()
  await expect(page.getByLabel('响应内容')).toHaveText('second reply')
  await expect(page.getByText(/请求已修改/)).toHaveCount(0)
  await page.getByLabel('请求方法').selectOption('POST')
  await expect(page.getByText(/以下为上次发送的结果/)).toBeVisible()
  await sidebar(page).getByText('/first').click()
  await expect(address(page)).toHaveValue(first)
  await expect(page.getByText(/请求已修改/)).toHaveCount(0)
  await expect(page.getByText('等待发送请求')).toBeVisible()
})

test('loading legacy HEAD records ignores the old body and incorrect omission flag', async ({
  page,
}) => {
  await start(page)
  const entry = {
    id: 'old',
    date: Date.now(),
    name: '旧收藏',
    omitted: true,
    request: {
      ...draft('https://example.test/old?sessionkey=private'),
      headers: [{ key: 'x-authkey', value: 'private', enabled: true }],
      method: 'HEAD',
      body: 'old-body',
    },
  }
  await page.evaluate((saved) => {
    localStorage.setItem('itools.http.favorites', JSON.stringify([saved]))
    localStorage.setItem('itools.http.history', JSON.stringify([saved]))
  }, entry)
  await open(page)
  await sidebar(page).getByText('旧收藏').click()
  await expect(page.getByLabel('请求方法')).toHaveValue('HEAD')
  await expect(address(page)).toHaveValue('https://example.test/old')
  await expect(page.getByLabel('参数名1')).toHaveValue('')
  await button(page, '请求头').click()
  await expect(page.getByLabel('请求头名1')).toHaveValue('')
  await button(page, '更新收藏').click()
  await expect(page.getByLabel('保存请求体')).toHaveCount(0)
  await button(page, '保存').click()
  expect(await page.evaluate(() => localStorage.getItem('itools.http.favorites'))).not.toMatch(
    /old-body|private/,
  )
  await button(page, '历史').click()
  await expect(sidebar(page)).not.toContainText('未保留请求体')
  await sidebar(page).getByText('/old').click()
  await page.getByLabel('请求方法').selectOption('POST')
  await expect(page.getByLabel('请求体编辑器')).not.toContainText('old-body')
})

test('sidebar groups and history stay beside the request and response', async ({ page }, info) => {
  await start(page)
  await page.setViewportSize({ width: 1056, height: 680 })
  await open(page)
  await expect(button(page, '发送')).toBeVisible()
  await page.screenshot({ path: info.outputPath('empty.png') })
  await page.route('https://api.example.com/**', (route) =>
    route.fulfill({
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      },
      contentType: 'application/json',
      body: JSON.stringify({
        id: 42,
        name: '林知夏',
        email: 'zhixia@example.com',
        active: true,
        team: { id: 7, name: 'iTools' },
      }),
    }),
  )
  const examples = [
    ['用户服务', '用户详情', 'GET', 'users/42?expand=team'],
    ['用户服务', '新建用户', 'POST', 'users'],
    ['用户服务', '更新用户', 'PATCH', 'users/42'],
    ['项目服务', '项目列表', 'GET', 'projects'],
    ['项目服务', '创建项目', 'POST', 'projects'],
    ['', '服务状态', 'GET', 'health'],
  ].map(([group, name, method, path], index) => ({
    id: String(index),
    date: Date.now(),
    name,
    group: group || undefined,
    request: { ...draft('https://api.example.com/v1/' + path), method },
  }))
  await page.evaluate(
    (items) => localStorage.setItem('itools.http.favorites', JSON.stringify(items)),
    examples,
  )
  await page.reload()
  await open(page)
  await expect(sidebar(page)).toContainText('未分组')
  await sidebar(page).getByText('用户详情').click()
  await expect(page.getByRole('heading', { name: '用户详情' })).toBeVisible()
  await expect(address(page)).toHaveValue(/users\/42\?expand=team/)
  await expect(page.getByLabel('参数值1')).toHaveValue('team')
  await button(page, '发送').click()
  await expect(page.getByLabel('响应内容')).toContainText('iTools')
  await expectStackedPanels(page)
  await page.screenshot({ path: info.outputPath('sidebar.png') })
  await button(page, '收起侧栏').click()
  await expect(page.getByLabel('响应内容')).toContainText('iTools')
  await page.screenshot({ path: info.outputPath('quick.png') })
  await button(page, '展开侧栏').click()
  await button(page, '新建请求').click()
  await expect(address(page)).toHaveValue('')
  await button(page, '导入 cURL').click()
  await page
    .getByLabel('cURL 命令')
    .fill(
      "curl https://api.example.com/v1/users --json '" +
        JSON.stringify(
          { name: '林知夏', email: 'zhixia@example.com', role: 'developer', active: true },
          null,
          2,
        ) +
        "'",
    )
  await button(page, '导入').click()
  await page.setViewportSize({ width: 1240, height: 720 })
  await button(page, '发送').click()
  await expect(page.getByLabel('响应内容')).toContainText('iTools')
  await expectStackedPanels(page)
  await page.screenshot({ path: info.outputPath('request.png') })
  await page.emulateMedia({ colorScheme: 'dark' })
  await button(page, '历史').click()
  await expect(sidebar(page)).toContainText('users/42')
  await expect(sidebar(page).getByText('/v1/users', { exact: true })).toBeVisible()
  await expect(page.getByLabel('响应内容')).toContainText('iTools')
  await page.screenshot({ path: info.outputPath('history.png') })
  await page.setViewportSize({ width: 375, height: 720 })
  await expect(sidebar(page)).toBeInViewport()
  await expect(button(page, '发送')).toBeInViewport()
  const add = await button(page, '新建请求').boundingBox()
  const item = await sidebar(page).locator('.http-entry').first().boundingBox()
  expect(add!.x).toBeGreaterThanOrEqual(item!.x + item!.width)
  await page.screenshot({ path: info.outputPath('mobile.png') })
})
