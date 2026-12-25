import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:3001';
const OUT = path.resolve(import.meta.dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const errors = [];
const notes = [];
let n = 0;
const shot = async (page, name) => {
  n += 1;
  const f = path.join(OUT, `m${String(n).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: f, fullPage: true });
  console.log('  📸', path.basename(f));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function player(name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'tr-TR', hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${name}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${name}] PAGEERROR ${e.message}`));
  return { name, context, page };
}

async function openAndPick(page, query) {
  await page.locator('.search-input').fill(query);
  await page.locator('.song-row').first().waitFor({ timeout: 25000 });
  await page.locator('.song-row').first().getByRole('button', { name: 'Seç' }).tap();
  await page.locator('.picker-detail .waveform, .picker-detail .wave-fallback').first().waitFor({ timeout: 30000 });
  await sleep(250);
}

try {
  const ali = await player('Ali');
  await ali.page.goto(BASE);
  await ali.page.locator('.hero-title').waitFor();
  await ali.page.fill('#profile-name', 'Ali');
  await ali.page.locator('button[aria-label="Avatar 🦁"]').tap();
  await ali.page.getByRole('button', { name: 'Yeni Oda Kur' }).tap();
  await ali.page.waitForURL(/\/r\/[A-Z]{4}$/, { timeout: 15000 });
  const code = ali.page.url().split('/').pop();
  await ali.page.locator('.invite-card').waitFor();
  console.log('Oda:', code);

  const veli = await player('Veli');
  const ayse = await player('Ayşe');
  for (const [p, nm, emoji] of [
    [veli, 'Veli', '🐻'],
    [ayse, 'Ayşe', '🦄'],
  ]) {
    await p.page.goto(`${BASE}/r/${code}`);
    await p.page.locator('.gate-card #profile-name').waitFor();
    await shot(p.page, `join-gate-${nm.toLowerCase()}`);
    await p.page.fill('.gate-card #profile-name', nm);
    await p.page.locator(`button[aria-label="Avatar ${emoji}"]`).tap();
    await p.page.getByRole('button', { name: 'Odaya Katıl' }).tap();
    await p.page.locator('.lobby-page').waitFor({ timeout: 20000 });
  }
  const players = [ali, veli, ayse];
  await ali.page.waitForFunction(() => document.querySelectorAll('.players-list .player-row:not(.player-empty)').length === 3);

  // Ses cihazı testi: Ali (host) hoparlör; diğerleri değil. Veli de kendi cihazını açsın (uzaktan oynayan senaryosu).
  await veli.page.locator('.player-row', { hasText: 'Veli' }).getByRole('button', { name: /Sesi aç/ }).tap();
  await sleep(300);
  await shot(veli.page, 'lobby-mobile-audio-toggled');

  await ali.page.getByRole('button', { name: /Turnuvayı Başlat/ }).tap();
  // Kura / "Sıradaki Düello" önizlemesi
  for (const p of players) await p.page.locator('.preview-panel').waitFor({ timeout: 20000 });
  await sleep(300);
  await shot(ali.page, 'preview-mobile');
  const prevBanner = (await ali.page.locator('.topic-banner').innerText()).replace(/\s+/g, ' ').trim();
  console.log('  önizleme üst şeridi:', prevBanner);
  await ali.page.locator('.preview-foot button').tap();
  for (const p of players) await p.page.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
  console.log('  host "Hemen başlat" dedi');

  const playMatch = async (queries, label, isFinal) => {
    console.log(`\n--- ${label} ---`);
    if (await ali.page.locator('.preview-panel').count()) {
      await sleep(250);
      await shot(veli.page, `preview-${label}`);
      await ali.page.locator('.preview-foot button').tap();
      console.log('  önizleme gösterildi, host başlattı');
    }
    for (const p of players) await p.page.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
    await sleep(200);
    const info = [];
    for (const p of players) {
      const watcher = (await p.page.locator('.watch-cards').count()) > 0;
      info.push({ p, watcher });
    }
    const pickers = info.filter((i) => !i.watcher).map((i) => i.p);
    const voter = info.find((i) => i.watcher).p;
    console.log('  seçiciler:', pickers.map((p) => p.name).join(', '), '| oy veren:', voter.name);

    await openAndPick(pickers[0].page, queries[0]);
    await shot(pickers[0].page, `pick-detail-${label}`);
    await pickers[0].page.locator('.detail-controls button', { hasText: 'Önizle' }).tap();
    await sleep(900);
    await shot(pickers[0].page, `pick-preview-playing-${label}`);
    await pickers[0].page.locator('.detail-controls button', { hasText: 'Durdur' }).tap();
    await pickers[0].page.locator('.detail-confirm').tap();
    await pickers[0].page.locator('.locked-pick').waitFor();

    await openAndPick(pickers[1].page, queries[1]);
    await pickers[1].page.locator('.detail-confirm').tap();
    await pickers[1].page.locator('.listen-panel').waitFor({ timeout: 15000 });

    // Dinleme: ilk kare
    await sleep(700);
    await shot(pickers[1].page, `listen-preroll-${label}`);
    await pickers[1].page.locator('.stage-card.is-playing').first().waitFor({ timeout: 6000 });
    await sleep(600);
    await shot(pickers[1].page, `listen-playing-${label}`);

    await voter.page.locator('.vote-panel').waitFor({ timeout: 60000 });
    console.log('  oylama başladı');
    await shot(voter.page, `vote-empty-${label}`);
    const cardA = voter.page.locator('.vote-card.vote-a');
    await cardA.tap();
    await shot(voter.page, `vote-selected-${label}`);
    await voter.page.locator('.vote-confirm button').tap();
    // Tek oy veren olduğunda oylama anında biter ve sonuç ekranına geçilir.
    await voter.page.locator('.vote-done, .reveal-panel').first().waitFor();
    await sleep(250);

    for (const p of players) await p.page.locator('.reveal-panel').waitFor({ timeout: 15000 });
    await sleep(800);
    await shot(voter.page, `reveal-voter-${label}`);
    await shot(pickers[0].page, `reveal-picker-${label}`);
    const head = (await voter.page.locator('.reveal-head h2').innerText()).trim();
    const sub = (await voter.page.locator('.reveal-head p').innerText()).trim();
    console.log(`  sonuç: ${head} — ${sub}`);

    await ali.page.locator('.reveal-foot button').tap();
    if (isFinal) {
      for (const p of players) await p.page.locator('.finished-page').waitFor({ timeout: 20000 });
    } else {
      for (const p of players) await p.page.locator('.preview-panel').waitFor({ timeout: 20000 });
      console.log('  sıradaki düello önizlemesi açıldı');
    }
  };

  await playMatch(['sezen aksu gidiyorum', 'barış manço gülpembe'], 'semi', false);
  await playMatch(['duman her şeyi yak', 'şebnem ferah sil baştan'], 'final', true);

  await sleep(900);
  await shot(ali.page, 'finished-mobile');
  const champ = (await ali.page.locator('.champ-name').innerText()).trim();
  console.log('\nŞampiyon:', champ);

  // "Ana menüye dön" düğmeleri: final ekranındaki düğme ve üst bardaki "Ana menü" düğmesi
  await veli.page.locator('.champ-actions button', { hasText: 'Ana menüye dön' }).tap();
  await veli.page.locator('.hero-title').waitFor({ timeout: 10000 });
  console.log('Final ekranındaki "Ana menüye dön" çalıştı');
  await ali.page.locator('.menu-btn').tap();
  await ali.page.locator('.hero-title').waitFor({ timeout: 10000 });
  console.log('Üst bardaki "Ana menü" düğmesi çalıştı');
  await shot(ali.page, 'home-after-menu-mobile');

  console.log('Konsol hataları:', errors.length, errors.slice(0, 5));
  console.log('Notlar:', notes);
} catch (err) {
  console.error('💥 MOBİL E2E HATASI:', err?.message || err);
  try {
    let i = 0;
    for (const ctx of browser.contexts()) {
      for (const page of ctx.pages()) {
        const f = path.join(OUT, `MFAIL-${i++}.png`);
        await page.screenshot({ path: f, fullPage: false }).catch(() => {});
        console.error('  ekran görüntüsü:', f, page.url());
      }
    }
  } catch {}
  console.error('Konsol hataları:', errors.slice(0, 10));
  process.exitCode = 1;
} finally {
  await browser.close();
}
