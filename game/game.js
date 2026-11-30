// Ember Clash — the match itself: input, the round state machine, the HUD,
// particles, ember bolts, the screenshot demo driver and the main loop.
// One file, one job: run the fight that fighters.js and arena.js describe.

import { SoundBank } from './audio.js';
import { Fighter, MOVES, SPECIAL_COST } from './fighters.js';
import { drawArena, GROUND_Y, VIEW_W, VIEW_H } from './arena.js';
import { drawFighter } from './fighters.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const SCENE = params.get('scene') || params.get('shot') || '';
const SEED = parseInt(params.get('seed') || '7', 10);

// A tiny seeded generator, so a screenshot run with ?seed=7 always draws the
// same sparks, dust and shake. Real play seeds from the same default.
let seedState = (SEED >>> 0) || 1;
function rng() {
  seedState |= 0;
  seedState = (seedState + 0x6d2b79f5) | 0;
  let z = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
  z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
  return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
}

const sounds = new SoundBank();

const kira = new Fighter({
  name: 'KIRA', color: '#d9382b', trim: '#ffb347',
  skin: '#f2c19b', hair: '#5a130c', style: 'band',
});
const bram = new Fighter({
  name: 'BRAM', color: '#1f6fb2', trim: '#7fd4ff',
  skin: '#e8b98d', hair: '#0e2a44', style: 'knot',
});

const game = {
  phase: 'title', // title | intro | fight | ko | matchEnd
  round: 1,
  timer: 3600, // frames left in the round (60 seconds)
  hitstop: 0,
  shake: 0,
  shakeX: 0,
  shakeY: 0,
  frame: 0,
  koTimer: 0,
  introTimer: 0,
  koReason: '',
  winner: null,
  frozen: false,
  particles: [],
  bolts: [],
  demo: null,
};

kira.lagHp = 100;
bram.lagHp = 100;

// ---------------------------------------------------------------- input ---

const keys = new Set();
const DEMO_SCENES = ['fight', 'hit', 'ko', 'title', 'start', 'play', 'end'];

window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  sounds.unlock();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Enter' || e.code === 'Space') {
    if (game.phase === 'title' || game.phase === 'matchEnd') startMatch();
  }
  if (e.code === 'KeyR' && game.phase !== 'title') startMatch();
  if (e.code === 'KeyM') sounds.muted = !sounds.muted;
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('pointerdown', () => sounds.unlock());

function intentFor(player) {
  if (game.demo) return demoIntent(game.frame, player);
  if (player === 1) {
    return {
      left: keys.has('KeyA'),
      right: keys.has('KeyD'),
      jump: keys.has('KeyW'),
      block: keys.has('KeyS'),
      punch: keys.has('KeyF'),
      kick: keys.has('KeyG'),
      special: keys.has('KeyH'),
    };
  }
  return {
    left: keys.has('ArrowLeft'),
    right: keys.has('ArrowRight'),
    jump: keys.has('ArrowUp'),
    block: keys.has('ArrowDown'),
    punch: keys.has('Comma'),
    kick: keys.has('Period'),
    special: keys.has('Slash'),
  };
}

// ------------------------------------------------------- demo (screenshots) ---

// Scripted inputs, one segment per stretch of frames. The demo plays the
// real game with the real rules and freezes on a chosen frame, so every
// screenshot is a genuine render of a state the game itself reached.
const DEMOS = {
  title: { freeze: 90, segments: [] },
  start: { freeze: 90, segments: [] },
  fight: {
    freeze: 124,
    segments: [
      { from: 0, to: 48, p1: { right: true }, p2: { left: true } },
      { from: 49, to: 56, p1: { punch: true } },
      { from: 58, to: 70, p2: { block: true } },
      { from: 71, to: 78, p2: { kick: true } },
      { from: 101, to: 110, p1: { kick: true } },
    ],
  },
  play: {
    freeze: 124,
    segments: [
      { from: 0, to: 48, p1: { right: true }, p2: { left: true } },
      { from: 49, to: 56, p1: { punch: true } },
      { from: 58, to: 70, p2: { block: true } },
      { from: 71, to: 78, p2: { kick: true } },
      { from: 101, to: 110, p1: { kick: true } },
    ],
  },
  hit: {
    freeze: 97,
    segments: [
      { from: 0, to: 85, p1: { right: true } },
      { from: 86, to: 93, p1: { punch: true } },
    ],
  },
  ko: {
    freeze: 168,
    segments: [
      { from: 0, to: 92, p1: { right: true } },
      { from: 93, to: 100, p1: { punch: true } },
      { from: 119, to: 126, p1: { punch: true } },
      { from: 145, to: 152, p1: { punch: true } },
    ],
  },
  end: {
    freeze: 168,
    segments: [
      { from: 0, to: 92, p1: { right: true } },
      { from: 93, to: 100, p1: { punch: true } },
      { from: 119, to: 126, p1: { punch: true } },
      { from: 145, to: 152, p1: { punch: true } },
    ],
  },
};

function demoIntent(frame, player) {
  const out = {
    left: false, right: false, jump: false,
    block: false, punch: false, kick: false, special: false,
  };
  if (!game.demo) return out;
  for (const seg of game.demo.segments) {
    if (frame < seg.from || frame > seg.to) continue;
    Object.assign(out, player === 1 ? seg.p1 || {} : seg.p2 || {});
  }
  return out;
}

// ------------------------------------------------------------- particles ---

function spawnSparks(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const sp = 2 + rng() * 5;
    game.particles.push({
      kind: 'spark', x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1,
      life: 12 + Math.floor(rng() * 8), maxLife: 20, color, size: 2,
    });
  }
}

function spawnDust(x, y) {
  for (let i = 0; i < 5; i++) {
    game.particles.push({
      kind: 'dust', x: x + (rng() * 30 - 15), y: y - rng() * 4,
      vx: rng() * 2 - 1, vy: -0.4 - rng() * 0.6,
      life: 16 + Math.floor(rng() * 8), maxLife: 24, color: '#b8a88e', size: 3 + rng() * 3,
    });
  }
}

function updateParticles() {
  for (const p of game.particles) {
    p.x += p.vx;
    p.y += p.vy;
    if (p.kind === 'spark') p.vy += 0.15;
    else p.vy -= 0.02;
    p.life--;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

function drawParticles() {
  for (const p of game.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'spark') {
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = a;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 2, p.y - p.vy * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = a * 0.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// -------------------------------------------------------------- projectiles ---

function spawnBolt(owner) {
  const color = owner === kira ? '#ff8a3e' : '#7fd4ff';
  game.bolts.push({
    x: owner.x + owner.facing * 44,
    y: owner.y - 88,
    vx: owner.facing * 7,
    owner,
    color,
  });
  sounds.fireball();
}

function updateBolts(world) {
  for (const b of game.bolts) {
    b.x += b.vx;
    if (game.frame % 2 === 0) {
      game.particles.push({
        kind: 'dust', x: b.x, y: b.y, vx: 0, vy: 0,
        life: 8, maxLife: 8, color: b.color, size: 4,
      });
    }
    const foe = b.owner === kira ? bram : kira;
    const bb = foe.bodyBox;
    if (b.x > bb.x - 6 && b.x < bb.x + bb.w + 6 && b.y > bb.y && b.y < bb.y + bb.h) {
      foe.takeBolt(MOVES.special.damage, b.x, world);
      b.dead = true;
    }
    if (b.x < 16 || b.x > VIEW_W - 16) b.dead = true;
  }
  game.bolts = game.bolts.filter((b) => !b.dead);
}

function drawBolts() {
  for (const b of game.bolts) {
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ------------------------------------------------------------ round control ---

function startMatch() {
  sounds.start();
  game.round = 1;
  kira.roundWins = 0;
  bram.roundWins = 0;
  game.winner = null;
  game.particles = [];
  game.bolts = [];
  startRound();
}

function startRound() {
  kira.reset(300, 1);
  bram.reset(660, -1);
  kira.lagHp = 100;
  bram.lagHp = 100;
  game.timer = 3600;
  game.bolts = [];
  game.hitstop = 0;
  game.shake = 0;
  game.shakeX = 0;
  game.shakeY = 0;
  game.phase = 'intro';
  game.introTimer = 100;
  game.koReason = '';
}

// The shared hooks fighters call back into: sparks, dust, shake, hitstop,
// bolt spawning and the sound bank.
function makeWorld() {
  return {
    sparks: spawnSparks,
    dust: spawnDust,
    sounds,
    shake: (n) => { game.shake = Math.max(game.shake, n); },
    hitstop: (n) => { game.hitstop = Math.max(game.hitstop, n); },
    spawnBolt,
  };
}

function resolveRound(winner, reason) {
  game.phase = 'ko';
  game.koTimer = 130;
  game.koReason = reason;
  game.winner = winner;
  winner.roundWins++;
  sounds.ko();
  game.shake = 8;
  // Only a knockout lays the loser flat; a timeout leaves both standing.
  if (reason === 'KO') {
    if (winner === kira) bram.state = 'ko';
    else kira.state = 'ko';
  }
}

function endRound() {
  if (game.winner.roundWins >= 2) {
    game.phase = 'matchEnd';
    game.winner.state = 'win';
    sounds.win();
  } else {
    game.round++;
    startRound();
  }
}

// ------------------------------------------------------------------- tick ---

function tick() {
  game.frame++;
  const world = makeWorld();

  // Hitstop freezes the fighters (and the clock) for a beat; sparks keep
  // flying so the hit still reads as a burst.
  if (game.hitstop > 0) {
    game.hitstop--;
    updateParticles();
    return;
  }

  // Screen shake decays and is sampled here, so a frozen frame is stable.
  if (game.shake > 0.3) {
    game.shakeX = (rng() * 2 - 1) * game.shake;
    game.shakeY = (rng() * 2 - 1) * game.shake * 0.6;
    game.shake *= 0.85;
  } else {
    game.shakeX = 0;
    game.shakeY = 0;
    game.shake = 0;
  }

  // The red lag bar chases the real health bar.
  for (const f of [kira, bram]) f.lagHp += (f.hp - f.lagHp) * 0.06;

  if (game.phase === 'intro') {
    game.introTimer--;
    if (game.introTimer === 50) sounds.bell();
    if (game.introTimer <= 0) game.phase = 'fight';
  } else if (game.phase === 'fight') {
    game.timer--;
    kira.update(intentFor(1), bram, world);
    bram.update(intentFor(2), kira, world);
    separateFighters();
    updateBolts(world);
    updateParticles();
    if (kira.hp <= 0 || bram.hp <= 0) {
      resolveRound(kira.hp > 0 ? kira : bram, 'KO');
    } else if (game.timer <= 0) {
      if (kira.hp !== bram.hp) {
        resolveRound(kira.hp > bram.hp ? kira : bram, 'TIME');
      } else {
        // A drawn round is replayed, no win either way.
        startRound();
      }
    }
  } else if (game.phase === 'ko') {
    updateParticles();
    game.koTimer--;
    if (game.koTimer <= 0) endRound();
  } else {
    // Title and match-end: the stage idles, embers drift.
    updateParticles();
  }

  // A demo scene freezes on its chosen frame for the screenshot.
  if (game.demo && game.frame >= game.demo.freeze) game.frozen = true;
}

// Bodies may not pass through each other.
function separateFighters() {
  if (kira.state === 'ko' || bram.state === 'ko') return;
  const gap = bram.x - kira.x;
  if (Math.abs(gap) < 44) {
    const push = (44 - Math.abs(gap)) / 2;
    const dir = gap >= 0 ? 1 : -1;
    kira.x = Math.max(40, kira.x - push * dir);
    bram.x = Math.min(920, bram.x + push * dir);
  }
}

// ----------------------------------------------------------------- render ---

function drawHealthBar(x, y, w, fighter, mirror) {
  const h = 22;
  ctx.fillStyle = 'rgba(8, 4, 12, 0.8)';
  ctx.fillRect(x, y, w, h);
  const frac = Math.max(0, fighter.hp / 100);
  const lagFrac = Math.max(0, fighter.lagHp / 100);
  const lagX = mirror ? x + w * (1 - lagFrac) : x;
  const lagW = w * lagFrac;
  ctx.fillStyle = '#c22a1e';
  ctx.fillRect(lagX, y, lagW, h);
  const barW = w * frac;
  const barX = mirror ? x + w - barW : x;
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  if (mirror) {
    grad.addColorStop(0, '#3fa7ff');
    grad.addColorStop(1, '#7fd4ff');
  } else {
    grad.addColorStop(0, '#ff5a2e');
    grad.addColorStop(1, '#ffc23e');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(barX, y, barW, h);
  ctx.strokeStyle = '#f5e6c8';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  // Round pips below the bar.
  for (let i = 0; i < 2; i++) {
    const px = mirror ? x + w - 14 - i * 22 : x + 14 + i * 22;
    ctx.beginPath();
    ctx.arc(px, y + h + 12, 7, 0, Math.PI * 2);
    ctx.fillStyle = fighter.roundWins > i ? '#ffd23e' : 'rgba(8, 4, 12, 0.8)';
    ctx.fill();
    ctx.strokeStyle = '#f5e6c8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // Ember meter: a thin gold bar; full means the bolt is ready.
  const eY = y + h + 26;
  ctx.fillStyle = 'rgba(8, 4, 12, 0.8)';
  ctx.fillRect(x, eY, w, 6);
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(mirror ? x + w - w * (fighter.energy / 100) : x, eY, w * (fighter.energy / 100), 6);
  if (fighter.energy >= SPECIAL_COST) {
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = mirror ? 'right' : 'left';
    ctx.fillText('BOLT READY', mirror ? x + w : x, eY + 18);
  }
}

function banner(text, sub) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 72px "Arial Black", "Trebuchet MS", sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(10, 4, 16, 0.9)';
  ctx.strokeText(text, VIEW_W / 2, 240);
  ctx.fillStyle = '#ffd23e';
  ctx.fillText(text, VIEW_W / 2, 240);
  if (sub) {
    ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeText(sub, VIEW_W / 2, 288);
    ctx.fillStyle = '#fff3d0';
    ctx.fillText(sub, VIEW_W / 2, 288);
  }
  ctx.restore();
}

function render() {
  ctx.save();
  ctx.translate(game.shakeX, game.shakeY);
  drawArena(ctx, game.frame);
  drawBolts();
  drawFighter(ctx, kira, game.frame);
  drawFighter(ctx, bram, game.frame);
  drawParticles();
  ctx.restore();

  // HUD: names, health, timer.
  ctx.save();
  ctx.textAlign = 'left';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#ffd9a0';
  ctx.fillText('P1 · KIRA', 24, 18);
  ctx.textAlign = 'right';
  ctx.fillText('BRAM · P2', VIEW_W - 24, 18);
  drawHealthBar(24, 26, 400, kira, false);
  drawHealthBar(VIEW_W - 424, 26, 400, bram, true);
  ctx.fillStyle = 'rgba(8, 4, 12, 0.85)';
  ctx.beginPath();
  ctx.arc(VIEW_W / 2, 40, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f5e6c8';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff3d0';
  ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.max(0, Math.ceil(game.timer / 60))), VIEW_W / 2, 49);
  ctx.restore();

  if (game.phase === 'title') {
    ctx.fillStyle = 'rgba(12, 6, 22, 0.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.save();
    ctx.textAlign = 'center';
    const grad = ctx.createLinearGradient(0, 130, 0, 230);
    grad.addColorStop(0, '#ffd23e');
    grad.addColorStop(1, '#ff5a2e');
    ctx.fillStyle = grad;
    ctx.font = '900 88px "Arial Black", "Trebuchet MS", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(10, 4, 16, 0.9)';
    ctx.strokeText('EMBER CLASH', VIEW_W / 2, 210);
    ctx.fillText('EMBER CLASH', VIEW_W / 2, 210);
    ctx.fillStyle = '#fff3d0';
    ctx.font = 'bold 24px "Trebuchet MS", sans-serif';
    ctx.fillText('A TWO-PLAYER DUEL AT DUSK', VIEW_W / 2, 252);
    ctx.font = '16px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#e8dcc8';
    ctx.fillText('P1 Kira — A/D move · W jump · S block · F punch · G kick · H ember bolt', VIEW_W / 2, 316);
    ctx.fillText('P2 Bram — Arrows move · jump · block · , punch · . kick · / ember bolt', VIEW_W / 2, 342);
    ctx.fillText('First to 2 rounds wins the duel. Land hits to charge your ember bolt.', VIEW_W / 2, 368);
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(game.frame * 0.06);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
    ctx.fillText('PRESS ENTER TO FIGHT', VIEW_W / 2, 432);
    ctx.restore();
  } else if (game.phase === 'intro') {
    banner(game.introTimer > 50 ? `ROUND ${game.round}` : 'FIGHT!');
  } else if (game.phase === 'ko') {
    banner(game.koReason === 'TIME' ? 'TIME UP!' : 'K.O.!', `${game.winner.name} TAKES ROUND ${game.round}`);
  } else if (game.phase === 'matchEnd') {
    ctx.fillStyle = 'rgba(12, 6, 22, 0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    banner(`${game.winner.name} WINS!`, 'PRESS R FOR A REMATCH');
  }
}

// ------------------------------------------------------------------- loop ---

let last = performance.now();
let acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  acc += (now - last) / (1000 / 60);
  last = now;
  let steps = 0;
  while (acc >= 1 && steps < 4) {
    if (!game.frozen) tick();
    acc -= 1;
    steps++;
  }
  if (acc > 4) acc = 0;
  render();
}

// A snapshot for automated play-testing: phase, health, round wins and the
// fighters' positions, nothing more.
window.__fight = () => ({
  phase: game.phase,
  round: game.round,
  p1hp: kira.hp,
  p2hp: bram.hp,
  p1wins: kira.roundWins,
  p2wins: bram.roundWins,
  p1x: Math.round(kira.x),
  p2x: Math.round(bram.x),
  winner: game.winner ? game.winner.name : null,
  frozen: game.frozen,
  frame: game.frame,
});

// A demo scene starts the match at once, skipping the title and the intro,
// so the scripted frames land on the fight itself.
if (SCENE && DEMOS[SCENE]) {
  game.demo = DEMOS[SCENE];
  if (SCENE === 'ko' || SCENE === 'end') {
    startMatch();
    game.phase = 'fight';
    bram.hp = 14;
    bram.lagHp = 14;
  } else if (SCENE === 'title' || SCENE === 'start') {
    // On the title screen the fighters stand wide apart, leaving the
    // centre of the stage clear for the title text.
    kira.reset(200, 1);
    bram.reset(760, -1);
  } else {
    startMatch();
    game.phase = 'fight';
  }
} else {
  kira.reset(300, 1);
  bram.reset(660, -1);
}

requestAnimationFrame(frame);
