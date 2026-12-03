// The race's rules and state, with no drawing and no browser in it: the player's car, three
// AI rivals on the racing line, lap counting with checkpoint order, boost pads, oil slicks and
// particles. step() advances one fixed step and returns what happened as bit flags, so the
// caller can react without the world knowing about screens or sound. Nothing here allocates
// after createWorld returns (particles reuse a fixed pool).

import { AI_CARS, BOOSTS, BOOST_COOLDOWN, BOOST_SPEED, CAR, LAPS, OILS, OIL_SPIN_TIME, STEP } from './config.js';
import { createTrack } from './track.js';

export const EVENT_CHECKPOINT = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_BOOST = 8;
export const EVENT_OIL = 16;
export const EVENT_BUMP = 32;

const PI2 = Math.PI * 2;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= PI2;
  while (d < -Math.PI) d += PI2;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createWorld(random) {
  const track = createTrack();
  const lapLen = track.length;

  const player = {
    x: 0, y: 0, angle: 0, speed: 0,
    s: 0, hint: 0, progress: 0, lap: 1,
    offTrack: false, spin: 0, boostTimer: 0, boostCooldown: 0, bumpCooldown: 0,
    nextCheckpoint: 1, finished: false, finishTime: 0,
  };
  const ai = AI_CARS.map((spec, i) => ({
    spec,
    x: 0, y: 0, angle: 0, speed: 0,
    s: -40 - i * 34, progress: -40 - i * 34, lap: 1,
    wobble: random() * PI2,
  }));
  const particles = [];
  for (let i = 0; i < 160; i += 1) particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, color: '#ffffff' });
  const state = {
    track, player, ai, particles,
    raceTime: 0, lapStart: 0, lapTimes: [], bestLap: 0,
    running: false, countdown: 0,
  };

  function gridSpot(index, total) {
    // Staggered grid: two columns behind the line, player on pole (front left).
    const row = Math.floor(index / 2);
    const col = index % 2;
    const s = -26 - row * 44;
    const off = (col === 0 ? -24 : 24);
    return { s, off };
  }

  function placeCar(car, s, off) {
    const p = track.pointAt(s, { x: 0, y: 0 });
    const n = track.normalAt(s, { x: 0, y: 0 });
    const t = track.tangentAt(s, { x: 0, y: 0 });
    car.x = p.x + n.x * off;
    car.y = p.y + n.y * off;
    car.angle = Math.atan2(t.y, t.x);
  }

  function reset() {
    const grid = gridSpot(0, 4);
    placeCar(player, grid.s, grid.off);
    player.speed = 0;
    player.s = grid.s;
    player.hint = track.indexAt(grid.s);
    player.progress = grid.s;
    player.lap = 1;
    player.offTrack = false;
    player.spin = 0;
    player.boostTimer = 0;
    player.boostCooldown = 0;
    player.bumpCooldown = 0;
    player.nextCheckpoint = 1;
    player.finished = false;
    player.finishTime = 0;
    for (let i = 0; i < ai.length; i += 1) {
      const spot = gridSpot(i + 1, 4);
      placeCar(ai[i], spot.s, spot.off);
      ai[i].s = spot.s;
      ai[i].progress = spot.s;
      ai[i].lap = 1;
      ai[i].speed = 0;
    }
    for (const p of particles) p.active = false;
    state.raceTime = 0;
    state.lapStart = 0;
    state.lapTimes = [];
    state.bestLap = 0;
    state.running = false;
    state.countdown = 0;
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.max = life; p.size = size; p.color = color;
      return;
    }
  }

  function burst(x, y, n, color, speed) {
    for (let i = 0; i < n; i += 1) {
      const a = random() * PI2;
      const v = speed * (0.4 + random() * 0.6);
      spawnParticle(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.35 + random() * 0.3, 2 + random() * 3, color);
    }
  }

  function stepParticles(dt) {
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }
  }

  function boostPadAt(s, x, y) {
    for (const b of BOOSTS) {
      const bs = b.at * lapLen;
      let d = Math.abs(track.wrapS(s) - bs);
      d = Math.min(d, lapLen - d);
      if (d > 34) continue;
      const p = track.pointAt(bs, { x: 0, y: 0 });
      const n = track.normalAt(bs, { x: 0, y: 0 });
      const px = p.x + n.x * b.offset;
      const py = p.y + n.y * b.offset;
      if (Math.hypot(x - px, y - py) < 34) return b;
    }
    return null;
  }

  function oilAt(x, y) {
    for (const o of OILS) {
      const p = track.pointAt(o.at * lapLen, { x: 0, y: 0 });
      const n = track.normalAt(o.at * lapLen, { x: 0, y: 0 });
      const ox = p.x + n.x * o.offset;
      const oy = p.y + n.y * o.offset;
      if (Math.hypot(x - ox, y - oy) < o.radius) return o;
    }
    return null;
  }

  /**
   * One fixed step. `input` is { steer: -1..1, throttle: 0..1, brake: 0..1 }.
   * With `demo` set the player holds the racing line (title backdrop) and nothing scores.
   */
  function step(dt, input, demo) {
    let events = 0;
    if (state.running && !player.finished) state.raceTime += dt;

    // --- player ---
    const prevProgress = player.progress;
    if (!demo && !player.finished) {
      if (player.spin > 0) {
        player.spin -= dt;
        player.angle += 3.4 * dt;
        player.speed *= 1 - 1.6 * dt;
      } else {
        const steerAuthority = clamp(Math.abs(player.speed) / 140, 0.25, 1);
        player.angle += input.steer * CAR.steerRate * steerAuthority * dt * (player.speed >= 0 ? 1 : -1);
      }
      const top = player.offTrack ? CAR.grassSpeed : CAR.topSpeed;
      if (input.throttle > 0) player.speed += CAR.accel * input.throttle * dt;
      if (input.brake > 0) {
        player.speed -= (player.speed > 5 ? CAR.brake : CAR.accel * 0.7) * input.brake * dt;
      }
      // Rolling drag, stronger off the asphalt.
      player.speed -= player.speed * (player.offTrack ? 0.9 : 0.22) * dt;
      if (player.boostTimer > 0) {
        player.boostTimer -= dt;
        player.speed += BOOST_SPEED * dt;
      }
      if (player.boostCooldown > 0) player.boostCooldown -= dt;
      if (player.bumpCooldown > 0) player.bumpCooldown -= dt;
      player.speed = clamp(player.speed, -CAR.reverseTop, top + (player.boostTimer > 0 ? BOOST_SPEED * 0.55 : 0));
      player.x += Math.cos(player.angle) * player.speed * dt;
      player.y += Math.sin(player.angle) * player.speed * dt;

      const near = track.nearest(player.x, player.y, player.hint);
      player.hint = near.index;
      player.s = near.s;
      player.offTrack = near.dist > track.half - 6;
      // Unwrapped progress along the loop; clamped so a nearest-sample glitch cannot skip a lap.
      let delta = near.s - track.wrapS(prevProgress);
      if (delta > lapLen / 2) delta -= lapLen;
      if (delta < -lapLen / 2) delta += lapLen;
      delta = clamp(delta, -40, 40);
      player.progress += delta;
      if (player.offTrack && Math.abs(player.speed) > 120 && random() < 0.6) {
        spawnParticle(player.x - Math.cos(player.angle) * 18, player.y - Math.sin(player.angle) * 18,
          (random() - 0.5) * 40, (random() - 0.5) * 40, 0.5, 3 + random() * 3, '#7a8a6a');
      }

      // Checkpoints: quarters of the lap must be passed in order before the line counts.
      const quarter = lapLen / 4;
      const lapBase = (player.lap - 1) * lapLen;
      while (player.nextCheckpoint <= 3 && player.progress >= lapBase + player.nextCheckpoint * quarter) {
        player.nextCheckpoint += 1;
        events |= EVENT_CHECKPOINT;
      }
      if (player.nextCheckpoint >= 4 && player.progress >= lapBase + lapLen) {
        const lapTime = state.raceTime - state.lapStart;
        state.lapTimes.push(lapTime);
        if (state.bestLap === 0 || lapTime < state.bestLap) state.bestLap = lapTime;
        state.lapStart = state.raceTime;
        events |= EVENT_LAP;
        if (player.lap >= LAPS) {
          player.finished = true;
          player.finishTime = state.raceTime;
          events |= EVENT_FINISH;
        } else {
          player.lap += 1;
          player.nextCheckpoint = 1;
        }
      }

      if (player.boostCooldown <= 0) {
        const pad = boostPadAt(player.s, player.x, player.y);
        if (pad) {
          player.boostTimer = 0.9;
          player.boostCooldown = BOOST_COOLDOWN;
          burst(player.x, player.y, 14, '#39d0d8', 160);
          events |= EVENT_BOOST;
        }
      }
      if (player.spin <= 0) {
        const oil = oilAt(player.x, player.y);
        if (oil && Math.abs(player.speed) > 90) {
          player.spin = OIL_SPIN_TIME;
          burst(player.x, player.y, 10, '#14100c', 120);
          events |= EVENT_OIL;
        }
      }
    }

    // --- AI rivals: follow the centreline with a wandering offset and mild rubber-banding ---
    for (const car of ai) {
      if (!state.running || player.finished) {
        // On the title screen they circulate slowly as a backdrop; after the finish they coast.
        if (demo) {
          car.s += 120 * dt;
        } else if (player.finished) {
          car.s += Math.max(0, car.speed) * dt * 0.4;
        }
      } else {
        const gap = player.progress - car.progress;
        const band = clamp(gap * 0.02, -0.08, 0.1);
        // Rivals lift off the throttle for bends, like a driver would.
        const a1 = track.tangentAt(track.wrapS(car.s) + 40, { x: 0, y: 0 });
        const a2 = track.tangentAt(track.wrapS(car.s) + 170, { x: 0, y: 0 });
        let bend = Math.atan2(a2.y, a2.x) - Math.atan2(a1.y, a1.x);
        while (bend > Math.PI) bend -= Math.PI * 2;
        while (bend < -Math.PI) bend += Math.PI * 2;
        const corner = Math.abs(bend) > 0.55 ? 0.62 : Math.abs(bend) > 0.3 ? 0.8 : 1;
        const target = car.spec.topSpeed * corner * (1 + band);
        car.speed += clamp(target - car.speed, -260 * dt, 200 * dt);
        car.s += car.speed * dt;
        car.progress = car.s;
      }
      const wob = Math.sin(state.raceTime * 0.7 + car.wobble) * 14;
      const off = car.spec.offset + wob;
      placeCar(car, track.wrapS(car.s), off);
      car.angle = Math.atan2(track.tangentAt(track.wrapS(car.s), { x: 0, y: 0 }).y, track.tangentAt(track.wrapS(car.s), { x: 0, y: 0 }).x);
    }

    // --- collisions: player vs rivals. One contact costs speed once (a short cooldown
    // keeps a long overlap from draining speed every step); the rival loses a little
    // speed too, so the player can shove past instead of grinding behind it. ---
    if (!demo && !player.finished) {
      for (const car of ai) {
        const dx = player.x - car.x;
        const dy = player.y - car.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.01 && d < CAR.radius + 18) {
          const overlap = CAR.radius + 18 - d;
          player.x += (dx / d) * (overlap + 2);
          player.y += (dy / d) * (overlap + 2);
          if (player.bumpCooldown <= 0) {
            player.speed *= 0.8;
            car.speed *= 0.94;
            player.bumpCooldown = 0.5;
            burst(player.x, player.y, 8, '#f2c94c', 140);
            events |= EVENT_BUMP;
          }
        }
      }
    }

    stepParticles(dt);
    return events;
  }

  /** Rank of the player (1..4) by total progress along the loop. */
  function position() {
    let rank = 1;
    for (const car of ai) if (car.progress > player.progress) rank += 1;
    return rank;
  }

  reset();
  return { state, track, reset, step, position, angleDiff };
}
