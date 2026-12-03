// The screenshot scenes behind ?shot=start|play|action|finish. Each one plays the real rules
// forward from a fresh world for a fixed time, steered by a simple autopilot (look ahead on the
// racing line, slow for bends, dodge the oil), so the frame is what a short race really looks
// like and the same seed always gives the same frame.
import { BOOSTS, LAPS, OILS, STEP } from './config.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_FINISH, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 18;
const ACTION_SECONDS = 26;
const FINISH_LIMIT_SECONDS = 150;
const SAMPLE = 1 / 30;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Steer toward a lookahead point on the racing line, slow for bends, dodge oil slicks. */
export function autopilot(state, track) {
  const p = state.player;
  const look = 55 + Math.abs(p.speed) * 0.3;
  const ahead = p.s + look;
  const target = track.pointAt(ahead, { x: 0, y: 0 });
  const normal = track.normalAt(ahead, { x: 0, y: 0 });
  // If an oil slick sits on the line ahead, aim for the other side of the track.
  let off = 0;
  for (const oil of OILS) {
    const os = oil.at * track.length;
    let d = Math.abs(track.wrapS(ahead) - os);
    d = Math.min(d, track.length - d);
    if (d < 110) off = oil.offset >= 0 ? -30 : 30;
  }
  // If a rival is parked on the line just ahead, pass on the side with more room.
  if (off === 0) {
    for (const car of state.ai) {
      const gap = car.progress - p.progress;
      if (gap > -10 && gap < 150) {
        const lateral = (car.x - p.x) * normal.x + (car.y - p.y) * normal.y;
        if (Math.abs(lateral) < 42) {
          off = lateral >= 0 ? -34 : 34;
          break;
        }
      }
    }
  }
  const tx = target.x + normal.x * off;
  const ty = target.y + normal.y * off;
  const want = Math.atan2(ty - p.y, tx - p.x);
  let diff = want - p.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = clamp(diff * 2.4, -1, 1);
  // How much the track bends in the next stretch decides the target speed. The window
  // starts far enough ahead that the car can brake before the bend arrives.
  const a1 = track.tangentAt(p.s + 60, { x: 0, y: 0 });
  const a2 = track.tangentAt(p.s + 280, { x: 0, y: 0 });
  let bend = Math.atan2(a2.y, a2.x) - Math.atan2(a1.y, a1.x);
  while (bend > Math.PI) bend -= Math.PI * 2;
  while (bend < -Math.PI) bend += Math.PI * 2;
  bend = Math.abs(bend);
  const targetSpeed = bend > 0.65 ? 220 : bend > 0.38 ? 310 : 430;
  let throttle = 0;
  let brake = 0;
  if (Math.abs(diff) > 0.7 && Math.abs(p.speed) > 230) brake = 1;
  else if (p.speed < targetSpeed) throttle = 1;
  else if (p.speed > targetSpeed + 30) brake = 0.5;
  return { steer, throttle, brake };
}

function drive(state, track, seconds, world) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = world.step(STEP, autopilot(state, track), false);
    if (events & EVENT_FINISH) return true;
  }
  return state.player.finished;
}

/**
 * Set `world` to the named scene (start, play, action or finish; any other name is start)
 * and return the screen to draw over it.
 */
export function stageShot(name, world) {
  const state = world.state;
  const track = world.track;
  world.reset();
  if (name !== 'play' && name !== 'action' && name !== 'finish') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, { steer: 0, throttle: 0, brake: 0 }, true);
    return { screen: SCREEN_TITLE };
  }
  state.running = true;
  state.countdown = 0;
  if (name === 'play') {
    drive(state, track, PLAY_SECONDS, world);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'action') {
    drive(state, track, ACTION_SECONDS, world);
    return { screen: SCREEN_PLAY };
  }
  drive(state, track, FINISH_LIMIT_SECONDS, world);
  return { screen: state.player.finished ? SCREEN_FINISH : SCREEN_PLAY };
}

// Keep the imported lap count honest: a finish shot always means LAPS laps are done.
export const SHOT_LAPS = LAPS;
export const SHOT_BOOSTS = BOOSTS;
