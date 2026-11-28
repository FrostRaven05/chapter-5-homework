/* Run with Node.js 20+, Playwright, and an installed Edge browser. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const frontend = path.resolve(__dirname, '../deliverables/frontend');
const shots = path.join(__dirname, 'screenshots');
const passed = [];

async function check(label, test) {
  await test();
  passed.push(label);
  console.log('PASS', label);
}

function seconds(text) {
  const value = Number.parseFloat(text);
  return /ms|毫秒/i.test(text) ? value / 1000 : value;
}

async function run() {
  await fs.mkdir(shots, { recursive: true });
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    headless: true
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1050 }, locale: 'zh-CN',
    timezoneId: 'Asia/Hong_Kong', offline: true
  });
  const page = await context.newPage();
  const errors = [];
  const webRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => { if (/^https?:/.test(req.url())) webRequests.push(req.url()); });
  const entry = pathToFileURL(path.join(frontend, 'index.html')).href;
  let temp;
  try {
    await page.goto(entry);
    await page.locator('#workspace:visible').waitFor({ timeout: 5000 });
    const traces = await page.evaluate(() => window.TRACES);
    assert.ok(traces.length >= 2);
    await check('离线打开与默认示例', async () => {
      assert.equal(new URL(page.url()).protocol, 'file:');
      assert.equal(await page.locator('#title').innerText(), traces[0].title);
      assert.equal(await page.locator('#sample option').count(), traces.length);
    });
    const pick = index => page.locator('#sample').selectOption({ index });
    for (const [index, trace] of traces.entries()) {
      await pick(index);
      const allCalls = trace.turns.flatMap(turn => turn.calls);
      await check('时长、轮次、调用数和完整问答 · ' + trace.title, async () => {
        const wallTime = (Date.parse(trace.end) - Date.parse(trace.start)) / 1000;
        assert.equal(Math.round(seconds(await page.locator('#elapsed').innerText()) * 1000), Math.round(wallTime * 1000));
        assert.equal(parseInt(await page.locator('#turn-count').innerText()), trace.turns.length);
        assert.equal(parseInt(await page.locator('#call-count').innerText()), allCalls.length);
        assert.equal(await page.locator('.turn').count(), trace.turns.length);
        assert.equal(await page.locator('.call').count(), allCalls.length);
        assert.ok((await page.locator('#question').textContent()).includes(trace.question));
        await page.locator('.notes summary').click();
        assert.equal(await page.locator('#answer').innerText(), trace.answer);
        assert.ok(await page.locator('#source').isVisible());
        await page.locator('.notes summary').click();
      });
      await check('逐项核对时间、摘要与详情 · ' + trace.title, async () => {
        for (const turn of trace.turns) {
          for (const call of turn.calls) {
            const row = page.locator('.call').filter({ hasText: call.summary }).filter({ hasText: call.name }).first();
            const start = new Date(Date.parse(call.start) + 8 * 3600 * 1000).toISOString().slice(11, 23);
            assert.equal(await row.locator('.clock').innerText(), start);
            if (call.end) {
              const expected = (Date.parse(call.end) - Date.parse(call.start)) / 1000;
              assert.equal(Math.round(seconds(await row.locator('.duration').innerText()) * 1000), Math.round(expected * 1000));
            }
            await row.click();
            assert.equal(await row.getAttribute('aria-pressed'), 'true');
            assert.equal(await page.locator('#detail-name').innerText(), call.name);
            assert.equal(await page.locator('#detail-summary').innerText(), call.summary);
            for (const field of ['input', 'output']) {
              const shown = await page.locator('#detail-' + field).innerText();
              if (typeof call[field] === 'string') assert.equal(shown, call[field]);
              else if (call[field] != null) assert.deepEqual(JSON.parse(shown), call[field]);
            }
          }
        }
      });
    }
    const fixtureIndex = traces.findIndex(t => Date.parse(t.end) - Date.parse(t.start) === 5000);
    assert.ok(fixtureIndex >= 0, '需要五秒并行样例');
    await pick(fixtureIndex);
    await check('五秒双工具并行的位置、宽度、重叠', async () => {
      const bars = await page.locator('.bar.tool').evaluateAll(nodes => nodes.map(node => {
        const track = node.parentElement.getBoundingClientRect();
        const bar = node.getBoundingClientRect();
        return { start: (bar.x - track.x) / track.width, width: bar.width / track.width };
      }));
      const a = bars.find(bar => Math.abs(bar.start - 0.2) < 0.01);
      const b = bars.find(bar => Math.abs(bar.start - 0.4) < 0.01);
      assert.ok(a && b);
      for (const tool of [a, b]) assert.ok(Math.abs(tool.width - 0.4) < 0.01);
      assert.ok(Math.abs((a.start + a.width - b.start) * 5 - 1) < 0.05);
    });
    await page.screenshot({ path: path.join(shots, '02-parallel.png'), fullPage: true });
    await pick(0);
    const tool = page.locator('.call').filter({ has: page.locator('.bar.tool') }).first();
    if (await tool.count()) await tool.click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(shots, '01-trace.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await check('390 px 窄屏浏览与横向时间轴', async () => {
      const layout = await page.evaluate(() => {
        const scroller = document.querySelector('.scroll');
        scroller.scrollLeft = scroller.scrollWidth;
        return { root: document.documentElement.scrollWidth, width: innerWidth, scroll: scroller.scrollLeft };
      });
      assert.ok(layout.root <= layout.width);
      assert.ok(layout.scroll > 0);
      assert.ok(await page.locator('#detail-output').isVisible());
    });

    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'trace-qa-'));
    for (const name of ['index.html', 'style.css', 'app.js']) {
      await fs.copyFile(path.join(frontend, name), path.join(temp, name));
    }
    const incomplete = structuredClone(traces[fixtureIndex]);
    incomplete.turns[0].calls[0].end = null;
    await fs.writeFile(path.join(temp, 'data.js'), 'window.TRACES=' + JSON.stringify([incomplete]));
    await page.goto(pathToFileURL(path.join(temp, 'index.html')).href);
    await check('缺失结束事件时只绘制起点', async () => {
      const bar = page.locator('.bar.open').first();
      assert.ok(await bar.isVisible());
      assert.ok((await bar.boundingBox()).width <= 4);
      const duration = await page.locator('.call').filter({ has: bar }).locator('.duration').innerText();
      assert.ok(!/^\d/.test(duration));
    });
    await check('无脚本异常和远程请求', async () => {
      assert.deepEqual(errors, []);
      assert.deepEqual(webRequests, []);
    });
    console.log(await browser.version(), passed.length, 'checks passed');
  } finally {
    await browser.close();
    if (temp) await fs.rm(temp, { recursive: true, force: true });
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
