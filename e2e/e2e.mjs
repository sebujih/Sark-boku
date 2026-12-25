import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:3001';
const OUT = path.resolve(import.meta.dirname, 'screenshots');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});

const errors = [];
const notes = [];
let shotIndex = 0;

function log(...args) {
  console.log(...args);
}

async function newPlayer(name, viewport) {
  const context = await browser.newContext({ viewport, locale: 'tr-TR' });
  await context.addInitScript(() => {
    window.__audioLog = [];
    const Orig = window.AudioContext || window.webkitAudioContext;
    if (!Orig) return;
    const origCreate = Orig.prototype.createBufferSource;
    Orig.prototype.createBufferSource = function () {
      const src = origCreate.call(this);
      const origStart = src.start.bind(src);
      src.start = function (when, offset, dur) {
        window.__audioLog.push({
          t: 'start',
          when: when ?? 0,
          offset: offset ?? 0,
          dur: dur ?? null,
          at: Math.round(performance.now()),
        });
        return origStart(when, offset, dur);
      };
      src.addEventListener('ended', () => window.__audioLog.push({ t: 'ended', at: Math.round(performance.now()) }));
      return src;
    };
    const origResume = Orig.prototype.resume;
    Orig.prototype.resume = function () {
      window.__audioLog.push({ t: 'resume', at: Math.round(performance.now()) });
      return origResume.call(this);
    };
    window.AudioContext = class extends Orig {
      constructor(...a) {
        super(...a);
        window.__audioLog.push({ t: 'ctx', state: this.state });
      }
    };
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${name}] console.error: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[${name}] pageerror: ${e.message}`));
  return { name, context, page };
}

async function shot(page, name, fullPage = true) {
  shotIndex += 1;
  const file = path.join(OUT, `${String(shotIndex).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file, fullPage });
  log('  📸', path.basename(file));
}

async function audioLog(page) {
  return page.evaluate(() => window.__audioLog || []);
}

/** Başlatılmış ama henüz bitmemiş (çalan/planlanmış) ses kaynağı sayısı. */
async function activeAudio(page) {
  const log = await audioLog(page);
  return log.filter((e) => e.t === 'start').length - log.filter((e) => e.t === 'ended').length;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** React kontrollü input[type=range] değerini değiştirir. */
async function setRange(page, selector, value) {
  await page.locator(selector).evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function isVisible(page, selector) {
  return (await page.locator(selector).count()) > 0 && (await page.locator(selector).first().isVisible());
}

async function roleOf(page) {
  if (await isVisible(page, '.watch-cards')) return 'watcher';
  if (await isVisible(page, '.locked-pick')) return 'picker-locked';
  if (await isVisible(page, '.duel-strip') && (await isVisible(page, '.pick-search'))) return 'picker';
  return 'unknown';
}

async function joinViaLink(player, code, name, emoji) {
  await player.page.goto(`${BASE}/r/${code}`);
  await player.page.locator('.gate-card #profile-name').waitFor();
  await player.page.fill('.gate-card #profile-name', name);
  await player.page.locator(`button[aria-label="Avatar ${emoji}"]`).click();
  await player.page.getByRole('button', { name: 'Odaya Katıl' }).click();
  await player.page.locator('.lobby-page').waitFor({ timeout: 20000 });
  log(`→ ${name} lobiye katıldı`);
}

/** Şarkı arar, ilk sonucu açar, dalga formunun gelmesini bekler (kilit yok). */
async function openFirstSong(page, query, opts = {}) {
  const input = page.locator('.search-input');
  await input.fill(query);
  await page.locator('.song-row').first().waitFor({ timeout: 25000 });
  const count = await page.locator('.song-row').count();
  if (opts.testRowPreview) {
    const before = (await audioLog(page)).filter((e) => e.t === 'start').length;
    await page.locator('.song-row').first().locator('.icon-btn').click();
    let after = before;
    for (let i = 0; i < 30 && after <= before; i++) {
      await new Promise((r) => setTimeout(r, 250));
      after = (await audioLog(page)).filter((e) => e.t === 'start').length;
    }
    log(`   ▶️ satırdan hızlı önizleme: ${before} → ${after} ses başlatma`);
    if (after <= before) notes.push('Satır önizlemesi ses başlatmadı');
    await page.locator('.song-row').first().locator('.icon-btn').click(); // durdur
    await new Promise((r) => setTimeout(r, 200));
  }
  await page.locator('.song-row').first().getByRole('button', { name: 'Seç' }).click();
  await page.locator('.picker-detail .waveform, .picker-detail .wave-fallback').first().waitFor({ timeout: 30000 });
  const hasWave = (await page.locator('.picker-detail .waveform').count()) > 0;
  const status = hasWave
    ? await page.locator('.detail-status').innerText().catch(() => '')
    : await page.locator('.wave-fallback').innerText().catch(() => '');
  const badge = await page.locator('.detail-start-badge').innerText().catch(() => '?');
  log(`   🔎 "${query}" → ${count} sonuç | dalga formu: ${hasWave} | başlangıç: ${badge} | ${status.trim()}`);
  return { hasWave, status: status.trim(), badge };
}

async function confirmPick(page) {
  await page.locator('.detail-confirm').click();
  // İlk seçicide kilit ekranı kalır; ikinci seçicide oyun doğrudan dinlemeye geçer.
  await page.locator('.locked-pick, .listen-panel').first().waitFor({ timeout: 15000 });
}

function votePlanFor(matchNo, watchOrder) {
  // watchOrder: picker olmayan sayfaların sırası
  if (matchNo === 1) return { [watchOrder[0].name]: 'A', [watchOrder[1].name]: 'B' };
  if (matchNo === 2) return { [watchOrder[0].name]: 'A', [watchOrder[1].name]: 'A' };
  return { [watchOrder[0].name]: 'B', [watchOrder[1].name]: 'B' };
}

async function playMatch({ players, matchNo, queries, screenshots = false, testAudioDevice = false }) {
  log(`\n=== MAÇ ${matchNo} ===`);
  // Maç öncesi "Sıradaki Düello" önizlemesi (ilk maçta ana akışta test edildi; burada 2+ için).
  await sleep(150);
  if (await players[0].page.locator('.preview-panel').count()) {
    for (const p of players) await p.page.locator('.preview-panel').waitFor({ timeout: 20000 });
    const pHeading = (await players[0].page.locator('.preview-head h2').innerText()).trim();
    const previewText = await players[0].page.locator('.preview-panel').innerText();
    const bannerText = (await players[0].page.locator('.topic-banner').innerText()).replace(/\s+/g, ' ').trim();
    log(`   🎺 önizleme: "${pHeading}" | üst şerit: ${bannerText}`);
    if (!/Tema birazdan/i.test(bannerText)) notes.push(`Maç ${matchNo}: önizlemede tema gizli değil (${bannerText})`);
    if (previewText.includes('Tema') && (await players[0].page.locator('.pick-panel').count())) notes.push(`Maç ${matchNo}: önizleme sırasında seçim paneli var`);
    if (screenshots) {
      await shot(players[0].page, `preview-m${matchNo}-desktop`);
      await shot(players[1].page, `preview-m${matchNo}-mobile`);
    }
    if (matchNo === 2) {
      // 2. maçta önizlemenin kendiliğinden (süre dolunca) geçmesini bekle
      const t0 = Date.now();
      for (const p of players) await p.page.locator('.panel.pick-panel').waitFor({ timeout: 15000 });
      log(`   ⏳ önizleme otomatik geçti (${Date.now() - t0} ms)`);
    } else {
      try {
        await players[0].page.locator('.preview-foot button').click({ timeout: 3000 });
        log('   host "Hemen başlat" dedi → seçim ekranı açıldı');
      } catch {
        log('   (önizleme kendiliğinden geçti)');
      }
      for (const p of players) await p.page.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
    }
  }
  // Seçim aşamasının tüm sayfalarda açılmasını bekle
  for (const p of players) {
    await p.page.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
  }
  await new Promise((r) => setTimeout(r, 250));

  const roles = [];
  for (const p of players) roles.push({ p, role: await roleOf(p.page) });
  log('   roller:', roles.map((r) => `${r.p.name}=${r.role}`).join(', '));
  const pickers = roles.filter((r) => r.role.startsWith('picker')).map((r) => r.p);
  const watchers = roles.filter((r) => r.role === 'watcher').map((r) => r.p);
  if (pickers.length !== 2 || watchers.length !== 2) {
    throw new Error(`Beklenmeyen roller: ${JSON.stringify(roles.map((r) => [r.p.name, r.role]))}`);
  }

  if (screenshots) {
    await shot(watchers[0].page, 'pick-watch-mobile');
    await shot(watchers[1].page, 'pick-watch-desktop');
  }

  // 1. seçici
  const d1 = await openFirstSong(pickers[0].page, queries[0], { testRowPreview: screenshots });
  if (screenshots) await shot(pickers[0].page, 'pick-detail-picker1');
  if (d1.hasWave) {
    // dalga formuna tıkla + "Baştan" + "Patlama noktası" butonlarını dene
    const wave = pickers[0].page.locator('.picker-detail .waveform');
    const box = await wave.boundingBox();
    if (box) await pickers[0].page.mouse.click(box.x + box.width * 0.15, box.y + box.height * 0.5);
    await pickers[0].page.locator('.detail-controls button', { hasText: 'Baştan' }).click();
    await pickers[0].page.locator('.detail-controls button', { hasText: 'Patlama noktası' }).click();
  }
  await confirmPick(pickers[0].page);
  if (screenshots) await shot(pickers[0].page, 'pick-locked-picker1');

  // 2. seçici (bu sırada 1. seçicide "rakip düşünüyor" görünmeli)
  const opponentChip = await pickers[0].page.locator('.duel-opponent .state-chip').innerText().catch(() => '');
  log('   1. seçicinin rakip durumu (2. seçmeden önce):', opponentChip.trim());

  // 2. seçici şarkısını seçip kilitledikten sonra dinleme başlayana dek izleyicilerde şarkı adı görünmemeli.
  const d2 = await openFirstSong(pickers[1].page, queries[1]);
  if (screenshots) {
    await shot(pickers[1].page, 'pick-detail-picker2');
    await shot(watchers[0].page, 'pick-watch-one-picked-mobile');
  }
  await pickers[1].page.locator('.detail-confirm').click();
  await pickers[1].page.locator('.listen-panel').waitFor({ timeout: 15000 });
  const watcherText = await watchers[0].page.evaluate(() => document.body.innerText);
  const firstWord = queries[0].split(' ').pop();
  const secondWord = queries[1].split(' ').pop();
  if (watcherText.includes(firstWord) || watcherText.includes(secondWord)) {
    notes.push('Dinleme sırasında izleyici sayfasında şarkı adı göründü!');
  }

  // ---- DİNLEME ----
  for (const p of players) await p.page.locator('.listen-panel').waitFor({ timeout: 20000 });
  log('   🎧 dinleme başladı');
  const logLenBefore = (await audioLog(players[0].page)).length;
  await sleep(1000);
  const newStarts = (await audioLog(players[0].page)).slice(logLenBefore).filter((e) => e.t === 'start');
  log('   hoparlör (host) planlanan ses sayısı:', newStarts.length, newStarts.map((s) => `dur=${Math.round(s.dur ?? 0)}`).join(', '));
  if (newStarts.length < 2) notes.push(`Maç ${matchNo}: host için 2 ses planlanmadı (${newStarts.length})`);
  const hostActive = await activeAudio(players[0].page);
  log('   host aktif ses kaynağı:', hostActive);
  if (hostActive < 1) notes.push(`Maç ${matchNo}: host'ta aktif ses yok`);

  // Durdur / Devam et + ses seviyesi (ilk maçta)
  if (testAudioDevice) {
    await players[0].page.locator('.listen-controls-row button', { hasText: 'Sesi durdur' }).click();
    await sleep(450);
    const afterStop = await activeAudio(players[0].page);
    log('   ⏹ "Sesi durdur" sonrası host aktif ses:', afterStop);
    if (afterStop !== 0) notes.push(`Maç ${matchNo}: "Sesi durdur" sesi kesmedi (aktif: ${afterStop})`);
    if (screenshots) await shot(players[0].page, 'listen-stopped-desktop');
    await players[0].page.locator('.listen-controls-row button', { hasText: 'Devam et' }).click();
    await sleep(600);
    const afterResume = await activeAudio(players[0].page);
    log('   ▶ "Devam et" sonrası host aktif ses:', afterResume);
    if (afterResume < 1) notes.push(`Maç ${matchNo}: "Devam et" sesi yeniden başlatmadı`);

    // Ses seviyesi paneli (üst bar)
    await players[0].page.locator('.vol-btn').click();
    await players[0].page.locator('.vol-popover').waitFor();
    await sleep(200);
    if (screenshots) await shot(players[0].page, 'volume-popover-desktop', false);
    await setRange(players[0].page, '.vol-popover .volume-range', 30);
    await sleep(150);
    const pctText = (await players[0].page.locator('.vol-popover .volume-pct').innerText()).trim();
    const storedVol = await players[0].page.evaluate(() => localStorage.getItem('sd:volume'));
    log('   🔊 ses seviyesi %30 →', pctText, '| localStorage:', storedVol);
    if (pctText !== '30%' || Number(storedVol) !== 0.3) notes.push(`Ses seviyesi uygulanmadı (${pctText}, ${storedVol})`);
    await setRange(players[0].page, '.vol-popover .volume-range', 80);
    await players[0].page.keyboard.press('Escape');
    await sleep(150);
    if ((await players[0].page.locator('.vol-popover').count()) > 0) notes.push('Ses seviyesi paneli Escape ile kapanmadı');
  }

  await pickers[0].page.locator('.stage-card.is-playing').first().waitFor({ timeout: 8000 });
  if (screenshots) {
    await shot(players[0].page, 'listen-desktop');
    await shot(watchers[0].page, 'listen-mobile-audio-off');
  }

  // Ses kapalı bir izleyicide "Bu cihazda da çal" testi (ilk maçta)
  if (testAudioDevice) {
    const before = (await audioLog(watchers[0].page)).filter((e) => e.t === 'start').length;
    const btn = watchers[0].page.locator('.listen-controls-row button', { hasText: 'Bu cihazda da çal' });
    if (await btn.count()) {
      await btn.click();
      await sleep(1600);
      const after = (await audioLog(watchers[0].page)).filter((e) => e.t === 'start');
      log(`   📱 ${watchers[0].name} "Bu cihazda da çal" sonrası ses başlatma: ${before} → ${after.length}`);
      if (after.length <= before) notes.push('Ses kapalı cihazda "Bu cihazda da çal" sesi başlatmadı');
    } else {
      notes.push('Ses kapalı cihazda "Bu cihazda da çal" düğmesi bulunamadı');
    }
  }

  // ---- OYLAMA ----
  for (const w of watchers) await w.page.locator('.vote-panel').waitFor({ timeout: 60000 });
  log('   🗳️ oylama başladı');
  await sleep(450);
  const hostActiveAtVote = await activeAudio(players[0].page);
  const watcherActiveAtVote = await activeAudio(watchers[0].page);
  log('   🔇 oylama başında aktif ses (host / izleyici):', hostActiveAtVote, '/', watcherActiveAtVote);
  if (hostActiveAtVote !== 0) notes.push(`Maç ${matchNo}: oylama başladığında host'ta ses sürüyor (${hostActiveAtVote})`);
  if (watcherActiveAtVote !== 0) notes.push(`Maç ${matchNo}: oylama başladığında izleyicide ses sürüyor (${watcherActiveAtVote})`);
  for (const pk of pickers) {
    if (!(await isVisible(pk.page, '.vote-wait-picker'))) notes.push(`Maç ${matchNo}: seçici ${pk.name} oy veremiyor mesajını görmedi`);
  }
  const plan = votePlanFor(matchNo, watchers);

  // 1. oy veren
  const v1 = watchers[0];
  await v1.page.locator('.vote-card.is-clickable').first().waitFor();
  if (screenshots) await shot(v1.page, 'vote-mobile');
  const side1 = plan[v1.name];
  const card1 = v1.page.locator(`.vote-card.vote-${side1.toLowerCase()}`);
  await card1.click();
  if (!(await card1.evaluate((el) => el.classList.contains('is-selected')))) notes.push(`Maç ${matchNo}: oy kartı seçimi görsel olarak işaretlenmedi`);
  if (screenshots) await shot(v1.page, 'vote-mobile-selected');
  await v1.page.locator('.vote-confirm button').click();
  await v1.page.locator('.vote-done').waitFor({ timeout: 10000 });

  // 2. oy veren: önce tekrar dinle (15 sn'lik klip; oy bitince kesilmesi gerekir)
  const v2 = watchers[1];
  await v2.page.locator('.vote-card.is-clickable').first().waitFor();
  const beforeReplay = (await audioLog(v2.page)).filter((e) => e.t === 'start').length;
  await v2.page.locator(`.vote-card.vote-${plan[v2.name].toLowerCase()} .vote-play`).click();
  await sleep(1400);
  const afterReplay = (await audioLog(v2.page)).filter((e) => e.t === 'start').length;
  log(`   ↪️ ${v2.name} oy ekranında tekrar dinleme: ${beforeReplay} → ${afterReplay}`);
  if (afterReplay <= beforeReplay) notes.push(`Maç ${matchNo}: oy ekranında tekrar dinleme sesi başlamadı`);
  if (screenshots) await shot(v2.page, 'vote-desktop');

  const side2 = plan[v2.name];
  await v2.page.locator(`.vote-card.vote-${side2.toLowerCase()}`).click();
  await v2.page.locator('.vote-confirm button').click();

  // ---- SONUÇ ----
  for (const p of players) await p.page.locator('.reveal-panel').waitFor({ timeout: 20000 });
  await sleep(500);
  const v2ActiveAtReveal = await activeAudio(v2.page);
  log(`   🔇 sonuç açıldığında ${v2.name} sayfasındaki aktif ses (tekrar dinleme kesilmeli):`, v2ActiveAtReveal);
  if (v2ActiveAtReveal !== 0) notes.push(`Maç ${matchNo}: oylamadan kalan tekrar dinleme sesi sonuç ekranında sürüyor (${v2ActiveAtReveal})`);

  // ---- SONUÇ ----
  for (const p of players) await p.page.locator('.reveal-panel').waitFor({ timeout: 20000 });
  const heading = await players[0].page.locator('.reveal-head h2').innerText();
  const sub = await players[0].page.locator('.reveal-head p').innerText();
  const cards = await players[0].page.locator('.reveal-card').count();
  const ytLinks = await players[0].page.locator('.reveal-card a.btn-yt').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  const appleLinks = await players[0].page.locator('.reveal-card a.btn-paper[target="_blank"]').count();
  log(`   🏁 ${heading.trim()} — ${sub.trim()} | şarkı kartı: ${cards} | YT linki: ${ytLinks.length} | Apple: ${appleLinks}`);
  for (const href of ytLinks) {
    if (!href || !href.startsWith('https://music.youtube.com/search?q=')) notes.push(`Beklenmeyen YouTube Music linki: ${href}`);
  }
  if (cards !== 2) notes.push(`Maç ${matchNo}: reveal kart sayısı 2 değil (${cards})`);

  if (screenshots) {
    await shot(players[0].page, 'reveal-desktop');
    await shot(v1.page, 'reveal-mobile');
  }

  // Host sonucu ilerletir
  const isFinal = matchNo === 3;
  const nextBtn = players[0].page.locator('.reveal-foot button');
  await nextBtn.click();
  if (isFinal) {
    for (const p of players) await p.page.locator('.finished-page').waitFor({ timeout: 20000 });
    log('   🏆 turnuva bitti');
  } else {
    for (const p of players) await p.page.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
    log('   ➡️ sonraki maç başladı');
  }
}

try {
  // ---------------- ANA SAYFA ----------------
  const ayse = await newPlayer('Ayşe', { width: 1280, height: 900 });
  await ayse.page.goto(BASE);
  await ayse.page.locator('.hero-title').waitFor();
  await shot(ayse.page, 'home-desktop');

  const mobHome = await newPlayer('Mobil', { width: 390, height: 844 });
  await mobHome.page.goto(BASE);
  await mobHome.page.locator('.hero-title').waitFor();
  await shot(mobHome.page, 'home-mobile');
  await mobHome.context.close();

  // ---------------- ODA KUR ----------------
  await ayse.page.fill('#profile-name', 'Ayşe');
  await ayse.page.getByRole('button', { name: 'Yeni Oda Kur' }).click();
  await ayse.page.waitForURL(/\/r\/[A-Z]{4}$/, { timeout: 15000 });
  const code = ayse.page.url().split('/').pop();
  log('Oda kodu:', code);
  await ayse.page.locator('.invite-card').waitFor();

  const mehmet = await newPlayer('Mehmet', { width: 390, height: 844 });
  await joinViaLink(mehmet, code, 'Mehmet', '🐸');
  const zeynep = await newPlayer('Zeynep', { width: 1200, height: 880 });
  await joinViaLink(zeynep, code, 'Zeynep', '🐼');
  const can = await newPlayer('Can', { width: 390, height: 844 });
  await joinViaLink(can, code, 'Can', '🐧');
  const players = [ayse, mehmet, zeynep, can];

  await ayse.page.waitForFunction(
    () => document.querySelectorAll('.players-list .player-row:not(.player-empty)').length === 4,
  );
  log('Lobide 4 oyuncu görünüyor');

  // Özel konu ekle
  await ayse.page.locator('.topic-form input').fill('Kahvaltıda kavga');
  await ayse.page.locator('.topic-form button').click();
  await ayse.page.locator('.topic-chip-custom').waitFor();
  await new Promise((r) => setTimeout(r, 300));
  await shot(ayse.page, 'lobby-desktop');
  await shot(mehmet.page, 'lobby-mobile');
  await shot(zeynep.page, 'lobby-desktop-player');

  // ---------------- TURNUVA ----------------
  await ayse.page.getByRole('button', { name: /Turnuvayı Başlat/ }).click();
  // Kura / "Sıradaki Düello" önizlemesi (tema henüz gizli)
  await ayse.page.locator('.preview-panel').waitFor({ timeout: 20000 });
  for (const p of players) await p.page.locator('.preview-panel').waitFor({ timeout: 20000 });
  log('\nTurnuva başladı — önce kura/önizleme ekranı');
  const previewHeading = (await ayse.page.locator('.preview-head h2').innerText()).trim();
  const previewBanner = (await ayse.page.locator('.topic-banner').innerText()).replace(/\s+/g, ' ').trim();
  const previewHasPick = await ayse.page.locator('.pick-panel').count();
  log('   önizleme başlığı:', previewHeading, '| üst şerit:', previewBanner);
  if (!/Tema birazdan/i.test(previewBanner)) notes.push(`Önizlemede tema gizli değil: ${previewBanner}`);
  if (previewHasPick > 0) notes.push('Önizleme sırasında seçim paneli görünüyor');
  // Seçim henüz yapılamaz: önizleme sırasında "Seç" ekranı yok, VS kartı ve ağaç var
  if ((await ayse.page.locator('.versus-card .versus-side').count()) !== 2) notes.push('Önizlemede VS kartı 2 oyuncu göstermiyor');
  if ((await ayse.page.locator('.preview-bracket .bracket').count()) === 0) notes.push('Önizlemede turnuva ağacı yok');
  await sleep(300);
  await shot(ayse.page, 'preview-draw-desktop');
  await shot(mehmet.page, 'preview-draw-mobile');
  await ayse.page.locator('.preview-foot button').click();
  for (const p of players) await p.page.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
  log('   host "Hemen başlat" dedi → seçim ekranı açıldı');

  await playMatch({
    players,
    matchNo: 1,
    queries: ['sezen aksu gidiyorum', 'barış manço gülpembe'],
    screenshots: true,
    testAudioDevice: true,
  });
  await playMatch({
    players,
    matchNo: 2,
    queries: ['duman her şeyi yak', 'manga bir kadın çizeceksin'],
    screenshots: false,
  });
  await playMatch({
    players,
    matchNo: 3,
    queries: ['teoman paramparça', 'şebnem ferah sil baştan'],
    screenshots: true,
  });

  // ---------------- FİNAL EKRANI ----------------
  log('\n=== FİNAL EKRANI ===');
  const champName = (await ayse.page.locator('.champ-name').innerText()).trim();
  const stats = await ayse.page.locator('.champ-stats').innerText();
  const standings = await ayse.page.locator('.standing-row').count();
  const recap = await ayse.page.locator('.recap-item').count();
  const recapLinks = await ayse.page.locator('.recap-actions a.btn-yt').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  log('Şampiyon:', champName, '|', stats.replace(/\s+/g, ' '));
  log('Sıralama satırı:', standings, '| Recap maç:', recap, '| Recap YT linki:', recapLinks.length);
  if (standings !== 4) notes.push(`Sıralamada 4 satır beklenirdi, ${standings} bulundu`);
  if (recap !== 3) notes.push(`Recap'te 3 maç beklenirdi, ${recap} bulundu`);
  if (recapLinks.length !== 6) notes.push(`Recap'te 6 YT linki beklenirdi, ${recapLinks.length} bulundu`);
  await new Promise((r) => setTimeout(r, 600));
  await shot(ayse.page, 'finished-desktop');
  await shot(mehmet.page, 'finished-mobile');
  await shot(can.page, 'finished-mobile-2', false);

  // ---------------- RÖVANŞ ----------------
  await ayse.page.getByRole('button', { name: /Yeni turnuva başlat/ }).click();
  for (const p of players) await p.page.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
  log('\nRövanş başladı (maç 1, picking)');

  // ---------------- SAYFA YENİLEME (yeniden katılma) ----------------
  await zeynep.page.reload();
  await zeynep.page.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
  const zeynepGate = await zeynep.page.locator('.gate-card').count();
  log('Zeynep sayfayı yeniledi → pick panel geri geldi, davet kapısı:', zeynepGate === 0 ? 'görünmedi (doğru)' : 'GÖRÜNDÜ (hata)');
  if (zeynepGate !== 0) notes.push('Sayfa yenileyince oturum kayboldu');

  // ---------------- BAŞKA SEKMEDEN GİRİŞ (replaced) ----------------
  const tab2 = await ayse.context.newPage();
  await tab2.goto(`${BASE}/r/${code}`);
  await tab2.locator('.panel.pick-panel').waitFor({ timeout: 20000 });
  await ayse.page.locator('.modal-backdrop').waitFor({ timeout: 15000 });
  const modalText = (await ayse.page.locator('.modal-card h2').innerText()).trim();
  log('Aynı oturumla 2. sekme açıldı → eski sekmede modal:', modalText);
  await shot(ayse.page, 'replaced-modal', false);
  await ayse.page.getByRole('button', { name: 'Bu cihazda devam et' }).click();
  await ayse.page.locator('.panel.pick-panel').waitFor({ timeout: 15000 });
  await tab2.locator('.modal-backdrop').waitFor({ timeout: 15000 });
  log('"Bu cihazda devam et" → eski sekme oyuna döndü, yeni sekme modal aldı');
  await tab2.close();
  await new Promise((r) => setTimeout(r, 300));
  // Host hâlâ oyunda mı? (4 oyuncu listesi state'te)
  const chip = await ayse.page.locator('.code-chip strong').innerText();
  log('Devam eden sekmede oda kodu:', chip, chip === code ? '(doğru)' : '(HATA)');

  // Konsol hataları & notlar
  log('\n=== ÖZET ===');
  log('Konsol/sayfa hataları:', errors.length);
  for (const e of errors.slice(0, 20)) log('  ❌', e);
  log('Notlar:', notes.length);
  for (const n of notes) log('  ⚠️', n);
  log('Toplam ekran görüntüsü:', shotIndex);
} catch (err) {
  console.error('\n💥 E2E HATASI:', err?.message || err);
  try {
    for (const [i, ctx] of browser.contexts().entries()) {
      for (const [j, page] of ctx.pages().entries()) {
        const f = path.join(OUT, `FAIL-ctx${i}-page${j}.png`);
        await page.screenshot({ path: f, fullPage: false }).catch(() => {});
        console.error('  hata ekran görüntüsü:', f, '| url:', page.url());
      }
    }
  } catch {}
  console.error('Konsol/sayfa hataları:', errors.slice(0, 10));
  process.exitCode = 1;
} finally {
  await browser.close();
}
