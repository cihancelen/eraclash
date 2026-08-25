// Eraclash MVP client: sabit 20 tick/sn sim + HUD + vs AI.
// Sim wasm'da; buradaki her şey sadece input toplar ve snapshot çizer.

import init, { Game } from './wasm/eraclash.js';
import { ORGAN_FILE, Renderer } from './render';
import { audio } from './audio';
import type { AgeChoices, Cmd, Organ, SimSnap, UnitDef } from './types';
import { AGE_NAMES, EVENT_NAMES, ORGAN_INFO, ORGAN_ORDER, SUDDEN_DEATH_TICK, TICKS_PER_SEC } from './types';

const TICK_MS = 1000 / TICKS_PER_SEC;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btnU = [
  $<HTMLButtonElement>('u0'),
  $<HTMLButtonElement>('u1'),
  $<HTMLButtonElement>('u2'),
];
const btnAgeA = $<HTMLButtonElement>('ageA');
const btnAgeB = $<HTMLButtonElement>('ageB');
const btnEvt = $<HTMLButtonElement>('evt');

const DIFF_NAMES = ['Kolay', 'Normal', 'Zor'];
const API = (import.meta.env.VITE_API as string | undefined) ?? 'http://localhost:8787';
interface GhostRec { inputs: [number, Cmd][]; diff: number; seed?: number; date: string; name?: string }
interface ScoreRow { name: string; ticks: number }
let game: Game | null = null;
let pending: Cmd[] = [];
let snap: SimSnap | null = null;
let simClock = performance.now(); // sim'in yetiştiği duvar zamanı
let last = performance.now();
let over = false;
let difficulty = 1;
let mode: 'bot' | 'ghost' = 'bot';
let isDaily = false;
let matchSeed = 0;
let opponentLabel = '';
let localTick = 0;
let recording: [number, Cmd][] = []; // bu maçta oyuncunun inputları
let ghostInputs: [number, Cmd][] = []; // hayalet maçta rakibin kaydı
let ghostCursor = 0;
let serverOk = false;
let dailyInfo: { date: string; seed: number; difficulty: number } | null = null;
let playerName = 'isimsiz';
try {
  difficulty = Math.min(2, Math.max(0, Number(localStorage.getItem('eraclash-diff') ?? 1) || 1));
  playerName = localStorage.getItem('eraclash-name') || 'isimsiz';
} catch { /* gizli pencere vb. */ }

const renderer = new Renderer();

function loadGhost(): GhostRec | null {
  try {
    const raw = localStorage.getItem('eraclash-ghost');
    return raw ? (JSON.parse(raw) as GhostRec) : null;
  } catch {
    return null;
  }
}

function newMatch(kind: 'bot' | 'ghost' | 'daily' = 'bot', ghost?: GhostRec) {
  isDaily = kind === 'daily';
  mode = kind === 'ghost' ? 'ghost' : 'bot';
  // Günün maçı: sunucunun tarihten türettiği seed — herkes aynı botla, aynı koşulda
  matchSeed =
    isDaily && dailyInfo ? dailyInfo.seed >>> 0 : (Date.now() % 0xffffffff) >>> 0;
  const diffUsed = isDaily ? 1 : difficulty;
  // hayalet maçta bot kapalı: rakip inputları kayıttan gelir (tepki veremez — GDD 9)
  game = new Game(matchSeed, mode === 'bot', diffUsed);
  pending = [];
  recording = [];
  localTick = 0;
  ghostCursor = 0;
  const g = kind === 'ghost' ? (ghost ?? loadGhost()) : null;
  ghostInputs = g?.inputs ?? [];
  opponentLabel =
    mode === 'ghost'
      ? g?.name
        ? `${g.name} (hayalet)`
        : 'kendi hayaletin'
      : isDaily
        ? 'Günün Maçı'
        : `${DIFF_NAMES[diffUsed]} bot`;
  over = false;
  simClock = performance.now();
  last = performance.now();
  snap = JSON.parse(game.snapshot());
  $('overlay').classList.add('hidden');
  $('start').classList.add('hidden');
  $('market-panel').classList.add('hidden');
}

function push(cmd: Cmd) {
  if (!over) pending.push(cmd);
}

btnU.forEach((b, i) => b.addEventListener('click', () => push({ Spawn: i })));
btnAgeA.addEventListener('click', () => push({ Age: 'A' }));
btnAgeB.addEventListener('click', () => push({ Age: 'B' }));
btnEvt.addEventListener('click', () => push('Event'));
$('again').addEventListener('click', () => {
  audio.enable();
  audio.uiClick();
  newMatch(isDaily ? 'daily' : 'bot'); // günün maçında tekrar = yeni deneme (skor en iyisi sayılır)
});
$('change-diff').addEventListener('click', () => {
  audio.uiClick();
  $('overlay').classList.add('hidden');
  syncStartButtons();
  $('start').classList.remove('hidden');
});
function syncStartButtons() {
  const gb = $<HTMLButtonElement>('ghost-btn');
  const rec = loadGhost();
  gb.classList.toggle('hidden', !rec && !serverOk);
  if (serverOk) {
    gb.innerHTML = `👻 Hayalet maç<small>internetten bir oyuncunun galibiyet kaydı</small>`;
  } else if (rec) {
    const d = new Date(rec.date);
    gb.innerHTML = `👻 Hayalet maç<small>${DIFF_NAMES[rec.diff]} botu yendiğin maçın kaydı · ${d.toLocaleDateString('tr-TR')}</small>`;
  }
  $<HTMLButtonElement>('daily-btn').classList.toggle('hidden', !serverOk || !dailyInfo);
}
$('ghost-btn').addEventListener('click', async () => {
  audio.enable();
  audio.uiClick();
  if (serverOk) {
    try {
      const r = await fetch(`${API}/api/ghost/random`, { signal: AbortSignal.timeout(2500) });
      if (r.ok) {
        const g = (await r.json()) as { name: string; diff: number; seed: number; inputs: [number, Cmd][] };
        newMatch('ghost', { inputs: g.inputs, diff: g.diff, seed: g.seed, date: '', name: g.name });
        return;
      }
    } catch { /* yerel kayda düş */ }
  }
  newMatch('ghost');
});
$('daily-btn').addEventListener('click', () => {
  audio.enable();
  audio.uiClick();
  newMatch('daily');
});
// ---- organ marketi (hybrid: organlar galibiyetle açılır, maç içinde Besin'le alınır) ----
const DEFAULT_UNLOCKED: Organ[] = ['AcidGland', 'SpikeShell', 'Digest'];
function unlockedOrgans(): Organ[] {
  try {
    const raw = localStorage.getItem('eraclash-organs');
    if (raw) return JSON.parse(raw) as Organ[];
  } catch { /* varsayılana düş */ }
  return DEFAULT_UNLOCKED;
}
/** Galibiyette sıradaki kilitli organı açar; açılanın adını döndürür. */
function unlockNextOrgan(): Organ | null {
  const have = unlockedOrgans();
  const next = ORGAN_ORDER.find((o) => !have.includes(o));
  if (!next) return null;
  try { localStorage.setItem('eraclash-organs', JSON.stringify([...have, next])); } catch { /* yoksay */ }
  return next;
}
const marketPanel = $('market-panel');
const marketButtons = new Map<Organ, HTMLButtonElement>();
function buildMarket() {
  const items = $('market-items');
  items.innerHTML = '';
  marketButtons.clear();
  for (const o of ORGAN_ORDER) {
    const info = ORGAN_INFO[o];
    const row = document.createElement('div');
    row.className = 'mkt-row';
    row.dataset.organ = o;
    row.innerHTML = `<span class="oicon">${info.emoji}</span><div class="info"><div class="nm">${info.name}</div><div class="ds">${info.desc}</div></div>`;
    // organ PNG'si varsa emojinin yerini alır (assets/organs/*.png)
    const img = new Image();
    img.src = `/assets/organs/${ORGAN_FILE[o]}.png`;
    img.onload = () => {
      const icon = row.querySelector('.oicon') as HTMLElement;
      icon.textContent = '';
      icon.appendChild(img);
    };
    const buy = document.createElement('button');
    buy.className = 'btn buy';
    buy.addEventListener('click', () => {
      audio.uiClick();
      push({ Buy: o });
    });
    row.appendChild(buy);
    items.appendChild(row);
    marketButtons.set(o, buy);
  }
}
function updateMarket(s: SimSnap) {
  if (!game || marketPanel.classList.contains('hidden')) return;
  const me = s.players[0];
  const owned = me.organs.filter(Boolean).length;
  $('market-slots').textContent = `yuva ${owned}/${me.organs.length}`;
  const catalog = JSON.parse(game.market(0)) as { kind: Organ; cost: number; owned: boolean }[];
  // Günün Maçı'nda herkes tüm organlara erişir (adil yarış); normalde kilitler geçerli
  const have = isDaily ? ORGAN_ORDER : unlockedOrgans();
  const slotsFull = owned >= me.organs.length;
  for (const item of catalog) {
    const b = marketButtons.get(item.kind);
    if (!b) continue;
    const row = b.parentElement as HTMLElement;
    const locked = !have.includes(item.kind);
    row.classList.toggle('owned', item.owned);
    row.classList.toggle('locked', locked && !item.owned);
    if (item.owned) {
      b.textContent = 'Alındı';
      b.disabled = true;
    } else if (locked) {
      b.textContent = '🔒';
      b.disabled = true;
      b.title = 'Galibiyetle açılır';
    } else {
      b.textContent = `🌿 ${item.cost}`;
      b.disabled = slotsFull || me.gold_milli < item.cost * 1000 || me.morph_until > s.tick;
    }
  }
}
$('mkt').addEventListener('click', () => {
  audio.enable();
  audio.uiClick();
  marketPanel.classList.toggle('hidden');
  if (snap) updateMarket(snap);
});
$('market-close').addEventListener('click', () => marketPanel.classList.add('hidden'));
buildMarket();

const nameInput = $<HTMLInputElement>('player-name');
nameInput.value = playerName === 'isimsiz' ? '' : playerName;
nameInput.addEventListener('input', () => {
  playerName = nameInput.value.trim() || 'isimsiz';
  try { localStorage.setItem('eraclash-name', playerName); } catch { /* yoksay */ }
});
syncStartButtons();

/** Sunucuya nabız: varsa Günün Maçı ve internet hayaletleri açılır. */
async function pingServer() {
  try {
    const r = await fetch(`${API}/api/daily`, { signal: AbortSignal.timeout(1500) });
    if (r.ok) {
      dailyInfo = await r.json();
      serverOk = true;
    }
  } catch {
    serverOk = false;
  }
  syncStartButtons();
}
void pingServer();
document.querySelectorAll<HTMLButtonElement>('.diff-btn').forEach((b) =>
  b.addEventListener('click', () => {
    difficulty = Number(b.dataset.diff) || 0;
    try { localStorage.setItem('eraclash-diff', String(difficulty)); } catch { /* yoksay */ }
    audio.enable();
    audio.uiClick();
    newMatch();
  }),
);
const muteBtn = $<HTMLButtonElement>('mute');
function syncMuteBtn() {
  muteBtn.textContent = audio.isMuted ? '🔇' : '🔊';
  muteBtn.classList.toggle('off', audio.isMuted);
}
muteBtn.addEventListener('click', () => {
  audio.enable();
  audio.toggleMute();
  syncMuteBtn();
});
syncMuteBtn();
window.addEventListener('keydown', (e) => {
  if (e.key === '1') push({ Spawn: 0 });
  if (e.key === '2') push({ Spawn: 1 });
  if (e.key === '3') push({ Spawn: 2 });
  if (e.key === 'q') push({ Age: 'A' });
  if (e.key === 'w') push({ Age: 'B' });
  if (e.key === 'e') push('Event');
});

function fmtTime(tick: number): string {
  const s = Math.floor(tick / TICKS_PER_SEC);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function updateHud(s: SimSnap) {
  if (!game) return;
  const me = s.players[0];
  const foe = s.players[1];
  $('hp0').style.width = `${Math.max(0, (me.base_hp / 1000) * 100)}%`;
  $('hp1').style.width = `${Math.max(0, (foe.base_hp / 1000) * 100)}%`;
  $('gold').textContent = `🌿 ${Math.floor(me.gold_milli / 1000)}`;

  const timer = $('timer');
  timer.textContent = s.tick >= SUDDEN_DEATH_TICK ? `☠ ${fmtTime(s.tick)}` : fmtTime(s.tick);
  timer.classList.toggle('sd', s.tick >= SUDDEN_DEATH_TICK);

  const choices = JSON.parse(game.age_choices(0)) as AgeChoices | null;
  const dnaMax = choices ? choices.cost : me.dna || 1;
  $('dna-bar').style.width = `${Math.min(100, (me.dna / dnaMax) * 100)}%`;
  $('dna-text').textContent = choices ? `DNA ${me.dna}/${choices.cost}` : `DNA ${me.dna}`;

  const defs = JSON.parse(game.slot_defs(0)) as UnitDef[];
  const morphing = me.morph_until > s.tick;
  defs.forEach((d, i) => {
    const b = btnU[i];
    const training = me.queue?.slot === i;
    // eğitim ilerlemesi butonun altında bar olarak akar
    const pct = training && me.queue ? Math.round(100 * (1 - me.queue.remaining / d.train)) : 0;
    b.innerHTML = `${d.name}<span class="cost">🌿 ${d.cost}</span><span class="prog" style="width:${pct}%"></span>`;
    b.disabled = morphing || me.queue !== null || me.gold_milli < d.cost * 1000;
    b.classList.toggle('training', !!training);
  });

  if (choices) {
    btnAgeA.style.display = btnAgeB.style.display = '';
    btnAgeA.innerHTML = `Evrim: ${choices.a}<small>🧬 ${choices.cost}</small>`;
    btnAgeB.innerHTML = `Evrim: ${choices.b}<small>🧬 ${choices.cost}</small>`;
    btnAgeA.disabled = btnAgeB.disabled = morphing || me.dna < choices.cost;
  } else {
    btnAgeA.style.display = btnAgeB.style.display = 'none';
  }

  const ownedOrgans = me.organs.filter(Boolean) as Organ[];
  $('mkt').innerHTML =
    ownedOrgans.length > 0
      ? `🧬 ${ownedOrgans.map((o) => ORGAN_INFO[o].emoji).join('')}${ownedOrgans.length < me.organs.length ? ' ·' : ''}`
      : '🧬 Market';
  updateMarket(s);

  if (me.branch) {
    btnEvt.style.display = '';
    const kindName = me.event_pending
      ? EVENT_NAMES[me.event_pending[1]]
      : eventNameFor(me.age, me.branch);
    const cdLeft = Math.max(0, me.event_ready_at - s.tick);
    const sub =
      me.event_uses === 0
        ? 'bitti'
        : cdLeft > 0
          ? `${Math.ceil(cdLeft / TICKS_PER_SEC)} sn`
          : `hazır ×${me.event_uses}`;
    btnEvt.innerHTML = `${kindName}<small>${sub}</small>`;
    btnEvt.disabled = morphing || me.event_uses === 0 || cdLeft > 0 || me.event_pending !== null;
  } else {
    btnEvt.style.display = 'none';
  }
}

function eventNameFor(age: number, branch: 'A' | 'B'): string {
  const map: Record<string, keyof typeof EVENT_NAMES> = {
    '2A': 'Shell', '2B': 'Haste', '3A': 'SpikeStorm', '3B': 'Parasite', '4A': 'AcidCloud', '4B': 'SpawnBurst',
  };
  const k = map[`${age}${branch}`];
  return k ? EVENT_NAMES[k] : 'Olay';
}

function showResult(s: SimSnap) {
  over = true;
  audio.setState(s.players[0].age, false, false); // müzik durur
  const title = $('overlay-title');
  const sub = $('overlay-sub');
  $('board').classList.add('hidden');
  if (s.result === 'Draw') {
    title.textContent = 'BERABERE';
    sub.textContent = 'İki yuva da aynı anda düştü.';
  } else if (typeof s.result === 'object' && 'Win' in s.result) {
    const won = s.result.Win === 0;
    audio.result(won);
    title.textContent = won ? 'KAZANDIN!' : 'KAYBETTİN';
    title.style.color = won ? '#35e0b0' : '#ff5c5c';
    let text = `${fmtTime(s.tick)} · ${AGE_NAMES[s.players[0].age]} çağındaydın · rakip: ${opponentLabel}`;
    // GDD 9: sadece kazanılmış maçlar hayalet havuzuna girer
    if (won && mode === 'bot' && !isDaily && recording.length > 0) {
      try {
        const rec: GhostRec = { inputs: recording, diff: difficulty, seed: matchSeed, date: new Date().toISOString() };
        localStorage.setItem('eraclash-ghost', JSON.stringify(rec));
        text += ' · 👻 hayalet kaydedildi';
      } catch { /* depolama yoksa sessizce geç */ }
      if (serverOk) void uploadGhost();
    }
    if (won && isDaily && serverOk) void submitDailyScore();
    if (won) {
      const opened = unlockNextOrgan();
      if (opened) text += ` · 🧬 yeni organ: ${ORGAN_INFO[opened].name}`;
    }
    sub.textContent = text;
  }
  $('market-panel').classList.add('hidden');
  $('overlay').classList.remove('hidden');
}

/** Galibiyet kaydını havuza gönder — sunucu maçı yeniden oynatıp doğrular. */
async function uploadGhost() {
  try {
    await fetch(`${API}/api/ghost`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: playerName, diff: difficulty, seed: matchSeed, inputs: recording }),
      signal: AbortSignal.timeout(4000),
    });
  } catch { /* sunucu yoksa sorun değil */ }
}

async function submitDailyScore() {
  const board = $('board');
  try {
    const r = await fetch(`${API}/api/daily/score`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: playerName, inputs: recording }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return;
    const ack = (await r.json()) as { ticks: number; rank: number; board: ScoreRow[] };
    const rows = ack.board
      .slice(0, 8)
      .map((row, i) => {
        const me = row.name === playerName && row.ticks === ack.ticks;
        return `<div class="row${me ? ' me' : ''}"><span>${i + 1}. ${row.name}</span><span>${fmtTime(row.ticks)}</span></div>`;
      })
      .join('');
    board.innerHTML = `<div class="head">GÜNÜN SKOR TABLOSU · sıran: ${ack.rank}</div>${rows}`;
    board.classList.remove('hidden');
  } catch { /* sunucu yoksa tablo da yok */ }
}

/** Duvar saatine yetiş. Hem rAF hem setInterval çağırır; arka planda rAF
 *  tamamen dursa bile interval (kısılmış haliyle ~1 sn'de bir) açığı kapatır. */
function catchUp() {
  const g = game;
  if (!g || !snap || over) return;
  // sekme görünmüyorken vs-AI maçı duraklar: oyuncu göremeden bot kazanmasın
  if (document.hidden) {
    simClock = performance.now();
    return;
  }
  const now = performance.now();
  let s: SimSnap = snap;
  let steps = 0;
  while (now - simClock >= TICK_MS && steps < 100) {
    simClock += TICK_MS;
    steps += 1;
    for (const c of pending) recording.push([localTick, c]);
    if (mode === 'bot') {
      g.tick(JSON.stringify(pending));
    } else {
      // hayalet: rakibin kayıtlı inputları bu tick'e denk gelenler
      const cmds: [number, Cmd][] = pending.map((c) => [0, c]);
      while (ghostCursor < ghostInputs.length && ghostInputs[ghostCursor][0] === localTick) {
        cmds.push([1, ghostInputs[ghostCursor][1]]);
        ghostCursor++;
      }
      g.tick_raw(JSON.stringify(cmds));
    }
    pending = [];
    localTick++;
    s = JSON.parse(g.snapshot()) as SimSnap;
    snap = s;
    renderer.consumeFx(s.fx);
    audio.consumeFx(s.fx);
    if (s.result !== 'Ongoing') {
      showResult(s);
      return;
    }
  }
  if (now - simClock >= TICK_MS) simClock = now; // yetişemedik: borcu sil
  audio.setState(s.players[0].age, s.tick >= SUDDEN_DEATH_TICK, true);
  updateHud(s); // rAF kısılsa da HUD tick ile güncel kalsın
  // rAF susmuşsa (örtülü pencere) canvas'ı elle çiz
  if (performance.now() - last > 250) {
    renderer.draw(s, 0.1);
    renderer.renderNow();
  }
}

function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = Math.min(200, now - last);
  last = now;
  catchUp();
  if (snap) {
    updateHud(snap);
    renderer.draw(snap, dt / 1000);
  }
}

(async () => {
  await init();
  await renderer.init($('stage'));
  setInterval(catchUp, 100);
  requestAnimationFrame(loop);
})();
