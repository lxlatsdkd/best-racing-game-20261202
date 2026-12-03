// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The race
// moves between five screens: title, countdown, play, paused and finish.
//
// ?seed=N fixes the track decoration and AI wobble. ?shot=start|play|action|finish (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. window.__game exposes live state for testing.
import { BEST_KEY, CAR, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BOOST, EVENT_BUMP, EVENT_CHECKPOINT, EVENT_FINISH, EVENT_LAP, EVENT_OIL } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_FINISH, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot, autopilot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
const COUNTDOWN_SECONDS = 3;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
// ?demo=auto hands the wheel to the same autopilot the screenshot scenes use: a demo
// mode for attract screens and automated checks. Normal play never sets it.
const demoAuto = params.get('demo') === 'auto';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, createRandom(seed ^ 0x9e3779b9));
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, {
      bestMs: readBest(),
      position: world.position(),
      countdown: 0,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let bestMs = readBest();
  let countdownLeft = 0;
  let countdownShown = 0;
  let accumulator = 0;
  let last = performance.now();

  // Live state for automated checks (harmless in play).
  window.__game = {
    screen: () => screen,
    lap: () => world.state.player.lap,
    speed: () => world.state.player.speed,
    raceTime: () => world.state.raceTime,
    finished: () => world.state.player.finished,
    position: () => world.position(),
    progress: () => world.state.player.progress,
    bestMs: () => bestMs,
  };

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset();
    accumulator = 0;
    countdownLeft = COUNTDOWN_SECONDS;
    countdownShown = COUNTDOWN_SECONDS + 1;
    screen = SCREEN_COUNTDOWN;
    announce('Get ready.');
  }

  function beginDriving() {
    world.state.running = true;
    screen = SCREEN_PLAY;
    audio.beep(true);
    announce('Go!');
  }

  function endRace() {
    screen = SCREEN_FINISH;
    audio.fanfare();
    audio.engine(0, false, false);
    const totalMs = Math.round(world.state.player.finishTime * 1000);
    if (bestMs === 0 || totalMs < bestMs) {
      bestMs = totalMs;
      saveBest(bestMs);
    }
    announce(`Finished. Total ${renderer.fmtTime(totalMs)}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_FINISH)) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.engine(0, false, false);
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { steer: 0, throttle: 0, brake: 0 }, true);
      return;
    }
    if (screen === SCREEN_COUNTDOWN) {
      countdownLeft -= STEP;
      const shown = Math.ceil(countdownLeft);
      if (shown !== countdownShown && shown > 0) {
        countdownShown = shown;
        audio.beep(false);
      }
      world.step(STEP, { steer: 0, throttle: 0, brake: 0 }, true);
      if (countdownLeft <= 0) beginDriving();
      return;
    }
    const inputState = demoAuto
      ? autopilot(world.state, world.track)
      : { steer: input.steer(), throttle: input.throttle(), brake: input.brake() };
    const events = world.step(STEP, inputState, false);
    const p = world.state.player;
    if (events & EVENT_CHECKPOINT) audio.chime();
    if (events & EVENT_BOOST) audio.boost();
    if (events & EVENT_OIL) audio.thud();
    if (events & EVENT_BUMP) audio.thud();
    if (events & EVENT_LAP) announce(`Lap ${p.lap} of 3.`);
    if (events & EVENT_FINISH) endRace();
    const skidding = Math.abs(input.steer()) > 0.7 && Math.abs(p.speed) > 240;
    audio.engine(Math.abs(p.speed) / (CAR.topSpeed + 120), skidding, screen === SCREEN_PLAY);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, {
      bestMs,
      position: world.position(),
      countdown: screen === SCREEN_COUNTDOWN ? Math.max(0, Math.ceil(countdownLeft)) : 0,
    });
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.engine(0, false, false);
      announce('Paused.');
    }
  });

  announce('Ember Circuit. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
