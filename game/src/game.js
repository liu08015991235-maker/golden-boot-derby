// GOLDEN BOOT DERBY — a floodlit 7-a-side soccer game.
// Pick a club, pick a tactic, win the derby. Quick Match, a three-round
// Cup Run and a Penalty Shootout, all in plain canvas with synthesized
// sound. No libraries, no network, no build step.

import { CLUBS, FORMATION, TACTICS, DIFFICULTIES, LENGTHS, MODES, WEATHERS, COMMENTARY, AD_BOARDS, pick } from './teams.js';
import { DerbyAudio } from './audio.js';

const W = 1280;
const H = 720;
const PITCH = { x: 92, y: 104, w: 1096, h: 504 };
PITCH.right = PITCH.x + PITCH.w;
PITCH.bottom = PITCH.y + PITCH.h;
PITCH.cx = PITCH.x + PITCH.w / 2;
PITCH.cy = PITCH.y + PITCH.h / 2;
const GOAL_HALF = 58; // half the goal mouth, in pitch pixels
const GOAL_DEPTH = 30;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new DerbyAudio();
const params = new URLSearchParams(location.search);

// Seeded randomness for staged screenshots; normal play reseeds from time.
let seed = Number(params.get('seed') || (Date.now() % 100000));
function rng() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rand = (a, b) => a + rng() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
function lerp(a, b, t) { return a + (b - a) * t; }

// ---------------------------------------------------------------- state

const S = {
  screen: 'menu', // menu | match | goal | restart | halftime | fulltime | shootout
  paused: false,
  time: 0,
  shotMode: params.get('shot') || null,
  demo: params.has('demo'),
  menu: { club: 0, opp: 3, tactic: 1, diff: 1, len: 1, mode: 1, weather: 0 },
  cup: { round: 0, alive: false, results: [] },
  match: null,
  pens: null,
  buttons: [],
  particles: [],
  rain: [],
  message: '',
  messageTimer: 0,
};

const keys = new Set();
const mouse = { x: W / 2, y: H / 2, down: false, rightDown: false };

function commentaryPool(kind) { return pick(COMMENTARY[kind], rng); }

function addCommentary(text) {
  const m = S.match;
  if (!m) return;
  m.commentary.unshift({ minute: displayMinute(), text });
  m.commentary = m.commentary.slice(0, 3);
}

function displayMinute() {
  const m = S.match;
  if (!m) return 0;
  return Math.min(90, Math.floor((m.elapsed / m.duration) * 90));
}
function clockText() {
  const m = S.match;
  if (!m) return "0'";
  const total = Math.min(90 * 60, (m.elapsed / m.duration) * 90 * 60);
  const mm = Math.floor(total / 60);
  const ss = Math.floor(total % 60);
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- teams

function makeTeam(club, tactic) {
  return {
    club,
    tactic,
    score: 0,
    players: FORMATION.map((slot, i) => ({
      team: null, // filled in by setupMatch
      role: slot.role,
      number: slot.number,
      home: slot.home,
      name: club.players[i],
      skin: club.skins[i],
      hair: club.hairs[i],
      x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0,
      facing: 0, anim: rng() * 6, stamina: 1,
      speedBase: (slot.role === 'GK' ? 150 : 168 + (club.pace - 75) * 1.5 + rand(-7, 7)),
      decideAt: 0, diveY: null, diveTimer: 0, celebrate: 0,
    })),
    stats: { shots: 0, onTarget: 0, passes: 0, passesDone: 0, tackles: 0, fouls: 0, corners: 0, saves: 0, possession: 0 },
  };
}

function attackDir(teamIdx) {
  // Team 0 attacks right in the first half; sides swap after half-time.
  const base = teamIdx === 0 ? 1 : -1;
  return S.match && S.match.half === 2 ? -base : base;
}
function ownGoalX(teamIdx) {
  return attackDir(teamIdx) === 1 ? PITCH.x : PITCH.right;
}
function targetGoalX(teamIdx) {
  return attackDir(teamIdx) === 1 ? PITCH.right : PITCH.x;
}

function formationSpot(player) {
  const m = S.match;
  const team = m.teams[player.team];
  const dir = attackDir(player.team);
  const ballShift = clamp((m.ball.x - PITCH.cx) / PITCH.w, -0.5, 0.5);
  let fx = player.home[0] + team.tactic.line + ballShift * 0.22 * dir;
  // The whole shape leans toward the ball side, more when defending.
  const defending = m.ball.owner && m.ball.owner.team !== player.team;
  fx += defending ? -0.04 : 0.05;
  fx = clamp(fx, 0.03, 0.97);
  const fy = 0.5 + (player.home[1] - 0.5) * team.tactic.width
    + clamp((m.ball.y - PITCH.cy) / PITCH.h, -0.5, 0.5) * 0.14;
  const x = dir === 1 ? PITCH.x + fx * PITCH.w : PITCH.right - fx * PITCH.w;
  return { x, y: PITCH.y + clamp(fy, 0.05, 0.95) * PITCH.h };
}

function placeAtFormation() {
  for (const team of S.match.teams) {
    for (const p of team.players) {
      const spot = formationSpot(p);
      p.x = spot.x; p.y = spot.y; p.vx = 0; p.vy = 0;
      p.facing = attackDir(p.team) === 1 ? 0 : Math.PI;
    }
  }
}

function setupMatch() {
  const menu = S.menu;
  const yourClub = CLUBS[menu.club];
  let oppClub = CLUBS[menu.opp];
  if (MODES[menu.mode].id === 'cup' && S.cup.round > 0) {
    // Later cup rounds draw a fresh opponent from the other clubs.
    const others = CLUBS.filter((c) => c.id !== yourClub.id && c.id !== oppClub.id);
    oppClub = others[(menu.club + S.cup.round * 2) % others.length];
  }
  if (oppClub.id === yourClub.id) oppClub = CLUBS[(menu.club + 1) % CLUBS.length];
  const oppTactic = TACTICS[Math.floor(rng() * TACTICS.length)];
  const teams = [makeTeam(yourClub, TACTICS[menu.tactic]), makeTeam(oppClub, oppTactic)];
  teams.forEach((team, ti) => team.players.forEach((p) => { p.team = ti; }));
  S.match = {
    teams,
    ball: { x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0, owner: null, lastTouch: null, shotBy: null, passFrom: null, passTarget: null, assistFrom: null, trail: [] },
    elapsed: 0,
    duration: LENGTHS[menu.len].seconds,
    half: 1,
    diff: DIFFICULTIES[menu.diff],
    weather: WEATHERS[menu.weather],
    mode: MODES[menu.mode],
    commentary: [],
    scorers: [],
    selected: null,
    charge: 0,
    charging: false,
    banner: '',
    bannerSub: '',
    stateTimer: 0,
    restart: null,
    lastGoalTeam: null,
    kickoffTeam: 0,
    freeze: false,
  };
  S.particles = [];
  resetKickoff(0);
  addCommentary(commentaryPool('kickoff'));
  addCommentary(`${yourClub.name} in ${yourClub.primary === '#e8541e' ? 'ember orange' : 'their colours'} `
    + `against ${oppClub.name}. ${WEATHERS[menu.weather].name} over ${yourClub.city}.`);
}

function resetKickoff(teamIdx) {
  const m = S.match;
  m.ball.x = PITCH.cx; m.ball.y = PITCH.cy;
  m.ball.vx = 0; m.ball.vy = 0; m.ball.shotBy = null; m.ball.passFrom = null;
  placeAtFormation();
  const taker = m.teams[teamIdx].players[5];
  taker.x = PITCH.cx - attackDir(teamIdx) * 14;
  taker.y = PITCH.cy;
  m.ball.owner = taker;
  m.ball.lastTouch = taker;
  m.selected = teamIdx === 0 ? taker : nearestOutfielder(0, m.ball);
  m.kickoffTeam = teamIdx;
}

function nearestOutfielder(teamIdx, point, exclude = null) {
  let best = null; let bestD = Infinity;
  for (const p of S.match.teams[teamIdx].players) {
    if (p.role === 'GK' || p === exclude) continue;
    const d = dist(p, point);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}
function nearestPlayer(teamIdx, point) {
  let best = null; let bestD = Infinity;
  for (const p of S.match.teams[teamIdx].players) {
    const d = dist(p, point);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// ---------------------------------------------------------------- actions

function doPass(player, aimPoint, through = false) {
  const m = S.match;
  if (m.ball.owner !== player) return;
  // Choose the teammate best aligned with the aim direction.
  const aimAngle = Math.atan2(aimPoint.y - player.y, aimPoint.x - player.x);
  let target = null; let bestScore = -Infinity;
  for (const mate of m.teams[player.team].players) {
    if (mate === player) continue;
    const d = dist(player, mate);
    if (d < 30) continue;
    let diff = Math.abs(Math.atan2(mate.y - player.y, mate.x - player.x) - aimAngle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    const score = Math.cos(diff) * 2 - d / 900 + (mate.role === 'GK' ? -0.7 : 0);
    if (score > bestScore) { bestScore = score; target = mate; }
  }
  if (!target) return;
  const lead = through ? 0.55 : 0.28;
  const tx = target.x + target.vx * lead + (through ? attackDir(player.team) * 46 : 0);
  const ty = target.y + target.vy * lead;
  const d = Math.hypot(tx - player.x, ty - player.y);
  const speed = clamp(300 + d * 0.85, 330, 620) * (through ? 1.12 : 1);
  const a = Math.atan2(ty - player.y, tx - player.x);
  m.ball.owner = null;
  m.ball.x = player.x + Math.cos(a) * 18;
  m.ball.y = player.y + Math.sin(a) * 18;
  m.ball.vx = Math.cos(a) * speed;
  m.ball.vy = Math.sin(a) * speed;
  m.ball.passFrom = player;
  m.ball.passTarget = target;
  m.ball.shotBy = null;
  m.ball.lastTouch = player;
  m.teams[player.team].stats.passes += 1;
  player.facing = a;
  if (player.team === 0) audio.pass();
  if (rng() < 0.16) addCommentary(commentaryPool('pass'));
}

function doShoot(player, aimPoint, power01) {
  const m = S.match;
  if (m.ball.owner !== player) return;
  const club = m.teams[player.team].club;
  const spread = (1 - club.shoot / 130) * (0.5 + power01 * 0.9);
  const a = Math.atan2(aimPoint.y - player.y, aimPoint.x - player.x) + rand(-spread, spread) * 0.09;
  const speed = 560 + power01 * 460;
  m.ball.owner = null;
  m.ball.x = player.x + Math.cos(a) * 18;
  m.ball.y = player.y + Math.sin(a) * 18;
  m.ball.vx = Math.cos(a) * speed;
  m.ball.vy = Math.sin(a) * speed;
  m.ball.shotBy = player;
  m.ball.passFrom = null;
  m.ball.passTarget = null;
  m.ball.lastTouch = player;
  m.teams[player.team].stats.shots += 1;
  player.facing = a;
  audio.kick(0.45 + power01 * 0.55);
  addCommentary(`${player.name} ${commentaryPool('shot').replace(/^He /, '').replace(/^That was /, 'that was ')}`);
  // The defending keeper reacts to a shot heading at their goal.
  const gk = m.teams[1 - player.team].players[0];
  const goalX = targetGoalX(player.team);
  if (Math.sign(m.ball.vx) === Math.sign(goalX - player.x)) {
    const t = Math.abs((goalX - m.ball.x) / (m.ball.vx || 1));
    const predictedY = m.ball.y + m.ball.vy * t;
    if (Math.abs(predictedY - PITCH.cy) < GOAL_HALF + 70) {
      const keeperSkill = player.team === 0 ? m.diff.keeper : 0.88;
      gk.diveY = clamp(predictedY + rand(-1, 1) * 46 * (1.15 - keeperSkill), PITCH.cy - GOAL_HALF, PITCH.cy + GOAL_HALF);
      gk.diveTimer = 0.75;
    }
  }
}

function doTackle(player) {
  const m = S.match;
  const owner = m.ball.owner;
  if (!owner || owner.team === player.team) return;
  const d = dist(player, owner);
  if (d > 52) {
    // A lunge that closes a little ground even when it misses.
    const a = angleTo(player, owner);
    player.vx += Math.cos(a) * 130;
    player.vy += Math.sin(a) * 130;
    return;
  }
  const club = m.teams[player.team].club;
  const fromBehind = Math.cos(angleTo(owner, player) - owner.facing) < -0.35;
  const winChance = clamp(0.42 + (club.defend - 75) * 0.008 + (player.stamina - 0.5) * 0.15, 0.25, 0.78);
  audio.tackle();
  if (rng() < winChance) {
    m.ball.owner = player;
    m.ball.lastTouch = player;
    m.ball.shotBy = null;
    m.ball.assistFrom = null;
    m.teams[player.team].stats.tackles += 1;
    if (player.team === 0) m.selected = player;
    owner.stamina = clamp(owner.stamina - 0.05, 0, 1);
    addCommentary(`${player.name} wins it! ${commentaryPool('tackle')}`);
  } else if (rng() < (fromBehind ? 0.55 : 0.28)) {
    awardFoul(player, owner);
  } else {
    player.stamina = clamp(player.stamina - 0.08, 0, 1);
    addCommentary(`${owner.name} rides the challenge and keeps going.`);
  }
}

function awardFoul(offender, victim) {
  const m = S.match;
  m.teams[offender.team].stats.fouls += 1;
  audio.whistle(1);
  addCommentary(`Foul by ${offender.name} on ${victim.name}. ${commentaryPool('foul')}`);
  startRestart('FREE KICK', victim.team, clamp(m.ball.x, PITCH.x + 30, PITCH.right - 30),
    clamp(m.ball.y, PITCH.y + 30, PITCH.bottom - 30));
}

function startRestart(kind, teamIdx, x, y) {
  const m = S.match;
  S.screen = 'restart';
  m.stateTimer = 1.35;
  m.restart = { kind, team: teamIdx, x, y };
  m.banner = kind;
  m.bannerSub = `${m.teams[teamIdx].club.name} ball`;
  m.ball.owner = null;
  m.ball.vx = 0; m.ball.vy = 0; m.ball.shotBy = null;
  m.ball.x = x; m.ball.y = y;
  // Opponents retreat a respectful distance.
  for (const p of m.teams[1 - teamIdx].players) {
    if (p.role === 'GK') continue;
    const d = dist(p, m.ball);
    if (d < 110) {
      const a = angleTo(m.ball, p);
      p.x = clamp(m.ball.x + Math.cos(a) * 115, PITCH.x + 14, PITCH.right - 14);
      p.y = clamp(m.ball.y + Math.sin(a) * 115, PITCH.y + 14, PITCH.bottom - 14);
    }
  }
}

function finishRestart() {
  const m = S.match;
  const r = m.restart;
  if (!r) { S.screen = 'match'; return; }
  const taker = r.kind === 'GOAL KICK'
    ? m.teams[r.team].players[0]
    : nearestOutfielder(r.team, r);
  taker.x = clamp(r.x - attackDir(r.team) * 16, PITCH.x + 12, PITCH.right - 12);
  taker.y = clamp(r.y, PITCH.y + 12, PITCH.bottom - 12);
  m.ball.x = r.x; m.ball.y = r.y;
  m.ball.owner = taker;
  m.ball.lastTouch = taker;
  if (r.team === 0) m.selected = taker;
  m.restart = null;
  S.screen = 'match';
  audio.whistle(1);
}

function goalScored(teamIdx, scorer) {
  const m = S.match;
  const team = m.teams[teamIdx];
  team.score += 1;
  team.stats.onTarget += 1;
  const assist = m.ball.assistFrom && m.ball.assistFrom.team === teamIdx && m.ball.assistFrom !== scorer
    ? m.ball.assistFrom.name : null;
  m.scorers.push({ team: teamIdx, name: scorer ? scorer.name : 'Own goal', minute: displayMinute(), assist });
  m.lastGoalTeam = teamIdx;
  S.screen = 'goal';
  m.stateTimer = 3.4;
  m.banner = 'GOAL!';
  m.bannerSub = `${scorer ? scorer.name : ''}${assist ? ` · assist ${assist}` : ''} · ${m.teams[0].club.short} ${m.teams[0].score}–${m.teams[1].score} ${m.teams[1].club.short}`;
  addCommentary(`${scorer ? scorer.name : 'Own goal'} scores for ${team.club.name}! ${commentaryPool('goal')}`);
  if (teamIdx === 0) audio.goal(); else { audio.groan(); audio.setCrowd(0.2, 0.15); }
  spawnConfetti(team.club.primary, team.club.secondary);
  for (const p of team.players) p.celebrate = 2.6;
}

// ---------------------------------------------------------------- AI

function movePlayer(p, target, dt, speedScale = 1) {
  const m = S.match;
  const d = dist(p, target);
  const maxSpeed = p.speedBase * speedScale * (0.72 + p.stamina * 0.38) * m.weather.playerGrip;
  let desiredX = 0; let desiredY = 0;
  if (d > 6) {
    const a = angleTo(p, target);
    const sp = Math.min(maxSpeed, d * 4.2);
    desiredX = Math.cos(a) * sp;
    desiredY = Math.sin(a) * sp;
    p.facing = a;
  }
  const blend = clamp(dt * 7, 0, 1);
  p.vx = lerp(p.vx, desiredX, blend);
  p.vy = lerp(p.vy, desiredY, blend);
  p.x = clamp(p.x + p.vx * dt, PITCH.x - 6, PITCH.right + 6);
  p.y = clamp(p.y + p.vy * dt, PITCH.y - 6, PITCH.bottom + 6);
  const speed = Math.hypot(p.vx, p.vy);
  p.anim += dt * (2 + speed * 0.055);
  const sprinting = speed > p.speedBase * 1.08;
  p.stamina = clamp(p.stamina + dt * (sprinting ? -0.055 : speed > 40 ? -0.008 : 0.03), 0.15, 1);
}

function aiCarrier(p, dt) {
  const m = S.match;
  const dir = attackDir(p.team);
  const goal = { x: targetGoalX(p.team), y: PITCH.cy + rand(-30, 30) };
  const distGoal = Math.abs(goal.x - p.x);
  const nearestOpp = nearestPlayer(1 - p.team, p);
  const pressure = nearestOpp ? dist(p, nearestOpp) : 999;
  if (S.time >= p.decideAt) {
    p.decideAt = S.time + rand(0.35, 0.8) / (p.team === 1 ? m.diff.aiReact : 1);
    const shootRange = p.role === 'FW' ? 285 : 215;
    if (distGoal < shootRange && Math.abs(p.y - PITCH.cy) < 195 && rng() < 0.58) {
      const aimY = PITCH.cy + rand(-GOAL_HALF + 8, GOAL_HALF - 8);
      const skill = p.team === 1 ? m.diff.aiShoot : 0.92;
      doShoot(p, { x: goal.x, y: aimY + rand(-1, 1) * 34 * (1.1 - skill) }, rand(0.45, 0.9));
      return;
    }
    if (pressure < 95 && rng() < 0.78) {
      // Pass toward a forward teammate, or recycle if none is open.
      const mates = m.teams[p.team].players.filter((q) => q !== p && q.role !== 'GK');
      mates.sort((a, b) => (b.x * dir) - (a.x * dir));
      const target = rng() < 0.7 ? mates[0] : mates[Math.floor(rng() * mates.length)];
      doPass(p, target, rng() < 0.3);
      return;
    }
    if (p.role === 'GK') {
      const mates = m.teams[p.team].players.filter((q) => q.role === 'MF' || q.role === 'FW');
      doPass(p, mates[Math.floor(rng() * mates.length)], false);
      return;
    }
  }
  // Dribble: toward goal, veering away from the nearest opponent.
  let tx = p.x + dir * 160;
  let ty = lerp(p.y, PITCH.cy, 0.25);
  if (nearestOpp && pressure < 130) {
    ty += (p.y < nearestOpp.y ? -1 : 1) * 90;
    tx -= dir * 30;
  }
  ty = clamp(ty, PITCH.y + 26, PITCH.bottom - 26);
  const speedScale = (p.team === 1 ? m.diff.aiSpeed : 0.97) * m.teams[p.team].tactic.tempo;
  movePlayer(p, { x: tx, y: ty }, dt, speedScale * 0.92);
}

function aiOffBall(p, dt) {
  const m = S.match;
  const owner = m.ball.owner;
  const speedScale = p.team === 1 ? m.diff.aiSpeed : 0.97;
  if (p.role === 'GK') {
    const gx = ownGoalX(p.team) + attackDir(p.team) * 26;
    let gy = PITCH.cy + clamp((m.ball.y - PITCH.cy) * 0.42, -GOAL_HALF + 6, GOAL_HALF - 6);
    if (p.diveTimer > 0 && p.diveY !== null) {
      gy = p.diveY;
      p.diveTimer -= dt;
      movePlayer(p, { x: gx + attackDir(p.team) * 16, y: gy }, dt, 2.1);
      return;
    }
    // Rush a loose ball that rolls into the box.
    if (!owner && Math.abs(m.ball.x - ownGoalX(p.team)) < 130 && Math.abs(m.ball.y - PITCH.cy) < 150
      && Math.hypot(m.ball.vx, m.ball.vy) < 260) {
      movePlayer(p, m.ball, dt, 1.25);
      return;
    }
    movePlayer(p, { x: gx, y: gy }, dt, 1.05);
    p.facing = attackDir(p.team) === 1 ? 0 : Math.PI;
    return;
  }
  if (!owner) {
    // Chase a loose ball if you are the closest, or the named receiver.
    const closest = nearestOutfielder(p.team, m.ball);
    if (p === closest || p === m.ball.passTarget) {
      const lead = { x: m.ball.x + m.ball.vx * 0.22, y: m.ball.y + m.ball.vy * 0.22 };
      movePlayer(p, lead, dt, speedScale * 1.08);
      return;
    }
  } else if (owner.team !== p.team) {
    // Pressing: the closest man goes, a second joins for high-press teams.
    const sorted = [...m.teams[p.team].players]
      .filter((q) => q.role !== 'GK')
      .sort((a, b) => dist(a, owner) - dist(b, owner));
    const pressers = m.teams[p.team].tactic.press > 0.8 ? 2 : 1;
    const idx = sorted.indexOf(p);
    if (idx < pressers && dist(p, owner) < 430 * m.teams[p.team].tactic.press + 120) {
      movePlayer(p, { x: owner.x + owner.vx * 0.18, y: owner.y + owner.vy * 0.18 }, dt, speedScale * 1.1);
      if (dist(p, owner) < 44 && S.time >= p.decideAt) {
        p.decideAt = S.time + rand(0.7, 1.5) / (p.team === 1 ? m.diff.aiReact : 1);
        if (rng() < 0.62) doTackle(p);
      }
      return;
    }
  } else {
    // Supporting run: stretch the pitch ahead of the carrier.
    const spot = formationSpot(p);
    if (p.role === 'FW' || p.role === 'MF') {
      spot.x += attackDir(p.team) * 52;
      spot.y += (p.home[1] < 0.5 ? -1 : 1) * 26;
    }
    movePlayer(p, spot, dt, speedScale);
    return;
  }
  movePlayer(p, formationSpot(p), dt, speedScale);
}

// ---------------------------------------------------------------- update

function humanControl(dt) {
  const m = S.match;
  const p = m.selected;
  if (!p || S.demo) return;
  let ix = 0; let iy = 0;
  if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
  if (keys.has('d') || keys.has('arrowright')) ix += 1;
  if (keys.has('w') || keys.has('arrowup')) iy -= 1;
  if (keys.has('s') || keys.has('arrowdown')) iy += 1;
  const sprint = keys.has('shift');
  if (ix || iy) {
    const len = Math.hypot(ix, iy);
    const target = { x: p.x + (ix / len) * 220, y: p.y + (iy / len) * 220 };
    movePlayer(p, target, dt, sprint ? 1.38 : 1.0);
    if (sprint) p.stamina = clamp(p.stamina - dt * 0.05, 0.15, 1);
  } else {
    movePlayer(p, p, dt, 1);
    if (m.ball.owner === p) p.facing = angleTo(p, mouse);
  }
  if (m.charging) m.charge = clamp(m.charge + dt * 1.5, 0, 1);
}

function gainPossession(p) {
  const m = S.match;
  const wasPass = m.ball.passFrom;
  if (wasPass && wasPass.team === p.team && wasPass !== p) {
    m.teams[p.team].stats.passesDone += 1;
  } else if (wasPass && wasPass.team !== p.team) {
    addCommentary(`Intercepted by ${p.name}!`);
  }
  m.ball.owner = p;
  m.ball.lastTouch = p;
  m.ball.shotBy = null;
  m.ball.assistFrom = wasPass && wasPass.team === p.team && wasPass !== p ? wasPass : null;
  m.ball.passFrom = null;
  m.ball.passTarget = null;
  m.ball.vx = 0; m.ball.vy = 0;
  if (p.team === 0 && !S.demo) m.selected = p;
  if (p.role === 'GK') p.decideAt = S.time + 0.9;
}

function updateBall(dt) {
  const m = S.match;
  const ball = m.ball;
  if (ball.owner) {
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.facing) * 17;
    ball.y = o.y + Math.sin(o.facing) * 17;
    ball.vx = o.vx; ball.vy = o.vy;
    m.teams[o.team].stats.possession += dt;
    ball.trail.length = 0;
    return;
  }
  ball.trail.unshift({ x: ball.x, y: ball.y });
  if (ball.trail.length > 14) ball.trail.pop();
  const prevX = ball.x;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const friction = Math.exp(-(1.15 - m.weather.ballFriction) * dt);
  ball.vx *= friction;
  ball.vy *= friction;
  if (m.weather.id === 'breeze') ball.vy += 26 * dt;

  // Goalposts: bounce off the woodwork with a clang.
  for (const gx of [PITCH.x, PITCH.right]) {
    for (const gy of [PITCH.cy - GOAL_HALF, PITCH.cy + GOAL_HALF]) {
      if (Math.hypot(ball.x - gx, ball.y - gy) < 11 && Math.hypot(ball.vx, ball.vy) > 180) {
        ball.vx = -ball.vx * 0.62;
        ball.vy = ball.vy * 0.62 + (ball.y < gy ? -70 : 70);
        ball.x += ball.vx * dt * 2;
        audio.post();
        if (ball.shotBy) {
          m.teams[ball.shotBy.team].stats.onTarget += 1;
          addCommentary('Off the post! So close to a derby moment!');
          ball.shotBy = null;
        }
      }
    }
  }

  // Players meeting a free ball.
  const speed = Math.hypot(ball.vx, ball.vy);
  for (const team of m.teams) {
    for (const p of team.players) {
      const reach = p.role === 'GK' ? 30 : 19;
      if (dist(p, ball) > reach) continue;
      if (ball.shotBy && ball.shotBy.team !== p.team && speed > 330) {
        if (p.role === 'GK') {
          // A save: parry it away from goal, or catch a tame one.
          m.teams[p.team].stats.saves += 1;
          m.teams[ball.shotBy.team].stats.onTarget += 1;
          audio.save();
          addCommentary(`${p.name} saves it! ${commentaryPool('save')}`);
          if (speed < 520 && rng() < 0.45) { gainPossession(p); return; }
          const away = attackDir(p.team);
          ball.vx = away * rand(180, 320);
          ball.vy = (ball.y < PITCH.cy ? -1 : 1) * rand(140, 300);
          ball.lastTouch = p;
          ball.shotBy = null;
          ball.passFrom = null;
          return;
        }
        if (rng() < 0.5) {
          // A block: the ball ricochets loose.
          ball.vx = -ball.vx * 0.35 + rand(-90, 90);
          ball.vy = -ball.vy * 0.35 + rand(-130, 130);
          ball.lastTouch = p;
          ball.shotBy = null;
          addCommentary(`Blocked by ${p.name}! Bodies on the line!`);
          return;
        }
        continue;
      }
      if (speed < 640 || p.role === 'GK') { gainPossession(p); return; }
    }
  }

  // Goals and out of bounds.
  const inMouth = Math.abs(ball.y - PITCH.cy) < GOAL_HALF;
  if (ball.x < PITCH.x - 8 || ball.x > PITCH.right + 8) {
    const attackingTeam = ball.x > PITCH.right ? (attackDir(0) === 1 ? 0 : 1) : (attackDir(0) === 1 ? 1 : 0);
    if (inMouth) {
      const scorer = ball.shotBy || ball.lastTouch;
      goalScored(attackingTeam, scorer && scorer.team === attackingTeam ? scorer : null);
      return;
    }
    if (ball.shotBy) addCommentary(commentaryPool('miss'));
    const lastTeam = ball.lastTouch ? ball.lastTouch.team : 1 - attackingTeam;
    if (lastTeam === attackingTeam) {
      startRestart('GOAL KICK', 1 - attackingTeam,
        ownGoalX(1 - attackingTeam) + attackDir(1 - attackingTeam) * 66, PITCH.cy);
    } else {
      m.teams[attackingTeam].stats.corners += 1;
      addCommentary(commentaryPool('corner'));
      const cx = ball.x > PITCH.right ? PITCH.right - 8 : PITCH.x + 8;
      const cy = ball.y < PITCH.cy ? PITCH.y + 8 : PITCH.bottom - 8;
      startRestart('CORNER', attackingTeam, cx, cy);
    }
    return;
  }
  if (ball.y < PITCH.y - 8 || ball.y > PITCH.bottom + 8) {
    const teamIdx = ball.lastTouch ? 1 - ball.lastTouch.team : 0;
    startRestart('THROW-IN', teamIdx,
      clamp(ball.x, PITCH.x + 24, PITCH.right - 24),
      ball.y < PITCH.cy ? PITCH.y + 10 : PITCH.bottom - 10);
    return;
  }
  if (speed < 26) { ball.vx = 0; ball.vy = 0; }
  void prevX;
}

function endHalfOrMatch() {
  const m = S.match;
  if (m.half === 1) {
    m.half = 2;
    S.screen = 'halftime';
    audio.whistle(2);
    addCommentary(commentaryPool('halftime'));
    return;
  }
  S.screen = 'fulltime';
  const win = m.teams[0].score > m.teams[1].score;
  audio.fulltime(win);
  audio.setCrowd(win ? 0.3 : 0.08, 0.4);
  addCommentary(commentaryPool('fulltime'));
  if (win) spawnConfetti(m.teams[0].club.primary, '#ffd94d');
  if (m.mode.id === 'cup') {
    S.cup.results[S.cup.round] = `${m.teams[0].club.short} ${m.teams[0].score}–${m.teams[1].score} ${m.teams[1].club.short}`;
  }
}

function updateMatch(dt) {
  const m = S.match;
  if (!m || S.paused) return;
  if (S.screen === 'goal' || S.screen === 'restart') {
    m.stateTimer -= dt;
    // Players mill about; the scorers celebrate toward the corner.
    for (const team of m.teams) {
      for (const p of team.players) {
        if (p.celebrate > 0) {
          p.celebrate -= dt;
          movePlayer(p, { x: p.x + attackDir(p.team) * 40, y: p.y + Math.sin(S.time * 9 + p.number) * 26 }, dt, 0.75);
        } else if (S.screen === 'restart') {
          aiOffBall(p, dt * 0.55);
        }
      }
    }
    if (m.stateTimer <= 0) {
      if (S.screen === 'goal') {
        if (m.elapsed >= m.duration) { endHalfOrMatch(); return; }
        resetKickoff(1 - m.lastGoalTeam);
        S.screen = 'match';
        audio.whistle(1);
      } else {
        finishRestart();
      }
    }
    return;
  }
  if (S.screen !== 'match') return;

  m.elapsed += dt;
  if (m.elapsed >= m.duration) { m.elapsed = m.duration; endHalfOrMatch(); return; }
  if (m.half === 1 && m.elapsed >= m.duration / 2) {
    m.elapsed = m.duration / 2;
    endHalfOrMatch();
    return;
  }

  const owner = m.ball.owner;
  for (const team of m.teams) {
    for (const p of team.players) {
      const isHuman = !S.demo && p.team === 0 && p === m.selected;
      if (isHuman) continue; // handled by humanControl
      if (owner === p) aiCarrier(p, dt);
      else aiOffBall(p, dt);
    }
  }
  humanControl(dt);
  updateBall(dt);
  // Keep the human selection sensible when defending.
  if (!S.demo && m.ball.owner && m.ball.owner.team === 1 && m.selected
    && dist(m.selected, m.ball.owner) > 520) {
    m.selected = nearestOutfielder(0, m.ball);
  }
}

// ---------------------------------------------------------------- shootout

function setupShootout(fromCup) {
  const menu = S.menu;
  const yourClub = CLUBS[menu.club];
  const oppClub = S.match ? S.match.teams[1].club : CLUBS[menu.opp === menu.club ? (menu.club + 1) % CLUBS.length : menu.opp];
  S.pens = {
    clubs: [yourClub, oppClub],
    fromCup: Boolean(fromCup),
    kicks: [[], []], // true = scored, false = missed/saved
    turn: 0, // team shooting
    phase: 'aim', // aim | flight | result | done
    timer: 0,
    aim: { x: W / 2 + 190, y: 250 },
    diveZone: 1, // 0 left, 1 centre, 2 right (keeper's view zones)
    shotZone: 1,
    shotPoint: null,
    scored: null,
    message: 'Your kick — aim with the mouse, click to shoot',
    ballAnim: 0,
    keeperX: 0,
  };
  S.screen = 'shootout';
}

function penScore(teamIdx) {
  return S.pens.kicks[teamIdx].filter(Boolean).length;
}
function pensDecided() {
  const p = S.pens;
  const [a, b] = [penScore(0), penScore(1)];
  const takenA = p.kicks[0].length;
  const takenB = p.kicks[1].length;
  if (takenA >= 5 && takenB >= 5) {
    return takenA === takenB && a !== b;
  }
  const leftA = 5 - takenA;
  const leftB = 5 - takenB;
  return a > b + leftB || b > a + leftA;
}

function takePenalty(shotPoint) {
  const p = S.pens;
  const goal = { x: W / 2 - 300, y: 128, w: 600, h: 300 };
  const relX = (shotPoint.x - goal.x) / goal.w;
  const relY = (shotPoint.y - goal.y) / goal.h;
  p.shotPoint = shotPoint;
  p.shotZone = relX < 0.36 ? 0 : relX > 0.64 ? 2 : 1;
  const onTarget = relX > 0.015 && relX < 0.985 && relY > 0.02 && relY < 0.98;
  if (p.turn === 0) {
    // The AI keeper picks a zone, better keepers read the shot more often.
    const read = 0.3 + S.match.diff.keeper * 0.22;
    p.diveZone = rng() < read ? p.shotZone : Math.floor(rng() * 3);
  } else {
    // The AI taker picks a corner; Legend rarely misses the frame.
    const skill = S.match.diff.aiShoot;
    if (onTarget && rng() > skill) p.shotPoint = { x: goal.x - 26, y: shotPoint.y };
  }
  const keeperGotThere = p.diveZone === p.shotZone && rng() < 0.82;
  const cornerBonus = (relX < 0.14 || relX > 0.86) && relY < 0.3;
  p.scored = onTarget && !(keeperGotThere && !cornerBonus);
  p.phase = 'flight';
  p.timer = 0.95;
  p.ballAnim = 0;
  audio.kick(0.8);
}

function finishPenalty() {
  const p = S.pens;
  p.kicks[p.turn].push(Boolean(p.scored));
  const takerClub = p.clubs[p.turn];
  p.message = p.scored
    ? `${takerClub.short} score! ${penScore(0)}–${penScore(1)}`
    : `${takerClub.short} miss! ${penScore(0)}–${penScore(1)}`;
  if (p.scored && p.turn === 0) { audio.goal(); spawnConfetti(p.clubs[0].primary, '#ffd94d'); }
  else if (!p.scored && p.turn === 1) audio.goal();
  else audio.groan();
  if (pensDecided()) {
    p.phase = 'done';
    const youWin = penScore(0) > penScore(1);
    p.message = youWin
      ? `${p.clubs[0].name} win the shootout ${penScore(0)}–${penScore(1)}!`
      : `${p.clubs[1].name} win the shootout ${penScore(1)}–${penScore(0)}.`;
    audio.fulltime(youWin);
    if (p.fromCup) {
      S.cup.results[S.cup.round] = `${p.clubs[0].short} pens ${penScore(0)}–${penScore(1)} ${p.clubs[1].short}`;
    }
    return;
  }
  p.turn = 1 - p.turn;
  p.phase = 'aim';
  p.timer = p.turn === 1 ? 2.6 : 0;
  p.scored = null;
  p.message = p.turn === 0
    ? 'Your kick — aim with the mouse, click to shoot'
    : 'Their kick — click a side of the goal, or press A / D, to dive';
}

function updateShootout(dt) {
  const p = S.pens;
  if (!p) return;
  if (p.phase === 'flight') {
    p.timer -= dt;
    p.ballAnim = clamp(1 - p.timer / 0.95, 0, 1);
    if (p.timer <= 0) { p.phase = 'result'; p.timer = 1.15; finishPenaltyBanner(); }
  } else if (p.phase === 'result') {
    p.timer -= dt;
    if (p.timer <= 0) finishPenalty();
  } else if (p.phase === 'aim' && p.turn === 1) {
    p.timer -= dt;
    if (p.timer <= 0) {
      // AI shoots at a random spot in the goal.
      const goal = { x: W / 2 - 300, y: 128, w: 600, h: 300 };
      const zones = [0.12, 0.5, 0.88];
      const zx = zones[Math.floor(rng() * 3)];
      takePenalty({ x: goal.x + goal.w * zx + rand(-40, 40), y: goal.y + rand(36, goal.h - 50) });
    }
  }
}
function finishPenaltyBanner() {
  const p = S.pens;
  p.message = p.scored ? 'GOAL!' : 'SAVED / MISSED!';
}

// ---------------------------------------------------------------- particles

function spawnConfetti(colorA, colorB) {
  const colors = [colorA, colorB, '#ffd94d', '#ffffff', '#7fd4ff'];
  for (let i = 0; i < 170; i++) {
    S.particles.push({
      x: rand(80, W - 80), y: rand(-40, 190),
      vx: rand(-46, 46), vy: rand(36, 150),
      size: rand(4, 9), rot: rand(0, 6.28), vr: rand(-6, 6),
      color: colors[i % colors.length], life: rand(2.2, 3.6),
    });
  }
}
function updateParticles(dt) {
  for (const q of S.particles) {
    q.x += q.vx * dt + Math.sin(S.time * 5 + q.rot) * 22 * dt;
    q.y += q.vy * dt;
    q.rot += q.vr * dt;
    q.life -= dt;
  }
  S.particles = S.particles.filter((q) => q.life > 0 && q.y < H + 20);
  if (S.match && S.match.weather.id === 'rain' && (S.screen === 'match' || S.screen === 'goal')) {
    while (S.rain.length < 130) S.rain.push({ x: rand(0, W), y: rand(0, H), v: rand(520, 760) });
    for (const r of S.rain) {
      r.y += r.v * dt;
      r.x += 130 * dt;
      if (r.y > H) { r.y = -12; r.x = rand(-80, W); }
    }
  } else {
    S.rain.length = 0;
  }
}

// ---------------------------------------------------------------- drawing

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color = '#eaf2ff', align = 'left', weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function shadowText(str, x, y, size, color, align = 'center', weight = 900) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  text(str, x, y, size, color, align, weight);
  ctx.restore();
}

// The crowd is painted once onto an offscreen canvas and reused.
let crowdCanvas = null;
function makeCrowd() {
  crowdCanvas = document.createElement('canvas');
  crowdCanvas.width = W;
  crowdCanvas.height = H;
  const c = crowdCanvas.getContext('2d');
  const palette = ['#d9e6f5', '#8fb6dd', '#e8b98d', '#c95f4a', '#5f7fa6', '#e6d28a', '#7a9e7e', '#b8c7dd'];
  const bands = [
    { x: 0, y: 44, w: W, h: 48 },
    { x: 0, y: PITCH.bottom + 22, w: W, h: 52 },
    { x: 0, y: 92, w: 62, h: PITCH.h + 20 },
    { x: W - 62, y: 92, w: 62, h: PITCH.h + 20 },
  ];
  for (const band of bands) {
    c.fillStyle = '#101d2e';
    c.fillRect(band.x, band.y, band.w, band.h);
    for (let i = 0; i < band.w * band.h / 26; i++) {
      c.fillStyle = palette[Math.floor(rng() * palette.length)];
      c.globalAlpha = rand(0.35, 0.95);
      const x = band.x + rng() * band.w;
      const y = band.y + rng() * band.h;
      c.beginPath();
      c.arc(x, y, rand(1.6, 2.9), 0, 6.29);
      c.fill();
      c.fillRect(x - 2.4, y + 2.2, 4.8, 3.4);
    }
    c.globalAlpha = 1;
  }
}

function drawStadium() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0a1626');
  grad.addColorStop(0.55, '#0d1f33');
  grad.addColorStop(1, '#071018');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  if (!crowdCanvas) makeCrowd();
  ctx.drawImage(crowdCanvas, 0, 0);
  // Banners in the stands.
  const m = S.match;
  const leftName = m ? m.teams[0].club.name.toUpperCase() : 'GOLDEN BOOT DERBY';
  const rightName = m ? m.teams[1].club.name.toUpperCase() : 'DERBY DAY';
  ctx.fillStyle = m ? m.teams[0].club.primary : '#e8541e';
  ctx.fillRect(120, 58, 330, 24);
  ctx.fillStyle = m ? m.teams[1].club.primary : '#155e9c';
  ctx.fillRect(W - 450, 58, 330, 24);
  text(leftName, 285, 71, 15, '#ffffff', 'center', 900);
  text(rightName, W - 285, 71, 15, '#ffffff', 'center', 900);
  // Floodlight glows in the four corners.
  for (const [fx, fy] of [[54, 40], [W - 54, 40], [54, H - 66], [W - 54, H - 66]]) {
    const glow = ctx.createRadialGradient(fx, fy, 2, fx, fy, 230);
    glow.addColorStop(0, 'rgba(255,246,200,0.5)');
    glow.addColorStop(1, 'rgba(255,246,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(fx - 230, fy - 230, 460, 460);
    ctx.fillStyle = '#fff6c8';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(fx - 16 + (i % 3) * 16, fy - 7 + Math.floor(i / 3) * 14, 4.2, 0, 6.29);
      ctx.fill();
    }
  }
  drawAdBoards();
}

function drawAdBoards() {
  const boardW = PITCH.w / 6;
  for (let i = 0; i < 6; i++) {
    const label = AD_BOARDS[i % AD_BOARDS.length];
    for (const y of [PITCH.y - 24, PITCH.bottom + 4]) {
      ctx.fillStyle = i % 2 ? '#12283f' : '#f4f7fb';
      ctx.fillRect(PITCH.x + i * boardW, y, boardW - 3, 19);
      text(label, PITCH.x + i * boardW + boardW / 2, y + 10, 12,
        i % 2 ? '#ffd94d' : '#12283f', 'center', 900);
    }
  }
}

function drawPitch() {
  // Mowing stripes.
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#2e8f47' : '#359e50';
    ctx.fillRect(PITCH.x + (PITCH.w / stripes) * i, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
  }
  // A soft sheen down the middle, as floodlights give a wet pitch.
  const sheen = ctx.createRadialGradient(PITCH.cx, PITCH.cy, 60, PITCH.cx, PITCH.cy, 620);
  sheen.addColorStop(0, 'rgba(255,255,230,0.13)');
  sheen.addColorStop(1, 'rgba(0,40,10,0.18)');
  ctx.fillStyle = sheen;
  ctx.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  ctx.beginPath();
  ctx.moveTo(PITCH.cx, PITCH.y);
  ctx.lineTo(PITCH.cx, PITCH.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 74, 0, 6.29);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 4, 0, 6.29);
  ctx.fill();
  for (const side of [0, 1]) {
    const gx = side === 0 ? PITCH.x : PITCH.right;
    const dir = side === 0 ? 1 : -1;
    // Penalty box, six-yard box, spot and arc.
    ctx.strokeRect(side === 0 ? gx : gx - 150, PITCH.cy - 138, 150, 276);
    ctx.strokeRect(side === 0 ? gx : gx - 58, PITCH.cy - 74, 58, 148);
    ctx.beginPath();
    ctx.arc(gx + dir * 104, PITCH.cy, 4, 0, 6.29);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gx + dir * 104, PITCH.cy, 62, dir === 1 ? -0.93 : Math.PI - 0.93, dir === 1 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
    drawGoal(gx, dir);
  }
  // Corner arcs and flags.
  for (const [cx, cy, a0, a1] of [
    [PITCH.x, PITCH.y, 0, Math.PI / 2],
    [PITCH.right, PITCH.y, Math.PI / 2, Math.PI],
    [PITCH.right, PITCH.bottom, Math.PI, Math.PI * 1.5],
    [PITCH.x, PITCH.bottom, Math.PI * 1.5, Math.PI * 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 12, a0, a1);
    ctx.stroke();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - 17);
    ctx.stroke();
    ctx.fillStyle = '#e8541e';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 17);
    ctx.lineTo(cx + 11, cy - 12.5);
    ctx.lineTo(cx, cy - 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
  }
}

function drawGoal(gx, dir) {
  const x0 = dir === 1 ? gx - GOAL_DEPTH : gx;
  // Net.
  ctx.fillStyle = 'rgba(235,245,255,0.20)';
  ctx.fillRect(x0, PITCH.cy - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x0 + (GOAL_DEPTH / 4) * i, PITCH.cy - GOAL_HALF);
    ctx.lineTo(x0 + (GOAL_DEPTH / 4) * i, PITCH.cy + GOAL_HALF);
    ctx.stroke();
  }
  for (let i = 1; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(x0, PITCH.cy - GOAL_HALF + (GOAL_HALF * 2 / 8) * i);
    ctx.lineTo(x0 + GOAL_DEPTH, PITCH.cy - GOAL_HALF + (GOAL_HALF * 2 / 8) * i);
    ctx.stroke();
  }
  // Frame and posts.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.5;
  ctx.strokeRect(x0, PITCH.cy - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
  ctx.fillStyle = '#ffffff';
  for (const gy of [PITCH.cy - GOAL_HALF, PITCH.cy + GOAL_HALF]) {
    ctx.beginPath();
    ctx.arc(gx, gy, 5, 0, 6.29);
    ctx.fill();
  }
}

function drawCrest(club, x, y, size) {
  const w = size * 0.82;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-w / 2, -size / 2);
  ctx.lineTo(w / 2, -size / 2);
  ctx.lineTo(w / 2, size * 0.08);
  ctx.quadraticCurveTo(w / 2, size * 0.42, 0, size / 2);
  ctx.quadraticCurveTo(-w / 2, size * 0.42, -w / 2, size * 0.08);
  ctx.closePath();
  ctx.fillStyle = club.primary;
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.055);
  ctx.strokeStyle = club.secondary;
  ctx.stroke();
  ctx.clip();
  ctx.fillStyle = club.secondary;
  ctx.globalAlpha = 0.85;
  if (club.pattern === 'stripes') {
    for (let i = -2; i <= 2; i += 2) ctx.fillRect(i * w * 0.18 - w * 0.07, -size / 2, w * 0.14, size);
  } else if (club.pattern === 'hoops') {
    for (let i = -2; i <= 2; i += 2) ctx.fillRect(-w / 2, i * size * 0.16 - size * 0.05, w, size * 0.1);
  } else if (club.pattern === 'sash') {
    ctx.save();
    ctx.rotate(0.72);
    ctx.fillRect(-w, -size * 0.11, w * 2, size * 0.22);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // Symbol and initials sit above the clipped shield.
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  const s = size;
  if (club.crest === 'crown') {
    ctx.beginPath();
    ctx.moveTo(-s * 0.24, s * 0.02); ctx.lineTo(-s * 0.24, -s * 0.2); ctx.lineTo(-s * 0.08, -s * 0.04);
    ctx.lineTo(0, -s * 0.26); ctx.lineTo(s * 0.08, -s * 0.04); ctx.lineTo(s * 0.24, -s * 0.2);
    ctx.lineTo(s * 0.24, s * 0.02); ctx.closePath(); ctx.fill();
  } else if (club.crest === 'leaf') {
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.1, s * 0.13, s * 0.22, 0.6, 0, 6.29);
    ctx.fill();
  } else if (club.crest === 'anchor') {
    ctx.lineWidth = s * 0.07;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.26); ctx.lineTo(0, s * 0.1);
    ctx.moveTo(-s * 0.16, -s * 0.12); ctx.lineTo(s * 0.16, -s * 0.12);
    ctx.moveTo(-s * 0.2, -s * 0.02);
    ctx.quadraticCurveTo(-s * 0.18, s * 0.14, 0, s * 0.14);
    ctx.quadraticCurveTo(s * 0.18, s * 0.14, s * 0.2, -s * 0.02);
    ctx.stroke();
  } else if (club.crest === 'lantern') {
    ctx.fillRect(-s * 0.13, -s * 0.24, s * 0.26, s * 0.34);
    ctx.fillStyle = club.primary;
    ctx.beginPath();
    ctx.arc(0, -s * 0.07, s * 0.07, 0, 6.29);
    ctx.fill();
  } else if (club.crest === 'fox' || club.crest === 'wolf') {
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, -s * 0.26); ctx.lineTo(-s * 0.05, -s * 0.12); ctx.lineTo(s * 0.05, -s * 0.12);
    ctx.lineTo(s * 0.22, -s * 0.26); ctx.lineTo(s * 0.17, s * 0.02); ctx.lineTo(0, s * 0.16);
    ctx.lineTo(-s * 0.17, s * 0.02); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  text(club.short, x, y + size * 0.3, Math.max(9, size * 0.24), '#ffffff', 'center', 900);
}

function drawPlayer(p) {
  const m = S.match;
  const club = m.teams[p.team].club;
  const isKeeper = p.role === 'GK';
  const kit = isKeeper ? '#f2d13d' : club.primary;
  const trim = isKeeper ? '#20303c' : club.secondary;
  const speed = Math.hypot(p.vx, p.vy);
  const run = Math.sin(p.anim * 3.2) * clamp(speed / 130, 0, 1.25);
  const flip = Math.cos(p.facing) < 0 ? -1 : 1;
  // Shadow.
  ctx.fillStyle = 'rgba(0,30,8,0.34)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 17, 15, 5.5, 0, 0, 6.29);
  ctx.fill();
  // Selected ring and carrier marker.
  if (!S.demo && p.team === 0 && p === m.selected && S.screen === 'match') {
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 16, 19 + Math.sin(S.time * 6) * 2, 7.5, 0, 0, 6.29);
    ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.moveTo(p.x - 6, p.y - 34);
    ctx.lineTo(p.x + 6, p.y - 34);
    ctx.lineTo(p.x, p.y - 26);
    ctx.closePath();
    ctx.fill();
  }
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(flip, 1);
  // Legs and boots.
  ctx.strokeStyle = p.skin;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const swing = run * side * 8;
    ctx.beginPath();
    ctx.moveTo(side * 4, 6);
    ctx.lineTo(side * 5 + swing, 15);
    ctx.stroke();
    ctx.fillStyle = '#14181d';
    ctx.fillRect(side * 5 + swing - 2, 14, 8, 4.4);
  }
  // Shorts.
  ctx.fillStyle = isKeeper ? '#20303c' : club.shorts;
  roundRect(-8.5, 0, 17, 9, 3);
  ctx.fill();
  // Arms.
  ctx.strokeStyle = p.skin;
  ctx.lineWidth = 4.4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 8, -11);
    ctx.lineTo(side * 12, -1 + run * side * 4);
    ctx.stroke();
  }
  // Jersey with the club pattern.
  ctx.save();
  roundRect(-9.5, -16, 19, 18, 5);
  ctx.clip();
  ctx.fillStyle = kit;
  ctx.fillRect(-10, -17, 20, 20);
  ctx.fillStyle = trim;
  if (!isKeeper && club.pattern === 'stripes') {
    ctx.fillRect(-6, -17, 4.4, 20);
    ctx.fillRect(2.4, -17, 4.4, 20);
  } else if (!isKeeper && club.pattern === 'hoops') {
    ctx.fillRect(-10, -12, 20, 4);
    ctx.fillRect(-10, -3, 20, 4);
  } else if (!isKeeper && club.pattern === 'sash') {
    ctx.save();
    ctx.rotate(0.72);
    ctx.fillRect(-14, -3.4, 28, 6.8);
    ctx.restore();
  } else {
    ctx.fillRect(-10, -17, 20, 3.4);
  }
  ctx.restore();
  roundRect(-9.5, -16, 19, 18, 5);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Head and hair.
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(0, -22, 7.2, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(0, -24.4, 7.2, Math.PI * 1.02, Math.PI * 1.98);
  ctx.lineTo(7.2, -22.4);
  ctx.lineTo(-7.2, -22.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(String(p.number), p.x, p.y - 7, 10.5,
    trim === '#ffffff' || trim === '#f4ffe9' || trim === '#eaf6ff' ? '#20303c' : '#ffffff', 'center', 900);
  // Name over the carrier and the man you control.
  if (m.ball.owner === p || (!S.demo && p === m.selected)) {
    ctx.fillStyle = 'rgba(5,14,24,0.72)';
    const label = `${p.number} ${p.name}`;
    ctx.font = '700 11px "Trebuchet MS", sans-serif';
    const w = ctx.measureText(label).width + 12;
    roundRect(p.x - w / 2, p.y - 48, w, 16, 8);
    ctx.fill();
    text(label, p.x, p.y - 39.5, 11, '#ffffff', 'center', 700);
  }
}

function drawBall() {
  const ball = S.match.ball;
  // Trail on a struck ball.
  ball.trail.forEach((t, i) => {
    ctx.fillStyle = `rgba(255,255,255,${0.24 * (1 - i / ball.trail.length)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 7 - i * 0.36, 0, 6.29);
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(0,30,8,0.35)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 8, 9, 3.6, 0, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 8.4, 0, 6.29);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,30,40,0.55)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = '#20303c';
  const spin = S.time * 3 + ball.x * 0.02;
  for (let i = 0; i < 5; i++) {
    const a = spin + (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * 4.6, ball.y + Math.sin(a) * 4.6, 1.9, 0, 6.29);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 2.4, 0, 6.29);
  ctx.fill();
}

function drawScoreboard() {
  const m = S.match;
  const [a, b] = m.teams;
  // Top bar.
  ctx.fillStyle = 'rgba(6,16,28,0.94)';
  ctx.fillRect(0, 0, W, 44);
  ctx.fillStyle = '#ffd94d';
  ctx.fillRect(0, 44, W, 2.5);
  drawCrest(a.club, 42, 22, 34);
  text(a.club.short, 72, 22, 19, '#ffffff', 'left', 900);
  text(a.club.name, 122, 22, 15, '#bcd2ec', 'left', 700);
  // Score and clock in the middle.
  ctx.fillStyle = '#0e2238';
  roundRect(W / 2 - 148, 5, 296, 35, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,77,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(`${a.score}`, W / 2 - 74, 23, 26, '#ffffff', 'center', 900);
  text('–', W / 2 - 40, 23, 22, '#8fb6dd', 'center', 900);
  text(`${b.score}`, W / 2 - 6, 23, 26, '#ffffff', 'center', 900);
  text(clockText(), W / 2 + 58, 17, 19, '#ffd94d', 'center', 900);
  text(m.half === 1 ? '1ST HALF' : '2ND HALF', W / 2 + 58, 33, 9.5, '#8fb6dd', 'center', 900);
  text(b.club.name, W - 122, 22, 15, '#bcd2ec', 'right', 700);
  text(b.club.short, W - 72, 22, 19, '#ffffff', 'right', 900);
  drawCrest(b.club, W - 42, 22, 34);
  // Possession strip under the score.
  const totalPoss = a.stats.possession + b.stats.possession;
  const share = totalPoss > 0 ? a.stats.possession / totalPoss : 0.5;
  ctx.fillStyle = b.club.primary;
  ctx.fillRect(W / 2 - 148, 41.5, 296, 3);
  ctx.fillStyle = a.club.primary;
  ctx.fillRect(W / 2 - 148, 41.5, 296 * share, 3);
}

function drawMatchHud() {
  const m = S.match;
  drawScoreboard();
  // Commentary ticker along the bottom.
  ctx.fillStyle = 'rgba(6,16,28,0.94)';
  ctx.fillRect(0, H - 40, W, 40);
  ctx.fillStyle = '#e8541e';
  ctx.fillRect(0, H - 40, 118, 40);
  text('DERBY LIVE', 59, H - 20, 14, '#ffffff', 'center', 900);
  const latest = m.commentary[0];
  if (latest) text(`${latest.minute}'  ${latest.text}`, 134, H - 20, 15.5, '#eaf2ff', 'left', 700);
  // Your stamina, tactic and the shot-charge meter.
  const p = m.selected;
  if (p && !S.demo) {
    ctx.fillStyle = 'rgba(6,16,28,0.78)';
    roundRect(PITCH.x, PITCH.bottom - 40, 218, 32, 8);
    ctx.fill();
    text(`${p.number} ${p.name}`, PITCH.x + 10, PITCH.bottom - 30, 12, '#ffffff', 'left', 900);
    ctx.fillStyle = '#24384f';
    ctx.fillRect(PITCH.x + 10, PITCH.bottom - 19, 118, 6);
    ctx.fillStyle = p.stamina > 0.4 ? '#57d977' : '#e8a812';
    ctx.fillRect(PITCH.x + 10, PITCH.bottom - 19, 118 * p.stamina, 6);
    text(m.teams[0].tactic.name, PITCH.x + 208, PITCH.bottom - 24, 11.5, '#ffd94d', 'right', 900);
  }
  if (m.charging && m.ball.owner && m.ball.owner.team === 0) {
    const o = m.ball.owner;
    ctx.fillStyle = 'rgba(6,16,28,0.85)';
    roundRect(o.x - 42, o.y + 26, 84, 13, 6);
    ctx.fill();
    const grad = ctx.createLinearGradient(o.x - 38, 0, o.x + 38, 0);
    grad.addColorStop(0, '#57d977');
    grad.addColorStop(0.65, '#ffd94d');
    grad.addColorStop(1, '#e8541e');
    ctx.fillStyle = grad;
    ctx.fillRect(o.x - 38, o.y + 29.5, 76 * m.charge, 6);
    text('POWER', o.x, o.y + 50, 10, '#ffffff', 'center', 900);
  }
  // Aim arrow while you have the ball.
  if (!S.demo && m.ball.owner && m.ball.owner.team === 0 && S.screen === 'match') {
    const o = m.ball.owner;
    const a = angleTo(o, mouse);
    ctx.strokeStyle = 'rgba(255,217,77,0.85)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(o.x + Math.cos(a) * 24, o.y + Math.sin(a) * 24);
    ctx.lineTo(o.x + Math.cos(a) * 74, o.y + Math.sin(a) * 74);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 5, 0, 6.29);
    ctx.strokeStyle = '#ffd94d';
    ctx.stroke();
  }
  // Attack direction reminder.
  const dir = attackDir(0);
  text(dir === 1 ? 'YOU ATTACK  ▶' : '◀  YOU ATTACK', dir === 1 ? PITCH.right - 8 : PITCH.x + 8,
    PITCH.y + 16, 12, 'rgba(255,255,255,0.9)', dir === 1 ? 'right' : 'left', 900);
}

function button(x, y, w, h, label, action, opts = {}) {
  const hover = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.fillStyle = opts.active ? '#ffd94d' : hover ? '#24476e' : (opts.fill || '#16283f');
  roundRect(x, y, w, h, opts.radius ?? 9);
  ctx.fill();
  ctx.strokeStyle = opts.active ? '#fff3c4' : 'rgba(143,182,221,0.55)';
  ctx.lineWidth = opts.active ? 2.2 : 1.3;
  ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 0.5, opts.size || 15,
    opts.active ? '#20303c' : (opts.color || '#eaf2ff'), 'center', 900);
  S.buttons.push({ x, y, w, h, action });
  return hover;
}

function ratingBar(label, value, x, y, w, color) {
  text(label, x, y, 11, '#9db6d4', 'left', 900);
  ctx.fillStyle = '#24384f';
  roundRect(x + 52, y - 5, w, 10, 5);
  ctx.fill();
  ctx.fillStyle = color;
  roundRect(x + 52, y - 5, w * (value / 100), 10, 5);
  ctx.fill();
  text(String(value), x + 60 + w, y, 12, '#ffffff', 'left', 900);
}

function drawMenu() {
  // Night stadium backdrop with a pitch silhouette at the foot.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#081426');
  grad.addColorStop(0.62, '#0d2440');
  grad.addColorStop(1, '#0a2e1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  if (!crowdCanvas) makeCrowd();
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.drawImage(crowdCanvas, 0, -70);
  ctx.restore();
  for (const fx of [70, W - 70]) {
    const glow = ctx.createRadialGradient(fx, 30, 2, fx, 30, 300);
    glow.addColorStop(0, 'rgba(255,246,200,0.55)');
    glow.addColorStop(1, 'rgba(255,246,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(fx - 300, -270, 600, 600);
  }
  ctx.fillStyle = 'rgba(24,92,44,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(210, 612);
  ctx.lineTo(W - 210, 612);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(W / 2, 700, 190, 44, 0, Math.PI, Math.PI * 2);
  ctx.stroke();

  shadowText('GOLDEN BOOT DERBY', W / 2, 52, 54, '#ffd94d');
  text('Six invented clubs. One floodlit derby. Pick your team, pick your tactic, lift the boot.',
    W / 2, 92, 16.5, '#cfe1f5', 'center', 700);

  const menu = S.menu;
  // Club cards, two columns by three rows.
  CLUBS.forEach((club, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 38 + col * 318;
    const y = 122 + row * 128;
    const w = 304; const h = 114;
    const active = menu.club === i;
    const hover = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
    ctx.fillStyle = active ? 'rgba(255,217,77,0.16)' : hover ? 'rgba(36,71,110,0.92)' : 'rgba(13,30,50,0.92)';
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = active ? '#ffd94d' : 'rgba(143,182,221,0.4)';
    ctx.lineWidth = active ? 3 : 1.4;
    ctx.stroke();
    ctx.fillStyle = club.primary;
    roundRect(x, y, 10, h, 5);
    ctx.fill();
    drawCrest(club, x + 52, y + 52, 72);
    text(club.name, x + 100, y + 26, 18.5, '#ffffff', 'left', 900);
    text(`${club.city} · “${club.motto}”`, x + 100, y + 48, 12, '#9db6d4', 'left', 700);
    ratingBar('PACE', club.pace, x + 100, y + 70, 104, '#57d977');
    ratingBar('SHOOT', club.shoot, x + 100, y + 90, 104, '#e8541e');
    if (active) text('YOUR CLUB ✓', x + w - 12, y + h - 13, 11.5, '#ffd94d', 'right', 900);
    S.buttons.push({ x, y, w, h, action: () => { menu.club = i; if (menu.opp === i) menu.opp = (i + 1) % CLUBS.length; audio.select(); } });
  });

  // Right-hand panel: opponent, tactic, difficulty, length, mode.
  const px = 700; const pw = 542;
  ctx.fillStyle = 'rgba(9,22,38,0.94)';
  roundRect(px, 122, pw, 384, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(143,182,221,0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  const yourClub = CLUBS[menu.club];
  const oppClub = CLUBS[menu.opp];
  text('DERBY DAY', px + 24, 148, 14, '#ffd94d', 'left', 900);
  drawCrest(yourClub, px + 66, 196, 76);
  text(yourClub.short, px + 66, 248, 16, '#ffffff', 'center', 900);
  shadowText('VS', px + pw / 2, 196, 34, '#ffd94d');
  drawCrest(oppClub, px + pw - 66, 196, 76);
  text(oppClub.short, px + pw - 66, 248, 16, '#ffffff', 'center', 900);
  text(yourClub.name, px + 66, 270, 13.5, '#cfe1f5', 'center', 700);
  text(oppClub.name, px + pw - 66, 270, 13.5, '#cfe1f5', 'center', 700);
  button(px + pw / 2 - 92, 232, 184, 34, '↻  Change opponent', () => {
    do { menu.opp = (menu.opp + 1) % CLUBS.length; } while (menu.opp === menu.club);
    audio.click();
  }, { size: 14 });
  // Starting seven of your club.
  text('STARTING SEVEN', px + 24, 302, 12, '#9db6d4', 'left', 900);
  yourClub.players.forEach((name, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    text(`${FORMATION[i].number} ${name}`, px + 24 + col * 132, 326 + row * 22, 12.5, '#eaf2ff', 'left', 700);
  });
  ratingBar('PASS', yourClub.pass, px + 24, 382, 120, '#7fd4ff');
  ratingBar('DEFEND', yourClub.defend, px + 280, 382, 120, '#b8c7dd');
  // Selectors.
  const selY = 412;
  text('TACTIC', px + 24, selY, 12, '#9db6d4', 'left', 900);
  TACTICS.forEach((t, i) => {
    button(px + 96 + i * 108, selY - 15, 102, 30, t.name.replace('Counter-Attack', 'Counter').replace('Park the Bus', 'Park Bus'),
      () => { menu.tactic = i; audio.click(); }, { active: menu.tactic === i, size: 13 });
  });
  text(TACTICS[menu.tactic].blurb, px + 96, selY + 28, 12.5, '#9db6d4', 'left', 700);
  text('LEVEL', px + 24, selY + 58, 12, '#9db6d4', 'left', 900);
  DIFFICULTIES.forEach((d, i) => {
    button(px + 96 + i * 108, selY + 43, 102, 30, d.name,
      () => { menu.diff = i; audio.click(); }, { active: menu.diff === i, size: 14 });
  });
  // Mode, length and weather share the last selector row.
  const modeY = 518;
  MODES.forEach((mode, i) => {
    button(38 + i * 214, modeY, 202, 44, mode.name,
      () => { menu.mode = i; audio.click(); }, { active: menu.mode === i, size: 16 });
  });
  text(MODES[menu.mode].blurb, 38, modeY + 62, 13.5, '#cfe1f5', 'left', 700);
  LENGTHS.forEach((l, i) => {
    button(px + i * 118, modeY, 110, 44, l.name,
      () => { menu.len = i; audio.click(); }, { active: menu.len === i, size: 16 });
  });
  button(px + 354, modeY, 188, 44, `☁ ${WEATHERS[menu.weather].name}`, () => {
    menu.weather = (menu.weather + 1) % WEATHERS.length;
    audio.click();
  }, { size: 15 });
  text('Match length is real time; the clock runs to 90 minutes. Weather changes how the ball skids.',
    px, modeY + 62, 12.5, '#9db6d4', 'left', 700);

  // Cup bracket strip.
  if (MODES[menu.mode].id === 'cup') {
    const rounds = ['QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'];
    rounds.forEach((label, i) => {
      const x = 38 + i * 214;
      ctx.fillStyle = S.cup.alive && S.cup.round === i ? 'rgba(255,217,77,0.2)' : 'rgba(13,30,50,0.9)';
      roundRect(x, 596, 202, 40, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,217,77,0.6)';
      ctx.stroke();
      text(label, x + 101, 610, 13, '#ffd94d', 'center', 900);
      text(S.cup.results[i] || (i === 0 ? 'Win to advance' : '—'), x + 101, 627, 12, '#eaf2ff', 'center', 700);
    });
  }

  button(px, 596, pw, 58, MODES[menu.mode].id === 'pens' ? '⚽  TO THE PENALTY SPOT' : '⚽  KICK OFF THE DERBY',
    () => startFromMenu(), { fill: '#e8541e', color: '#ffffff', size: 23, radius: 14 });
  text('WASD move · Shift sprint · J pass/tackle · K through ball · hold Space to shoot at the mouse · Q switch · P pause · M mute',
    W / 2, 692, 14, '#cfe1f5', 'center', 700);
}

function startFromMenu() {
  audio.ensure();
  audio.select();
  audio.setCrowd(0.09, 0.8);
  const mode = MODES[S.menu.mode];
  if (mode.id === 'cup' && !S.cup.alive) {
    S.cup = { round: 0, alive: true, results: [] };
  }
  if (mode.id === 'pens') {
    setupMatch(); // for difficulty, clubs and stats context
    setupShootout(false);
    return;
  }
  setupMatch();
  S.screen = 'match';
  S.paused = false;
  audio.whistle(1);
}

function statsPanel(x, y, w, title) {
  const m = S.match;
  const [a, b] = m.teams;
  ctx.fillStyle = 'rgba(7,18,31,0.96)';
  roundRect(x, y, w, 392, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,77,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(title, x + w / 2, y + 34, 17, '#ffd94d', 'center', 900);
  drawCrest(a.club, x + 92, y + 92, 74);
  drawCrest(b.club, x + w - 92, y + 92, 74);
  text(a.club.name, x + 92, y + 142, 14.5, '#ffffff', 'center', 900);
  text(b.club.name, x + w - 92, y + 142, 14.5, '#ffffff', 'center', 900);
  shadowText(`${a.score} – ${b.score}`, x + w / 2, y + 92, 58, '#ffffff');
  const totalPoss = a.stats.possession + b.stats.possession;
  const possA = totalPoss > 0 ? Math.round((a.stats.possession / totalPoss) * 100) : 50;
  const rows = [
    ['Possession', `${possA}%`, `${100 - possA}%`, possA / 100],
    ['Shots', a.stats.shots, b.stats.shots, null],
    ['On target', a.stats.onTarget, b.stats.onTarget, null],
    ['Passes', `${a.stats.passesDone}/${a.stats.passes}`, `${b.stats.passesDone}/${b.stats.passes}`, null],
    ['Tackles won', a.stats.tackles, b.stats.tackles, null],
    ['Corners', a.stats.corners, b.stats.corners, null],
    ['Fouls', a.stats.fouls, b.stats.fouls, null],
    ['Saves', a.stats.saves, b.stats.saves, null],
  ];
  rows.forEach((row, i) => {
    const ry = y + 176 + i * 25;
    text(String(row[1]), x + 92, ry, 15, '#ffffff', 'center', 900);
    text(row[0], x + w / 2, ry, 13.5, '#9db6d4', 'center', 700);
    text(String(row[2]), x + w - 92, ry, 15, '#ffffff', 'center', 900);
    if (row[3] !== null) {
      ctx.fillStyle = b.club.primary;
      ctx.fillRect(x + w / 2 - 110, ry + 9, 220, 4);
      ctx.fillStyle = a.club.primary;
      ctx.fillRect(x + w / 2 - 110, ry + 9, 220 * row[3], 4);
    }
  });
  // Scorers.
  const scorers = m.scorers.map((s) => `${s.minute}' ${s.name} (${m.teams[s.team].club.short})`).join('   ·   ');
  text(scorers || 'No goals yet — the keepers are winning this derby.', x + w / 2, y + 392 - 18, 13, '#cfe1f5', 'center', 700);
}

function drawTrophy(x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const gold = ctx.createLinearGradient(-34, -52, 34, 44);
  gold.addColorStop(0, '#ffe98a');
  gold.addColorStop(0.55, '#e8a812');
  gold.addColorStop(1, '#9c6a08');
  ctx.fillStyle = gold;
  ctx.strokeStyle = '#7a5206';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-32, -50);
  ctx.lineTo(32, -50);
  ctx.quadraticCurveTo(30, -6, 10, 8);
  ctx.lineTo(7, 30);
  ctx.lineTo(24, 30);
  ctx.lineTo(24, 44);
  ctx.lineTo(-24, 44);
  ctx.lineTo(-24, 30);
  ctx.lineTo(-7, 30);
  ctx.lineTo(-10, 8);
  ctx.quadraticCurveTo(-30, -6, -32, -50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * 40, -30, 15, side === 1 ? -1.25 : Math.PI - 1.9, side === 1 ? 1.9 : Math.PI + 1.25);
    ctx.strokeStyle = gold;
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  // A boot on the cup, naturally.
  ctx.fillStyle = '#20303c';
  ctx.beginPath();
  ctx.moveTo(-14, -18);
  ctx.lineTo(2, -18);
  ctx.lineTo(4, -30);
  ctx.lineTo(13, -30);
  ctx.lineTo(13, -12);
  ctx.quadraticCurveTo(20, -8, 20, -2);
  ctx.lineTo(-14, -2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawOverlays() {
  const m = S.match;
  if (!m) return;
  if (S.screen === 'goal' || S.screen === 'restart') {
    if (S.screen === 'goal') {
      ctx.fillStyle = 'rgba(5,12,22,0.34)';
      ctx.fillRect(0, 44, W, H - 84);
      shadowText('GOAL!', W / 2, 292, 104, '#ffd94d');
      shadowText(m.bannerSub, W / 2, 362, 25, '#ffffff');
      const scorer = m.scorers[m.scorers.length - 1];
      if (scorer) {
        text(`${m.teams[scorer.team].club.name} · ${scorer.minute}th minute · the derby erupts`,
          W / 2, 398, 17, '#cfe1f5', 'center', 700);
      }
    } else {
      ctx.fillStyle = 'rgba(6,16,28,0.88)';
      roundRect(W / 2 - 210, 66, 420, 58, 14);
      ctx.fill();
      ctx.strokeStyle = '#ffd94d';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      text(m.banner, W / 2, 88, 24, '#ffd94d', 'center', 900);
      text(m.bannerSub, W / 2, 112, 14, '#eaf2ff', 'center', 700);
    }
  }
  if (S.screen === 'halftime') {
    ctx.fillStyle = 'rgba(4,10,18,0.66)';
    ctx.fillRect(0, 0, W, H);
    statsPanel(W / 2 - 330, 92, 660, 'HALF-TIME · SIDES SWAP');
    text('Second half: you attack the other way. Fresh legs, same derby.', W / 2, 514, 15, '#cfe1f5', 'center', 700);
    button(W / 2 - 150, 538, 300, 54, '▶  SECOND HALF', () => {
      S.screen = 'match';
      resetKickoff(1);
      audio.whistle(1);
    }, { fill: '#e8541e', color: '#ffffff', size: 20, radius: 13 });
  }
  if (S.screen === 'fulltime') {
    ctx.fillStyle = 'rgba(4,10,18,0.66)';
    ctx.fillRect(0, 0, W, H);
    const [a, b] = m.teams;
    const win = a.score > b.score;
    const draw = a.score === b.score;
    const title = m.mode.id === 'cup'
      ? (win ? (S.cup.round === 2 ? 'CUP WINNERS!' : 'THROUGH TO THE NEXT ROUND!') : draw ? 'LEVEL — PENALTIES DECIDE IT' : 'CUP RUN OVER')
      : win ? 'DERBY WINNERS!' : draw ? 'HONOURS EVEN' : 'DERBY DEFEAT';
    statsPanel(W / 2 - 330, 70, 660, `FULL-TIME · ${title}`);
    if (win) drawTrophy(W / 2 - 408, 252, 1.15);
    if (draw && m.mode.id === 'cup') drawTrophy(W / 2 - 408, 252, 0.9);
    let bx = W / 2 - 330;
    const bw = 208;
    if (m.mode.id === 'cup' && draw) {
      button(bx, 492, bw, 52, '⚽  PENALTY SHOOTOUT', () => setupShootout(true),
        { fill: '#e8541e', color: '#ffffff', size: 16, radius: 12 });
    } else if (m.mode.id === 'cup' && win && S.cup.round < 2) {
      button(bx, 492, bw, 52, '▶  NEXT CUP ROUND', () => {
        S.cup.round += 1;
        setupMatch();
        S.screen = 'match';
        audio.whistle(1);
      }, { fill: '#e8541e', color: '#ffffff', size: 16, radius: 12 });
    } else if (m.mode.id === 'cup' && win && S.cup.round === 2) {
      button(bx, 492, bw, 52, '🏆  LIFT IT AGAIN', () => {
        S.cup = { round: 0, alive: true, results: [] };
        setupMatch();
        S.screen = 'match';
        audio.whistle(1);
      }, { fill: '#e8541e', color: '#ffffff', size: 16, radius: 12 });
    } else {
      button(bx, 492, bw, 52, '↻  REMATCH', () => {
        if (m.mode.id === 'cup') S.cup = { round: 0, alive: true, results: [] };
        setupMatch();
        S.screen = 'match';
        audio.whistle(1);
      }, { fill: '#e8541e', color: '#ffffff', size: 17, radius: 12 });
    }
    bx += bw + 18;
    button(bx, 492, bw, 52, '⚽  PENALTIES', () => setupShootout(false), { size: 16, radius: 12 });
    bx += bw + 18;
    button(bx, 492, bw, 52, '☰  MAIN MENU', () => {
      if (m.mode.id === 'cup' && !win) S.cup.alive = false;
      S.screen = 'menu';
      audio.setCrowd(0.05, 0.8);
    }, { size: 16, radius: 12 });
    if (m.mode.id === 'cup') {
      text(`Cup run: ${['Quarter-final', 'Semi-final', 'Final'][S.cup.round]} · ${S.cup.results.filter(Boolean).join('   ·   ')}`,
        W / 2, 574, 14, '#cfe1f5', 'center', 700);
    }
  }
  if (S.paused && (S.screen === 'match' || S.screen === 'restart')) {
    ctx.fillStyle = 'rgba(4,10,18,0.72)';
    ctx.fillRect(0, 0, W, H);
    shadowText('PAUSED', W / 2, 250, 58, '#ffd94d');
    text('WASD move · Shift sprint · J pass/tackle · K through ball · hold Space, release to shoot at the mouse',
      W / 2, 312, 16, '#eaf2ff', 'center', 700);
    text('Q switch player · left-click pass · right-click shoot · M mute · R restart', W / 2, 340, 16, '#cfe1f5', 'center', 700);
    button(W / 2 - 130, 378, 260, 50, '▶  RESUME', () => { S.paused = false; },
      { fill: '#e8541e', color: '#ffffff', size: 19, radius: 12 });
    button(W / 2 - 130, 442, 260, 50, '☰  MAIN MENU', () => { S.paused = false; S.screen = 'menu'; }, { size: 17, radius: 12 });
  }
}

// ---------------------------------------------------------------- shootout view

function drawShootout() {
  const p = S.pens;
  // Stadium backdrop, front-on to the goal.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#081426');
  grad.addColorStop(0.6, '#0d2440');
  grad.addColorStop(1, '#14532a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  if (!crowdCanvas) makeCrowd();
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.drawImage(crowdCanvas, 0, -46);
  ctx.restore();
  // Pitch foreground with penalty spot and box lines in perspective.
  ctx.fillStyle = '#2e8f47';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(150, 470);
  ctx.lineTo(W - 150, 470);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(150, 470);
  ctx.lineTo(W - 150, 470);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(W / 2, 660, 230, 42, 0, Math.PI, Math.PI * 2);
  ctx.stroke();

  const goal = { x: W / 2 - 300, y: 128, w: 600, h: 300 };
  // Net.
  ctx.fillStyle = 'rgba(235,245,255,0.16)';
  ctx.fillRect(goal.x, goal.y, goal.w, goal.h);
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 16; i++) {
    ctx.beginPath();
    ctx.moveTo(goal.x + (goal.w / 16) * i, goal.y);
    ctx.lineTo(goal.x + (goal.w / 16) * i, goal.y + goal.h);
    ctx.stroke();
  }
  for (let i = 1; i < 9; i++) {
    ctx.beginPath();
    ctx.moveTo(goal.x, goal.y + (goal.h / 9) * i);
    ctx.lineTo(goal.x + goal.w, goal.y + (goal.h / 9) * i);
    ctx.stroke();
  }
  // Keeper: a big front-on figure who dives to a zone.
  const keeperClub = p.clubs[1 - p.turn];
  const diveOffset = p.phase === 'aim' ? Math.sin(S.time * 2.4) * 16
    : (p.diveZone - 1) * 205 * clamp(p.ballAnim * 1.6, 0, 1);
  const kx = W / 2 + diveOffset;
  const ky = goal.y + goal.h - 92 - (p.phase !== 'aim' ? Math.sin(clamp(p.ballAnim, 0, 1) * Math.PI) * 34 : 0);
  const tilt = p.phase === 'aim' ? 0 : (p.diveZone - 1) * 0.85 * clamp(p.ballAnim * 1.6, 0, 1);
  ctx.save();
  ctx.translate(kx, ky);
  ctx.rotate(tilt);
  ctx.fillStyle = 'rgba(0,30,8,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 96, 52, 11, 0, 0, 6.29);
  ctx.fill();
  // Legs, shorts, keeper jersey, gloves, head.
  ctx.strokeStyle = '#e8b98d';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 15, 42);
    ctx.lineTo(side * 30, 92);
    ctx.stroke();
  }
  ctx.fillStyle = '#20303c';
  roundRect(-31, 18, 62, 32, 8);
  ctx.fill();
  ctx.fillStyle = '#f2d13d';
  roundRect(-36, -52, 72, 76, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text('1', 0, -16, 30, '#20303c', 'center', 900);
  ctx.strokeStyle = '#e8b98d';
  ctx.lineWidth = 12;
  const armLift = p.phase === 'aim' ? Math.sin(S.time * 3) * 8 : -34;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 34, -38);
    ctx.lineTo(side * 76, -8 + armLift * side * 0.3);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(side * 80, -8 + armLift * side * 0.3, 13, 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = '#e8b98d';
  ctx.beginPath();
  ctx.arc(0, -74, 21, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = '#2b1c10';
  ctx.beginPath();
  ctx.arc(0, -81, 21, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  text(`${keeperClub.short} keeper`, kx, goal.y + goal.h + 22, 14, '#ffffff', 'center', 900);
  // Goal frame over the keeper's gloves.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 9;
  ctx.strokeRect(goal.x, goal.y, goal.w, goal.h);

  // Ball: on the spot, then flying to the target, growing smaller.
  const spot = { x: W / 2, y: 618 };
  let bx = spot.x; let by = spot.y; let br = 21;
  if (p.phase === 'flight' || p.phase === 'result') {
    const t = p.phase === 'result' ? 1 : p.ballAnim;
    const ease = 1 - (1 - t) * (1 - t);
    bx = lerp(spot.x, p.shotPoint.x, ease);
    by = lerp(spot.y, p.shotPoint.y, ease) - Math.sin(ease * Math.PI) * 26;
    br = lerp(21, 10, ease);
  }
  ctx.fillStyle = 'rgba(0,30,8,0.35)';
  ctx.beginPath();
  ctx.ellipse(bx, by + br * 0.95, br * 0.95, br * 0.3, 0, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = '#20303c';
  for (let i = 0; i < 5; i++) {
    const a = S.time * 2 + (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(bx + Math.cos(a) * br * 0.55, by + Math.sin(a) * br * 0.55, br * 0.22, 0, 6.29);
    ctx.fill();
  }
  // Aim reticle.
  if (p.phase === 'aim' && p.turn === 0) {
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 17, 0, 6.29);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mouse.x - 26, mouse.y); ctx.lineTo(mouse.x - 8, mouse.y);
    ctx.moveTo(mouse.x + 8, mouse.y); ctx.lineTo(mouse.x + 26, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - 26); ctx.lineTo(mouse.x, mouse.y - 8);
    ctx.moveTo(mouse.x, mouse.y + 8); ctx.lineTo(mouse.x, mouse.y + 26);
    ctx.stroke();
  }
  if (p.phase === 'aim' && p.turn === 1) {
    // Dive zones.
    for (let z = 0; z < 3; z++) {
      const zx = goal.x + (goal.w / 3) * z;
      ctx.fillStyle = p.diveZone === z ? 'rgba(255,217,77,0.28)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(zx + 4, goal.y + 4, goal.w / 3 - 8, goal.h - 8);
      text(['◀ DIVE LEFT', 'STAY CENTRE', 'DIVE RIGHT ▶'][z], zx + goal.w / 6, goal.y + goal.h - 24,
        15, p.diveZone === z ? '#ffd94d' : '#cfe1f5', 'center', 900);
      S.buttons.push({
        x: zx, y: goal.y, w: goal.w / 3, h: goal.h,
        action: () => { p.diveZone = z; audio.click(); },
      });
    }
    text(`Shot in ${Math.max(0, p.timer).toFixed(1)}s — pick your dive!`, W / 2, 92, 19, '#ffd94d', 'center', 900);
  }

  // Shootout scoreboard with kick pips.
  ctx.fillStyle = 'rgba(6,16,28,0.94)';
  ctx.fillRect(0, 0, W, 66);
  ctx.fillStyle = '#ffd94d';
  ctx.fillRect(0, 66, W, 2.5);
  shadowText('PENALTY SHOOTOUT', W / 2, 24, 25, '#ffd94d');
  [0, 1].forEach((ti) => {
    const club = p.clubs[ti];
    const baseX = ti === 0 ? 70 : W - 70;
    drawCrest(club, baseX, 33, 46);
    text(`${club.short} ${penScore(ti)}`, ti === 0 ? baseX + 42 : baseX - 42, 24, 19, '#ffffff', ti === 0 ? 'left' : 'right', 900);
    const kicks = p.kicks[ti];
    const total = Math.max(5, kicks.length);
    for (let i = 0; i < total; i++) {
      const px2 = ti === 0 ? baseX + 44 + i * 24 : baseX - 44 - i * 24;
      ctx.beginPath();
      ctx.arc(px2, 50, 8, 0, 6.29);
      if (i < kicks.length) {
        ctx.fillStyle = kicks[i] ? '#57d977' : '#e8541e';
        ctx.fill();
        text(kicks[i] ? '✓' : '✗', px2, 50.5, 11, '#ffffff', 'center', 900);
      } else {
        ctx.strokeStyle = '#8fb6dd';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  });
  ctx.fillStyle = 'rgba(6,16,28,0.9)';
  roundRect(W / 2 - 360, H - 52, 720, 40, 12);
  ctx.fill();
  text(p.message, W / 2, H - 32, 17.5, '#ffffff', 'center', 900);
  if (p.phase === 'done') {
    const youWin = penScore(0) > penScore(1);
    if (youWin) drawTrophy(W / 2 + 392, 250, 1.05);
    if (p.fromCup && youWin && S.cup.round < 2) {
      button(W / 2 - 330, 540, 310, 52, '▶  NEXT CUP ROUND', () => {
        S.cup.round += 1;
        setupMatch();
        S.screen = 'match';
        audio.whistle(1);
      }, { fill: '#e8541e', color: '#ffffff', size: 17, radius: 12 });
    } else {
      button(W / 2 - 330, 540, 310, 52, '↻  SHOOT AGAIN', () => setupShootout(false),
        { fill: '#e8541e', color: '#ffffff', size: 17, radius: 12 });
    }
    button(W / 2 + 20, 540, 310, 52, '☰  MAIN MENU', () => {
      if (p.fromCup && !youWin) S.cup.alive = false;
      S.screen = 'menu';
    }, { size: 17, radius: 12 });
  }
}

// ---------------------------------------------------------------- main render

function render() {
  S.buttons = [];
  if (S.screen === 'menu') {
    drawMenu();
  } else if (S.screen === 'shootout') {
    drawShootout();
  } else if (S.match) {
    drawStadium();
    drawPitch();
    // Players sorted by depth so lower ones overlap higher ones.
    const players = [...S.match.teams[0].players, ...S.match.teams[1].players]
      .sort((a, b) => a.y - b.y);
    for (const p of players) drawPlayer(p);
    drawBall();
    drawMatchHud();
    drawOverlays();
  }
  // Confetti and rain ride over everything.
  for (const q of S.particles) {
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(q.rot);
    ctx.fillStyle = q.color;
    ctx.globalAlpha = clamp(q.life, 0, 1);
    ctx.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (S.rain.length) {
    ctx.strokeStyle = 'rgba(190,220,255,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (const r of S.rain) {
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - 5, r.y + 17);
    }
    ctx.stroke();
  }
  if (S.messageTimer > 0) {
    ctx.fillStyle = 'rgba(6,16,28,0.9)';
    roundRect(W / 2 - 190, 58, 380, 38, 11);
    ctx.fill();
    text(S.message, W / 2, 77, 16, '#ffd94d', 'center', 900);
  }
}

function flashMessage(msg) {
  S.message = msg;
  S.messageTimer = 1.6;
}

// ---------------------------------------------------------------- input

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * W,
    y: ((event.clientY - rect.top) / rect.height) * H,
  };
}

canvas.addEventListener('mousemove', (event) => {
  const pt = canvasPoint(event);
  mouse.x = pt.x;
  mouse.y = pt.y;
});

canvas.addEventListener('mousedown', (event) => {
  audio.ensure();
  const pt = canvasPoint(event);
  mouse.x = pt.x;
  mouse.y = pt.y;
  // Buttons first: menus and overlays.
  for (const b of [...S.buttons].reverse()) {
    if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
      b.action();
      return;
    }
  }
  if (S.screen === 'shootout' && S.pens && S.pens.phase === 'aim' && S.pens.turn === 0) {
    takePenalty({ x: pt.x, y: pt.y });
    return;
  }
  if (S.screen !== 'match' || S.paused || S.demo || !S.match) return;
  const m = S.match;
  const owner = m.ball.owner;
  if (event.button === 2) {
    mouse.rightDown = true;
    if (owner && owner.team === 0) doShoot(owner, pt, 0.72);
    return;
  }
  mouse.down = true;
  if (owner && owner.team === 0) {
    doPass(owner, pt, keys.has('shift'));
  } else if (m.selected) {
    doTackle(m.selected);
  }
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
window.addEventListener('mouseup', () => { mouse.down = false; mouse.rightDown = false; });

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  audio.ensure();
  keys.add(key === ' ' ? 'space' : key);
  if (event.repeat) return;
  const m = S.match;
  if (key === 'm') {
    flashMessage(audio.toggleMute() ? 'Sound off' : 'Sound on');
    return;
  }
  if (S.screen === 'menu') {
    if (key === 'enter') startFromMenu();
    if (key === 'arrowleft' || key === 'a') S.menu.club = (S.menu.club + CLUBS.length - 1) % CLUBS.length;
    if (key === 'arrowright' || key === 'd') S.menu.club = (S.menu.club + 1) % CLUBS.length;
    if (S.menu.opp === S.menu.club) S.menu.opp = (S.menu.club + 1) % CLUBS.length;
    return;
  }
  if (S.screen === 'shootout' && S.pens && S.pens.phase === 'aim' && S.pens.turn === 1) {
    if (key === 'a' || key === 'arrowleft') S.pens.diveZone = 0;
    if (key === 's' || key === 'arrowdown') S.pens.diveZone = 1;
    if (key === 'd' || key === 'arrowright') S.pens.diveZone = 2;
    return;
  }
  if (key === 'p' || key === 'escape') {
    if (S.screen === 'match' || S.screen === 'restart') S.paused = !S.paused;
    return;
  }
  if (key === 'r' && m && S.screen !== 'menu') {
    setupMatch();
    S.screen = 'match';
    S.paused = false;
    flashMessage('Match restarted');
    return;
  }
  if (key === 'enter') {
    if (S.screen === 'halftime') { S.screen = 'match'; resetKickoff(1); audio.whistle(1); }
    return;
  }
  if (S.screen !== 'match' || S.paused || S.demo || !m) return;
  const owner = m.ball.owner;
  if (key === 'q' || key === 'tab') {
    event.preventDefault();
    const sorted = m.teams[0].players
      .filter((p) => p.role !== 'GK')
      .sort((a, b) => dist(a, m.ball) - dist(b, m.ball));
    const idx = sorted.indexOf(m.selected);
    m.selected = sorted[(idx + 1) % sorted.length];
    audio.click();
  }
  if ((key === 'j' || key === 'x') && m.selected) {
    if (owner && owner.team === 0) doPass(owner, mouse, false);
    else doTackle(m.selected);
  }
  if ((key === 'k' || key === 'c') && owner && owner.team === 0) {
    doPass(owner, mouse, true);
  }
  if ((key === ' ' || key === 'l') && owner && owner.team === 0) {
    m.charging = true;
    m.charge = 0.12;
  }
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key === ' ' ? 'space' : key);
  const m = S.match;
  if ((key === ' ' || key === 'l') && m && m.charging) {
    m.charging = false;
    if (S.screen === 'match' && !S.paused && m.ball.owner && m.ball.owner.team === 0) {
      doShoot(m.ball.owner, mouse, clamp(m.charge, 0.18, 1));
    }
    m.charge = 0;
  }
});

// ---------------------------------------------------------------- staged shots & self-test

function stageShot(kind) {
  // Real renders of the game's own code, arranged at a telling moment:
  // the same trick the kit starter uses with its ?shot= queries.
  S.menu.club = 0; // Ember Foxes
  S.menu.opp = 1; // North Pier Athletic
  S.menu.tactic = 1; // High Press
  S.menu.mode = 1; // Cup Run
  if (kind === 'menu') {
    S.screen = 'menu';
    return;
  }
  setupMatch();
  const m = S.match;
  m.freeze = true;
  if (kind === 'match') {
    m.elapsed = m.duration * (67.4 / 90);
    m.half = 2;
    m.teams[0].score = 2;
    m.teams[1].score = 1;
    m.teams[0].stats = { shots: 9, onTarget: 5, passes: 84, passesDone: 71, tackles: 7, fouls: 3, corners: 4, saves: 3, possession: 58 };
    m.teams[1].stats = { shots: 6, onTarget: 3, passes: 66, passesDone: 52, tackles: 9, fouls: 5, corners: 2, saves: 4, possession: 42 };
    m.scorers = [
      { team: 0, name: 'S. Adeyemi', minute: 23, assist: 'J. Park' },
      { team: 1, name: 'F. Hartley', minute: 41, assist: null },
      { team: 0, name: 'K. Brennan', minute: 58, assist: 'D. Mercer' },
    ];
    m.commentary = [
      { minute: 67, text: 'Adeyemi drives into the box — the derby is stretched wide open!' },
      { minute: 66, text: 'North Pier are throwing men forward now.' },
    ];
    // Second half: Foxes attack left. Stage a break toward the left goal.
    placeAtFormation();
    const spots = [
      // Foxes (team 0)
      [1128, 356], [980, 250], [990, 470], [820, 210], [760, 430], [470, 300], [330, 392],
      // North Pier (team 1)
      [140, 356], [300, 262], [286, 452], [520, 196], [560, 500], [880, 300], [920, 430],
    ];
    let idx = 0;
    for (const team of m.teams) {
      for (const p of team.players) {
        p.x = spots[idx][0]; p.y = spots[idx][1];
        p.vx = attackDir(p.team) * 90; p.vy = rand(-24, 24);
        p.facing = attackDir(p.team) === 1 ? 0 : Math.PI;
        idx += 1;
      }
    }
    const carrier = m.teams[0].players[5];
    carrier.facing = Math.PI + 0.18;
    m.ball.owner = carrier;
    m.ball.x = carrier.x - 17;
    m.ball.y = carrier.y + 4;
    m.selected = carrier;
    mouse.x = 150;
    mouse.y = 330;
    S.screen = 'match';
    return;
  }
  if (kind === 'goal') {
    m.elapsed = m.duration * (78.2 / 90);
    m.half = 2;
    m.teams[0].score = 2;
    m.teams[1].score = 1;
    m.scorers = [
      { team: 0, name: 'S. Adeyemi', minute: 23, assist: 'J. Park' },
      { team: 1, name: 'F. Hartley', minute: 41, assist: null },
    ];
    m.commentary = [{ minute: 78, text: 'Brennan buries it! Limbs everywhere in the away end!' }];
    placeAtFormation();
    const scorer = m.teams[0].players[6];
    scorer.x = 240; scorer.y = 470; scorer.celebrate = 3;
    m.ball.owner = null;
    m.ball.x = PITCH.x + 12;
    m.ball.y = PITCH.cy - 26;
    m.ball.assistFrom = m.teams[0].players[4];
    goalScored(0, scorer);
    m.stateTimer = 99;
    return;
  }
  if (kind === 'fulltime') {
    m.elapsed = m.duration;
    m.half = 2;
    m.teams[0].score = 3;
    m.teams[1].score = 1;
    m.teams[0].stats = { shots: 13, onTarget: 7, passes: 132, passesDone: 112, tackles: 11, fouls: 5, corners: 6, saves: 4, possession: 61 };
    m.teams[1].stats = { shots: 8, onTarget: 4, passes: 98, passesDone: 79, tackles: 14, fouls: 8, corners: 3, saves: 5, possession: 39 };
    m.scorers = [
      { team: 0, name: 'S. Adeyemi', minute: 23, assist: 'J. Park' },
      { team: 1, name: 'F. Hartley', minute: 41, assist: null },
      { team: 0, name: 'K. Brennan', minute: 58, assist: 'D. Mercer' },
      { team: 0, name: 'K. Brennan', minute: 78, assist: 'J. Park' },
    ];
    m.commentary = [{ minute: 90, text: 'Full-time! The Ember Foxes lift the Golden Boot!' }];
    S.cup = { round: 2, alive: true, results: ['FOX 2–0 HAR', 'FOX 1–1 VER (pens 4–2)', 'FOX 3–1 NPA'] };
    placeAtFormation();
    S.screen = 'fulltime';
    spawnConfetti(m.teams[0].club.primary, '#ffd94d');
    return;
  }
  if (kind === 'pens') {
    setupShootout(true);
    S.pens.kicks = [[true, true, false, true], [true, false, true]];
    S.pens.turn = 1;
    S.pens.phase = 'aim';
    S.pens.timer = 2.4;
    S.pens.diveZone = 2;
    S.pens.message = 'Their kick — click a side of the goal, or press A / D, to dive';
    return;
  }
  S.screen = 'menu';
}

function runSelfTest() {
  // AI against AI for a full two-minute match, fast-forwarded, to prove
  // a match can be played to a finish with goals, restarts and a result.
  S.demo = true;
  S.menu.len = 1;
  setupMatch();
  S.screen = 'match';
  const dt = 1 / 30;
  let guard = 0;
  while (S.screen !== 'fulltime' && guard < 30000) {
    S.time += dt;
    if (S.screen === 'halftime') {
      S.screen = 'match';
      resetKickoff(1);
    }
    updateMatch(dt);
    guard += 1;
  }
  const m = S.match;
  const result = {
    screen: S.screen,
    steps: guard,
    score: [m.teams[0].score, m.teams[1].score],
    shots: [m.teams[0].stats.shots, m.teams[1].stats.shots],
    passes: [m.teams[0].stats.passes, m.teams[1].stats.passes],
    scorers: m.scorers,
  };
  const el = document.getElementById('test-result');
  el.textContent = JSON.stringify(result);
  document.title = `SELFTEST ${JSON.stringify(result)}`;
  window.__derbySelfTest = result;
}

// ---------------------------------------------------------------- boot & loop

if (params.has('selftest')) {
  runSelfTest();
} else if (S.shotMode) {
  stageShot(S.shotMode);
} else if (S.demo) {
  setupMatch();
  S.screen = 'match';
} else {
  S.screen = 'menu';
}
window.__derby = S;

let lastTs = performance.now();
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  S.time += dt;
  if (S.messageTimer > 0) S.messageTimer -= dt;
  const frozen = S.match && S.match.freeze && S.shotMode;
  if (!frozen) {
    if (S.screen === 'shootout') updateShootout(dt);
    else updateMatch(dt);
  }
  updateParticles(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
