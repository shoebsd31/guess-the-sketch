/**
 * End-to-end multiplayer tests against the local test server (tinylicious + Vite).
 * Run with:  npm run test:e2e   (starts both servers automatically)
 * Or, with servers already running:  E2E_URL=http://localhost:3000/ node tests/e2e/run.mjs
 */
import { chromium } from "playwright";

const BASE = process.env.E2E_URL || "http://localhost:3000/";
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("  ✓", m); };

async function fullGame() {
  console.log("▶ Full game: 3 players, 1 round");
  const browser = await chromium.launch();
  const mk = async (name, w = 1366, h = 820) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log(`[${name} pageerror]`, e.message));
    page.on('requestfailed', r => { if (!r.url().includes('localhost')) console.log(`[${name} reqfail]`, r.url().slice(0, 120)); });
    page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) console.log(`[${name} err]`, m.text().slice(0, 200)); });
    page._n = name;
    return page;
  };
  const A = await mk('Alice');
  await A.goto(BASE);
  await A.fill('[data-testid=name-input]', 'Alice');
  await A.click('[data-testid=join-btn]');
  await A.waitForFunction(() => location.hash.length > 5, null, { timeout: 30000 });
  const url = await A.evaluate(() => location.href);
  const B = await mk('Bob'); const C = await mk('Cara', 420, 860);
  for (const p of [B, C]) { await p.goto(url); await p.fill('[data-testid=name-input]', p._n); await p.click('[data-testid=join-btn]'); }
  const all = [A, B, C];
  await A.waitForFunction(() => document.querySelectorAll('[data-testid=lobby-player]').length === 3, null, { timeout: 30000 });
  await A.waitForSelector('[data-testid=start-btn]', { timeout: 15000 });
  assert(await A.locator('[data-testid=start-btn]').count() === 1, 'creator (Alice) is host');
  // settings: 1 round, 30s
  const rounds = A.locator('input[data-testid=rounds], [data-testid=rounds] input').first();
  await rounds.fill('1'); await rounds.press('Tab');
  const slider = A.locator('input[type=range]').first();
  await slider.focus(); await A.keyboard.press('Home');
  await B.waitForFunction(() => document.body.innerText.includes('Draw time: 30s'), null, { timeout: 10000 });
  assert(true, 'settings sync to other players (30s)');
  await A.click('[data-testid=start-btn]');

  const playTurn = async (turnNo) => {
    // find drawer
    let drawer = null;
    for (let i = 0; i < 60 && !drawer; i++) {
      for (const p of all) if (await p.locator('[data-testid=word-option]').count()) drawer = p;
      if (!drawer) await A.waitForTimeout(250);
    }
    assert(!!drawer, `turn ${turnNo}: drawer ${drawer._n} sees 3 options`);
    const guessers = all.filter(p => p !== drawer);
    await drawer.locator('[data-testid=word-option]').first().click();
    await drawer.waitForSelector('[data-testid=secret-word]', { timeout: 10000 });
    const word = (await drawer.textContent('[data-testid=secret-word]')).trim();
    console.log('    word =', word);
    assert(await drawer.locator('[data-testid=guess-input]').isDisabled(), 'drawer cannot type');
    // guessers see blanks, not the word
    await guessers[0].waitForSelector('[data-testid=word-blanks]', { timeout: 10000 });
    const visibleText = await guessers[0].evaluate(() => [...document.querySelectorAll('.wordbar, [data-testid=chat-list]')].map((e) => e.innerText).join(' ').toLowerCase());
    assert(!visibleText.includes(word.toLowerCase()), 'word not visible to guesser');
    // draw a few strokes
    const box = await drawer.locator('[data-testid=board]').boundingBox();
    await drawer.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
    await drawer.mouse.down();
    for (let i = 0; i <= 20; i++) await drawer.mouse.move(box.x + box.width * (0.2 + i * 0.03), box.y + box.height * (0.3 + Math.sin(i / 3) * 0.15), { steps: 2 });
    await drawer.mouse.up();
    await drawer.click('[data-testid=tool-fill]');
    await drawer.locator('.swatch').nth(6).click();
    await drawer.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.8);
    await drawer.waitForTimeout(800);
    const inked = async (p) => p.evaluate(() => { const c = document.querySelector('[data-testid=board]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] < 200 || d[i+2] < 200) n++; return n; });
    const dn = await inked(drawer), gn = await inked(guessers[0]);
    console.log('    ink pixels drawer/guesser', dn, gn);
    assert(gn > 1000, 'drawing (stroke + fill) synced to guesser canvas');
    // wrong + close guess
    const g1 = guessers[0], g2 = guessers[1];
    await g1.fill('[data-testid=guess-input]', 'qqqq'); await g1.press('[data-testid=guess-input]', 'Enter');
    await g1.waitForTimeout(450);
    const w = word.replace(/\s/g, '');
    if (w.length >= 4) {
      const closeCount = (p) => p.evaluate(() => (document.body.innerText.match(/So close/g) || []).length);
      const [c1, c2] = [await closeCount(g1), await closeCount(g2)];
      const close = w.slice(0, -1) + (w.endsWith('x') ? 'y' : 'x');
      await g1.fill('[data-testid=guess-input]', close); await g1.press('[data-testid=guess-input]', 'Enter');
      await g1.waitForFunction((n) => (document.body.innerText.match(/So close/g) || []).length > n, c1, { timeout: 8000 });
      assert(true, 'near-miss guess gets private "So close!"');
      await g2.waitForTimeout(500);
      assert(await closeCount(g2) === c2, '"close" hint is private');
      await g1.waitForTimeout(450);
    }
    // correct guess inside a sentence
    await g1.fill('[data-testid=guess-input]', `is it ${word.toUpperCase()}?`); await g1.press('[data-testid=guess-input]', 'Enter');
    await A.waitForTimeout(800);
    const leaked = await g2.evaluate((wd) => [...document.querySelectorAll('[data-testid=chat-msg]')].some(e => e.innerText.toLowerCase().includes(wd)), word.toLowerCase());
    assert(!leaked, 'correct guess text never shown in chat');
    await g2.waitForTimeout(400);
    await g2.fill('[data-testid=guess-input]', word); await g2.press('[data-testid=guess-input]', 'Enter');
    await A.waitForSelector('[data-testid=turn-end]', { timeout: 10000 });
    await A.waitForFunction((wd) => document.querySelector('[data-testid=revealed-word]')?.innerText.toLowerCase() === wd, word.toLowerCase(), { timeout: 8000 });
    assert(true, 'turn ends when all guessed; word revealed to everyone');
  };
  for (let t = 1; t <= 3; t++) await playTurn(t);
  await A.waitForSelector('[data-testid=game-over]', { timeout: 20000 });
  assert(true, 'game over after 1 round of 3 drawers');
  const scores = await A.$$eval('[data-testid=score]', els => els.map(e => parseInt(e.innerText.replace(/\D/g, ''))));
  console.log('    scores', scores);
  assert(scores.every(s => s > 0), 'everyone scored');
  await A.waitForTimeout(1500);
  assert(await A.locator('[data-testid=play-again]').count() === 1 && await B.locator('[data-testid=play-again]').count() === 0, 'only host can restart');
  await A.click('[data-testid=play-again]');
  await A.waitForSelector('[data-testid=choosing]', { timeout: 10000 });
  assert(true, 'play again starts a new game');
  await browser.close();
}

async function edgeCases() {
  console.log("▶ Edge cases: late join, drawer leaves, host leaves");
  const browser = await chromium.launch();
  const ctxs = [];
  const mk = async (n, opts = {}) => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts }); ctxs.push(ctx); const p = await ctx.newPage(); p._n = n; p._ctx = ctx; p.on('pageerror', e => console.log(n, 'pageerror', e.message)); return p; };
  const join = async (p, url) => { await p.goto(url); await p.fill('[data-testid=name-input]', p._n); await p.click('[data-testid=join-btn]'); };
  const A = await mk('Alice'); await join(A, BASE);
  await A.waitForFunction(() => location.hash.length > 5);
  const url = await A.evaluate(() => location.href);
  const B = await mk('Bob', { colorScheme: 'dark' }); await join(B, url);
  const C = await mk('Cara'); await join(C, url);
  await A.waitForSelector('[data-testid=start-btn]:not([disabled])', { timeout: 20000 });
  await A.waitForFunction(() => document.querySelectorAll('[data-testid=lobby-player]').length === 3);
  await A.click('[data-testid=start-btn]');
  const findDrawer = async (ps, tries = 60) => { for (let i = 0; i < tries; i++) { for (const p of ps) if (await p.locator('[data-testid=word-option]').count()) return p; await ps[0].waitForTimeout(250); } };
  let d = await findDrawer([A, B, C]);
  console.log('    drawer', d._n);
  await d.locator('[data-testid=word-option]').nth(1).click();
  await d.waitForSelector('[data-testid=toolbar]');
  const box = await d.locator('[data-testid=board]').boundingBox();
  await d.mouse.move(box.x + 80, box.y + 80); await d.mouse.down();
  for (let i = 0; i < 25; i++) await d.mouse.move(box.x + 80 + i * 12, box.y + 80 + (i % 5) * 20, { steps: 2 });
  await d.mouse.up();
  await d.waitForTimeout(500);
  // Late joiner mid-drawing gets the existing drawing
  const L = await mk('Late'); await join(L, url);
  await L.waitForSelector('[data-testid=board]', { timeout: 20000 });
  await L.waitForTimeout(2500);
  const ink = (p) => p.evaluate(() => { const c = document.querySelector('[data-testid=board]'); const x = c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for (let i=0;i<x.length;i+=4) if (x[i]<100) n++; return n; });
  const li = await ink(L);
  console.log('    late joiner ink', li);
  assert(li > 500, 'late joiner sees the drawing in progress (snapshot sync)');
  assert(await L.locator('[data-testid=score-row]').count() === 4, 'late joiner seated as player');

  // Drawer leaves → turn skipped
  const others = [A, B, C, L].filter(p => p !== d);
  const wasHost = d === A;
  await d._ctx.close();
  console.log('    closed drawer', d._n, wasHost ? '(was host)' : '');
  const watcher = others[0];
  await watcher.waitForFunction(() => /left|skipped/i.test(document.body.innerText), null, { timeout: 40000 });
  assert(true, 'drawer leaving ends the turn');
  // Host leaves → someone else becomes host and game continues
  let remaining = others;
  if (!wasHost) { await A._ctx.close(); remaining = others.filter(p => p !== A); console.log('    closed host Alice'); }
  // An abruptly closed client is marked offline by Live Share presence after up to ~20 s,
  // then the new host takes over, so allow up to 45 s here.
  const next = await findDrawer(remaining, 180);
  assert(!!next, `game continues with new drawer ${next && next._n} after host/drawer left`);
  let hostCount = 0;
  for (let i = 0; i < 80 && hostCount === 0; i++) {
    for (const p of remaining) if (await p.locator('button[aria-label="Host controls"]').count()) hostCount++;
    if (!hostCount) await remaining[0].waitForTimeout(500);
  }
  assert(hostCount === 1, 'exactly one new host elected');
  await browser.close();
}

try {
  await fullGame();
  await edgeCases();
  console.log("\nAll E2E scenarios passed ✔");
  process.exit(0);
} catch (err) {
  console.error("\n✖ E2E failed:", err.message);
  process.exit(1);
}
