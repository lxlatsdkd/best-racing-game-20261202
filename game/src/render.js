// Drawing only: the world's state and the current screen in, pixels out. The whole 1280x720
// circuit is on screen at once (a Micro Machines view), so one screenshot shows the track, the
// cars, the lap counter, the speed and the finish line together. The static circuit is painted
// once to an offscreen canvas; each frame draws that, then the cars, particles, HUD and panels.

import { BOOSTS, CAR, FIELD, FONT, LAPS, OILS, PALETTE } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISH = 'finish';

const TAU = Math.PI * 2;

function fmtTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const t = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(t).padStart(3, '0')}`;
}

function fmtLap(ms) {
  if (!ms || ms <= 0) return '--:--.--';
  const total = Math.floor(ms);
  const s = Math.floor(total / 1000);
  const t = Math.floor((total % 1000) / 10);
  return `${s}.${String(t).padStart(2, '0')}`;
}

export function createRenderer(canvas, random) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  const bg = document.createElement('canvas');
  bg.width = FIELD.width;
  bg.height = FIELD.height;
  let bgTrack = null;

  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `700 ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = baseline || 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function paintBackground(track) {
    const b = bg.getContext('2d');
    b.fillStyle = PALETTE.grass;
    b.fillRect(0, 0, FIELD.width, FIELD.height);
    // Grass mottling from the seeded random: same seed, same circuit every time.
    for (let i = 0; i < 900; i += 1) {
      b.fillStyle = random() < 0.5 ? PALETTE.grassDark : PALETTE.grassLight;
      b.globalAlpha = 0.25 + random() * 0.3;
      const r = 4 + random() * 16;
      b.beginPath();
      b.arc(random() * FIELD.width, random() * FIELD.height, r, 0, TAU);
      b.fill();
    }
    b.globalAlpha = 1;
    const pts = track.points;
    const path = () => {
      b.beginPath();
      b.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i += 1) b.lineTo(pts[i][0], pts[i][1]);
      b.closePath();
    };
    // Curbs: a wide dashed stroke peeking out from under the asphalt.
    b.lineJoin = 'round';
    b.lineCap = 'round';
    b.setLineDash([26, 26]);
    b.strokeStyle = PALETTE.curbA;
    b.lineWidth = 122;
    path();
    b.stroke();
    b.strokeStyle = PALETTE.curbB;
    b.lineDashOffset = 26;
    path();
    b.stroke();
    b.setLineDash([]);
    b.lineDashOffset = 0;
    // Asphalt.
    b.strokeStyle = PALETTE.asphaltEdge;
    b.lineWidth = 114;
    path();
    b.stroke();
    b.strokeStyle = PALETTE.asphalt;
    b.lineWidth = 106;
    path();
    b.stroke();
    // Centre dashed line.
    b.strokeStyle = 'rgba(245,245,245,0.55)';
    b.lineWidth = 3;
    b.setLineDash([20, 26]);
    path();
    b.stroke();
    b.setLineDash([]);
    // Start/finish: a checkered band across the track at s = 0.
    const p0 = track.pointAt(0, { x: 0, y: 0 });
    const t0 = track.tangentAt(0, { x: 0, y: 0 });
    const n0 = track.normalAt(0, { x: 0, y: 0 });
    const cell = 13;
    const cols = 8;
    const rows = 2;
    b.save();
    b.translate(p0.x, p0.y);
    b.rotate(Math.atan2(t0.y, t0.x));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        b.fillStyle = (r + c) % 2 === 0 ? PALETTE.startLight : PALETTE.startDark;
        b.fillRect(-cell, -53 + c * cell, cell, cell);
      }
    }
    b.restore();
    // Boost pads: cyan chevrons on the asphalt.
    for (const pad of BOOSTS) {
      const p = track.pointAt(pad.at * track.length, { x: 0, y: 0 });
      const t = track.tangentAt(pad.at * track.length, { x: 0, y: 0 });
      const n = track.normalAt(pad.at * track.length, { x: 0, y: 0 });
      const cx = p.x + n.x * pad.offset;
      const cy = p.y + n.y * pad.offset;
      b.save();
      b.translate(cx, cy);
      b.rotate(Math.atan2(t.y, t.x));
      b.strokeStyle = PALETTE.boost;
      b.lineWidth = 6;
      b.lineCap = 'round';
      for (let k = -1; k <= 1; k += 1) {
        b.beginPath();
        b.moveTo(-14 + k * 12, -16);
        b.lineTo(2 + k * 12, 0);
        b.lineTo(-14 + k * 12, 16);
        b.stroke();
      }
      b.restore();
    }
    // Oil slicks: dark glossy blobs.
    for (const oil of OILS) {
      const p = track.pointAt(oil.at * track.length, { x: 0, y: 0 });
      const n = track.normalAt(oil.at * track.length, { x: 0, y: 0 });
      const cx = p.x + n.x * oil.offset;
      const cy = p.y + n.y * oil.offset;
      b.fillStyle = PALETTE.oil;
      b.beginPath();
      b.ellipse(cx, cy, oil.radius, oil.radius * 0.62, 0.4, 0, TAU);
      b.fill();
      b.fillStyle = 'rgba(120,110,90,0.5)';
      b.beginPath();
      b.ellipse(cx - 6, cy - 5, oil.radius * 0.4, oil.radius * 0.2, 0.4, 0, TAU);
      b.fill();
    }
    bgTrack = track;
  }

  function drawCar(x, y, angle, color, dark, name, boosting, ghost) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    if (ghost) context.globalAlpha = 0.45;
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(-CAR.length / 2 + 2, -CAR.width / 2 + 3, CAR.length, CAR.width, 8);
    context.fill();
    // Wheels.
    context.fillStyle = '#101010';
    const wy = CAR.width / 2 - 3;
    context.fillRect(-CAR.length / 2 + 4, -wy - 4, 12, 7);
    context.fillRect(-CAR.length / 2 + 4, wy - 3, 12, 7);
    context.fillRect(CAR.length / 2 - 16, -wy - 4, 12, 7);
    context.fillRect(CAR.length / 2 - 16, wy - 3, 12, 7);
    // Body.
    context.fillStyle = color;
    roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 8);
    context.fill();
    // Nose stripe and cabin.
    context.fillStyle = dark;
    roundRect(-CAR.length / 2 + 6, -CAR.width / 2 + 4, 10, CAR.width - 8, 4);
    context.fill();
    context.fillStyle = '#20262e';
    roundRect(-4, -CAR.width / 2 + 5, 16, CAR.width - 10, 5);
    context.fill();
    // Headlights.
    context.fillStyle = '#fff6c9';
    context.fillRect(CAR.length / 2 - 2, -CAR.width / 2 + 4, 3, 4);
    context.fillRect(CAR.length / 2 - 2, CAR.width / 2 - 8, 3, 4);
    // Boost flame.
    if (boosting) {
      context.fillStyle = '#ffcf3d';
      context.beginPath();
      context.moveTo(-CAR.length / 2, -6);
      context.lineTo(-CAR.length / 2 - 16 - Math.random() * 8, 0);
      context.lineTo(-CAR.length / 2, 6);
      context.closePath();
      context.fill();
    }
    context.restore();
    if (name) {
      context.font = `700 13px ${FONT}`;
      context.fillStyle = 'rgba(242,244,239,0.9)';
      context.textAlign = 'center';
      context.textBaseline = 'bottom';
      context.fillText(name, x, y - CAR.width / 2 - 6);
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life / p.max) * 0.8;
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawHud(state, info) {
    const player = state.player;
    const speedKmh = Math.round(Math.abs(player.speed) * 0.9);
    // Top-left: lap and position.
    text(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 24, 44, 34, PALETTE.text, 'left', 'top');
    text(`P${info.position} / 4`, 24, 84, 24, info.position === 1 ? PALETTE.gold : PALETTE.muted, 'left', 'top');
    // Top-centre: times. After the finish, the lap readout shows the last lap, not 0:00.
    const lastLap = state.lapTimes.length > 0 ? state.lapTimes[state.lapTimes.length - 1] : 0;
    const lapMs = (player.finished ? lastLap : state.raceTime - state.lapStart) * 1000;
    text(fmtTime(state.raceTime * 1000), FIELD.width / 2, 44, 30, PALETTE.text, 'center', 'top');
    text(`LAP ${fmtLap(lapMs)}   BEST ${fmtLap(state.bestLap * 1000)}`, FIELD.width / 2, 80, 20, PALETTE.muted, 'center', 'top');
    // Top-right: speed.
    text(String(speedKmh), FIELD.width - 24, 52, 52, PALETTE.text, 'right', 'top');
    text('km/h', FIELD.width - 24, 92, 18, PALETTE.muted, 'right', 'top');
    // Off-track warning.
    if (player.offTrack && !player.finished) {
      const blink = Math.floor(performance.now() / 300) % 2 === 0;
      if (blink) text('OFF TRACK — SLOW!', FIELD.width / 2, 128, 26, PALETTE.danger, 'center', 'top');
    }
    // Bottom hint.
    text('Arrows / WASD drive · P pause · M mute', 24, FIELD.height - 18, 16, 'rgba(242,244,239,0.55)', 'left', 'alphabetic');
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 640;
    const lineH = 34;
    const height = 150 + lines.length * lineH + 74;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(10,14,10,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 14);
    context.fill();
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(x, y, width, height, 14);
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 76, 46, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 132 + i * lineH, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 23, PALETTE.gold, 'center');
  }

  function drawCountdown(n) {
    const label = n > 0 ? String(n) : 'GO!';
    const size = n > 0 ? 150 : 170;
    context.font = `700 ${size}px ${FONT}`;
    context.fillStyle = n > 0 ? PALETTE.text : PALETTE.gold;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, FIELD.width / 2, FIELD.height / 2 - 40);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function draw(state, screen, info) {
    if (bgTrack !== state.track) paintBackground(state.track);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.drawImage(bg, 0, 0);
    drawParticles(state);
    // AI rivals first, player on top.
    for (const car of state.ai) {
      drawCar(car.x, car.y, car.angle, car.spec.color, '#00000055', car.spec.name, false, false);
    }
    const p = state.player;
    drawCar(p.x, p.y, p.angle, PALETTE.player, PALETTE.playerDark, 'YOU', p.boostTimer > 0, false);

    if (screen === SCREEN_TITLE) {
      const best = info.bestMs > 0 ? `Best race  ${fmtTime(info.bestMs)}` : 'No race yet — set the first time.';
      drawPanel('EMBER CIRCUIT', [
        '3 laps against 3 rivals. First across the line wins.',
        'Steer with ← → or A D, throttle with ↑ or W, brake with ↓ or S.',
        'Cyan chevrons boost you. Black oil spins you. Grass slows you down.',
        best,
      ], 'Press Space or click to start', PALETTE.gold);
      return;
    }
    drawHud(state, info);
    if (screen === SCREEN_COUNTDOWN) drawCountdown(info.countdown);
    else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The rivals are waiting.'], 'Press P to resume', PALETTE.panelEdge);
    } else if (screen === SCREEN_FINISH) {
      const lines = [
        `Finished P${info.position} of 4 — total ${fmtTime(p.finishTime * 1000)}`,
        `Best lap ${fmtLap(state.bestLap * 1000)}  ·  Laps: ${state.lapTimes.map((t) => fmtLap(t * 1000)).join('  ')}`,
        info.bestMs > 0 ? `Your best race: ${fmtTime(info.bestMs)}` : '',
      ];
      drawPanel(info.position === 1 ? 'YOU WIN!' : 'Race over', lines, 'Press Space or click to race again', info.position === 1 ? PALETTE.gold : PALETTE.panelEdge);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, fmtTime, fmtLap };
}
