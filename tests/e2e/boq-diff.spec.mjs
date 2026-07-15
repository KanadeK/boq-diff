import { expect, test } from '@playwright/test'
import { mkdir, readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
const screenshotDirectory = path.join(projectRoot, 'docs', 'screenshots')
const sourceDirectory = path.join(projectRoot, 'src')

const expectedInitialSummary = {
  基准版项目: '13',
  对比版项目: '14',
  新增: '2',
  删除: '1',
  修改: '4',
  未变化: '7',
  待确认: '1',
}

function summaryMetricValue(page, label) {
  const grid = page.getByTestId('summary-grid')
  return grid.getByText(label, { exact: true }).locator('..').locator('strong')
}

async function openDemoMapping(page) {
  await page.goto('/boq-diff/')
  await expect(page.getByRole('heading', { name: '工程量清单的 Git Diff' })).toBeVisible()
  await page.getByTestId('load-demo').click()
  await expect(page.getByRole('heading', { name: '确认工作表与字段映射' })).toBeVisible()
}

async function runDemoComparison(page) {
  await openDemoMapping(page)
  await page.getByTestId('run-comparison').click()
  await expect(page.getByRole('heading', { name: '处理待确认匹配' })).toBeVisible()
  await expect(page.getByTestId('confirmation-panel')).toBeVisible()
}

async function collectProductionFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) return collectProductionFiles(entryPath)
      return /\.(?:css|html|js|jsx|mjs|cjs|ts|tsx)$/u.test(entry.name) ? [entryPath] : []
    }),
  )
  return files.flat().sort()
}

test.describe.serial('BOQ Diff v0.1.0', () => {
  test.use({
    colorScheme: 'light',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 1000 },
  })

  test('演示数据完成映射、比较、筛选、详情、人工确认、导出和清空', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-07-15T12:34:00+08:00'))
    await mkdir(screenshotDirectory, { recursive: true })

    await page.goto('/boq-diff/')
    await expect(page).toHaveTitle(/BOQ Diff|清单差异雷达/u)
    await expect(page.getByRole('heading', { name: '工程量清单的 Git Diff' })).toBeVisible()
    await expect(page.getByText('文件仅在本机浏览器处理，不会上传', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '返回首页' })).toHaveCount(0)
    await page.screenshot({
      animations: 'disabled',
      fullPage: true,
      path: path.join(screenshotDirectory, 'home.png'),
    })

    await page.getByTestId('load-demo').click()
    await expect(page.getByRole('heading', { name: '确认工作表与字段映射' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '工作表与字段映射', exact: true })).toHaveCount(
      2,
    )
    await expect(page.getByText('核心字段已就绪', { exact: true })).toHaveCount(2)
    await expect(page.getByLabel('基准版数据预览')).toBeVisible()
    await expect(page.getByLabel('对比版数据预览')).toBeVisible()

    await expect(page.getByTestId('baseline-itemNameColumn')).toHaveValue('2')
    await expect(page.getByTestId('baseline-itemNameColumn').locator('option:checked')).toHaveText(
      'C · 项目名称',
    )
    await expect(page.getByTestId('target-itemNameColumn')).toHaveValue('0')
    await expect(page.getByTestId('target-itemNameColumn').locator('option:checked')).toHaveText(
      'A · 清单项目名称',
    )
    await expect(page.getByTestId('baseline-quantityColumn')).toHaveValue('5')
    await expect(page.getByTestId('target-quantityColumn')).toHaveValue('4')

    await page.getByTestId('run-comparison').click()
    await expect(page.getByRole('heading', { name: '处理待确认匹配' })).toBeVisible()
    await expect(page.getByTestId('confirmation-panel')).toBeVisible()
    await expect(page.getByText('环形收边条 A', { exact: true })).toBeVisible()
    await expect(page.getByText('环形收边条 B', { exact: true })).toBeVisible()
    await expect(page.getByRole('progressbar', { name: '待确认处理完成比例' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    )

    await page.getByRole('button', { name: '查看差异结果' }).click()
    await expect(page.getByRole('heading', { name: '差异结果', level: 1 })).toBeVisible()
    await expect(page.getByTestId('summary-grid')).toBeVisible()
    for (const [label, value] of Object.entries(expectedInitialSummary)) {
      await expect(summaryMetricValue(page, label)).toHaveText(value)
    }
    await expect(summaryMetricValue(page, '已确认净金额影响')).toHaveText('¥4,929.50')

    const closeToast = page.getByRole('button', { name: '关闭提示' })
    if (await closeToast.isVisible()) await closeToast.click()
    await page.screenshot({
      animations: 'disabled',
      fullPage: true,
      path: path.join(screenshotDirectory, 'results.png'),
    })

    const table = page.getByRole('table', { name: '清单差异' })
    for (const [status, count] of [
      ['added', 2],
      ['removed', 1],
      ['changed', 4],
    ]) {
      await page.getByTestId(`filter-${status}`).click()
      await expect(page.getByTestId(`filter-${status}`)).toHaveAttribute('data-active', 'true')
      await expect(page.getByTestId(`filter-${status}`)).toHaveAttribute('aria-pressed', 'true')
      await expect(table).toHaveAttribute('aria-rowcount', String(count + 1))
      await expect(page.getByTestId(`result-row-${status}`)).toHaveCount(count)
      await expect(page.locator('.result-count-line')).toContainText(
        `当前显示 ${count} 条，共 15 条`,
      )
    }

    const quantityFilter = page.getByRole('button', { name: '只看工程量变化' })
    await expect(quantityFilter).toHaveAttribute('aria-pressed', 'false')
    await quantityFilter.click()
    await expect(quantityFilter).toHaveAttribute('aria-pressed', 'true')
    await quantityFilter.click()
    await expect(quantityFilter).toHaveAttribute('aria-pressed', 'false')

    const changedRow = page.getByTestId('result-row-changed').first()
    await changedRow.focus()
    await page.keyboard.press('Enter')
    const drawer = page.getByTestId('detail-drawer')
    await expect(drawer).toBeVisible()
    await expect(drawer).toHaveAttribute('open', '')
    await expect(drawer.getByRole('button', { name: '关闭详情' })).toBeFocused()
    await expect(drawer.getByLabel('字段逐项对比')).toBeVisible()
    await expect(drawer.getByText('匹配方式', { exact: true })).toBeVisible()
    await expect(drawer.getByText('金额影响', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(changedRow).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(drawer).toBeVisible()
    await drawer.getByRole('button', { name: '关闭详情' }).click()
    await expect(drawer).toBeHidden()
    await expect(changedRow).toBeFocused()

    await page.getByRole('button', { name: '继续复核' }).click()
    await expect(page.getByTestId('confirmation-panel')).toBeVisible()
    await page.getByRole('button', { name: '确认匹配', exact: true }).first().click()
    await expect(page.getByTestId('confirmation-empty')).toContainText('待确认项已处理完毕')
    await expect(page.getByLabel('待确认处理进度')).toContainText('剩余 0 条')
    await expect(page.getByRole('progressbar', { name: '待确认处理完成比例' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    )

    await page.getByRole('button', { name: '查看差异结果' }).click()
    await expect(summaryMetricValue(page, '修改')).toHaveText('5')
    await expect(summaryMetricValue(page, '待确认')).toHaveText('0')
    await expect(summaryMetricValue(page, '已确认净金额影响')).toHaveText('¥3,503.50')

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: '导出 Excel' }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^BOQ_Diff_\d{8}_\d{4}\.xlsx$/u)
    const downloadPath = await download.path()
    expect(downloadPath).not.toBeNull()
    if (downloadPath === null) throw new Error('浏览器未保留下载文件路径。')
    expect((await stat(downloadPath)).size).toBeGreaterThan(0)
    await expect(page.getByText(`${download.suggestedFilename()} 已交给浏览器下载。`)).toBeVisible()

    await page.getByRole('button', { name: '重新开始并清空数据' }).click()
    await expect(page.getByRole('heading', { name: '导入两版清单' })).toBeVisible()
    await expect(page.getByTestId('baseline-drop-zone')).toBeVisible()
    await expect(page.getByTestId('target-drop-zone')).toBeVisible()
    await expect(page.getByTestId('summary-grid')).toHaveCount(0)
  })

  test('GitHub Pages 的 /boq-diff/ base 与生产静态资源均返回成功', async ({ page }) => {
    const failedRequests = []
    const consoleErrors = []
    page.on('requestfailed', (request) => failedRequests.push(request.url()))
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })

    const response = await page.goto('/boq-diff/')
    expect(response).not.toBeNull()
    if (response === null) throw new Error('GitHub Pages base 路径未返回文档响应。')
    expect(response.status()).toBe(200)
    expect(new URL(page.url()).pathname).toBe('/boq-diff/')
    await expect(page.getByRole('heading', { name: '工程量清单的 Git Diff' })).toBeVisible()

    const assetUrls = await page
      .locator('script[src], link[rel="stylesheet"][href]')
      .evaluateAll((elements) => elements.map((element) => element.src || element.href))
    expect(assetUrls.length).toBeGreaterThan(0)
    for (const assetUrl of assetUrls) {
      expect(new URL(assetUrl).pathname).toMatch(/^\/boq-diff\/assets\//u)
      const assetResponse = await page.request.get(assetUrl)
      expect(assetResponse.status(), assetUrl).toBe(200)
      expect((await assetResponse.body()).byteLength, assetUrl).toBeGreaterThan(0)
    }
    expect(failedRequests).toEqual([])
    expect(consoleErrors).toEqual([])
  })

  test('隐私浏览器在加载演示、比较和人工确认期间不产生上传请求', async ({ browser }) => {
    const context = await browser.newContext({
      colorScheme: 'light',
      locale: 'zh-CN',
      serviceWorkers: 'block',
      timezoneId: 'Asia/Shanghai',
    })
    const page = await context.newPage()
    const fetchAndXhrRequests = []

    page.on('request', (request) => {
      if (request.resourceType() === 'fetch' || request.resourceType() === 'xhr') {
        fetchAndXhrRequests.push({
          method: request.method(),
          postData: request.postData(),
          resourceType: request.resourceType(),
          url: request.url(),
        })
      }
    })

    try {
      await runDemoComparison(page)
      await page.getByRole('button', { name: '确认匹配', exact: true }).first().click()
      await expect(page.getByTestId('confirmation-empty')).toBeVisible()

      const applicationOrigin = new URL(page.url()).origin
      const uploadRequests = fetchAndXhrRequests.filter((request) => {
        const sameOriginStaticGet =
          request.method === 'GET' &&
          request.postData === null &&
          new URL(request.url).origin === applicationOrigin
        return !sameOriginStaticGet
      })
      expect(uploadRequests).toEqual([])

      await page.getByRole('button', { name: '重新开始并清空数据' }).click()
      await expect(page.getByRole('heading', { name: '导入两版清单' })).toBeVisible()
    } finally {
      await context.close()
    }
  })

  test('生产源码不包含上传端点、遥测 SDK 或外部 API 地址', async () => {
    const sourceFiles = await collectProductionFiles(sourceDirectory)
    expect(sourceFiles.length).toBeGreaterThan(0)
    const sources = await Promise.all(
      sourceFiles.map(
        async (file) =>
          `\n/* ${path.relative(projectRoot, file)} */\n${await readFile(file, 'utf8')}`,
      ),
    )
    const productionSource = sources.join('\n')

    const forbiddenNetworkPrimitives = [
      /\bfetch\s*\(/iu,
      /\bXMLHttpRequest\b/u,
      /\bnavigator\s*\.\s*sendBeacon\b/iu,
      /\b(?:WebSocket|EventSource)\s*\(/u,
    ]
    for (const pattern of forbiddenNetworkPrimitives) {
      expect(productionSource).not.toMatch(pattern)
    }
    expect(productionSource).not.toMatch(/\b(?:analytics|telemetry)\b/iu)
    expect(productionSource).not.toMatch(/["'`]\/(?:api|graphql|upload)(?:\/|["'`])/iu)

    const externalUrls = Array.from(
      productionSource.matchAll(/https?:\/\/[^\s"'`<>)]+/giu),
      (match) => match[0],
    )
    expect([...new Set(externalUrls)]).toEqual(['https://github.com/KanadeK/boq-diff'])

    const packageJson = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'))
    const packageNames = [
      ...Object.keys(packageJson.dependencies ?? {}),
      ...Object.keys(packageJson.devDependencies ?? {}),
    ]
    expect(packageNames.join('\n')).not.toMatch(
      /analytics|telemetry|segment|mixpanel|amplitude|sentry|datadog|newrelic|plausible|posthog/iu,
    )
  })
})
