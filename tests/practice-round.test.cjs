// tests/practice-round.test.cjs — 出題方式「網羅」: 全問から始まり、回答した問題だけが外れ、一巡したら最初から選べる
const test = require("node:test"), assert = require("node:assert/strict");
const { createServer } = require("node:http"), { readFile } = require("node:fs/promises"), { resolve, extname, sep } = require("node:path");
const { launchChromium } = require("./helpers/browser.cjs");
const root = resolve(__dirname, "..");
const ATT = "aaa.practice.attempts.v1";

test("網羅: 回答した問題が対象から外れ、一巡するとやり直せる", { timeout: 120000 }, async () => {
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
  const server = createServer(async (req, res) => {
    const file = resolve(root, "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname));
    if (!file.startsWith(root + sep)) return res.writeHead(403).end();
    try { const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[extname(file)] || "application/octet-stream" }).end(body); } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await launchChromium();
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/config.js*", (r) => r.fulfill({ contentType: "text/javascript", body: "window.ACADEMY_CONFIG={enabled:false}" }));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const open = async () => {
      await page.goto(`http://127.0.0.1:${server.address().port}/index.html#practice`);
      await page.reload();
      await page.locator("#exam-overview .exam-chip", { hasText: "SAP-C03" }).click();
    };
    const count = async () => Number(await page.locator("#pool-count b").textContent());
    await open();
    assert.deepEqual(await page.$$eval("#quiz-mode option", (o) => o.map((x) => x.value)), ["all", "unseen", "weak", "fav"]);
    // 以前に 5 問を回答済みでも、一巡の始めは全問が対象
    const ids = await page.evaluate(async (k) => {
      const url = performance.getEntriesByType("resource").map((r) => r.name).find((n) => /data\/questions\.js/.test(n));
      const q = (await import(url)).questions.filter((x) => x.exams?.["SAP-C03"]);
      localStorage.setItem(k, JSON.stringify(q.slice(0, 5).map((x, i) => ({ id: x.id, correct: i > 1, at: "2026-01-01T00:00:00.000Z" }))));
      return q.map((x) => x.id);
    }, ATT);
    await open();
    await page.selectOption("#quiz-mode", "weak");
    assert.equal(await count(), 2);
    await page.selectOption("#quiz-mode", "all");
    await page.selectOption("#quiz-method", "round");
    assert.equal(await count(), ids.length);
    // 1 問だけ画面で回答する
    await page.click("#quiz-start");
    await page.waitForSelector("#quiz-workspace:visible");
    const n = await page.evaluate(() => Number(/([23])\s*つ/.exec(document.querySelector("#quiz-prompt").textContent + document.querySelector(".question-meta").textContent)?.[1] || 1));
    for (let i = 0; i < n; i++) await page.locator("#answer-form .choice").nth(i).click();
    await page.evaluate(() => document.querySelector("#answer-form").requestSubmit());
    await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).length === 6, ATT);
    await open(); // 読み込み直しても、方式と続きが残る
    assert.equal(await page.inputValue("#quiz-method"), "round");
    assert.equal(await count(), ids.length - 1);
    assert.match(await page.locator("#round-box").textContent(), new RegExp(`一巡 1 / ${ids.length}問`));
    // 全問を回答すると 0 問になり、「最初から」で選んだ難易度の範囲だけが戻る
    await page.evaluate(([k, list]) => localStorage.setItem(k, JSON.stringify(list.map((id) => ({ id, correct: true, at: new Date().toISOString() })))), [ATT, ids]);
    await open();
    assert.equal(await count(), 0);
    assert.equal(await page.isDisabled("#quiz-start"), true);
    await page.click('[data-diff="1"]');
    await page.click(".round-again");
    const part = await count();
    assert.ok(part > 0 && part < ids.length);
    await page.click('[data-diff="all"]');
    assert.equal(await count(), part);
    await page.click(".round-again");
    assert.equal(await count(), ids.length);
    await page.selectOption("#quiz-method", "random");
    assert.equal(await page.isVisible("#round-box"), false);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
