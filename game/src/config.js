// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in one race. */
export const LAPS = 3;

/** Half the track's width, in pixels (the asphalt is TRACK_WIDTH wide). */
export const TRACK_HALF = 58;

export const CAR = {
  length: 44,
  width: 22,
  /** Top speed on asphalt, px/s. */
  topSpeed: 430,
  /** Top speed crawling through the grass. */
  grassSpeed: 150,
  accel: 300,
  brake: 560,
  reverseTop: 130,
  /** Steering rate at full speed, rad/s; scaled up when slow so the car stays turnable. */
  steerRate: 2.7,
  /** Collision radius, px. */
  radius: 20,
};

/** Boost pads: fixed spots on the track (progress fraction, lateral offset in px). */
export const BOOSTS = [
  { at: 0.12, offset: 0 },
  { at: 0.47, offset: -20 },
  { at: 0.78, offset: 18 },
];
export const BOOST_SPEED = 300;
export const BOOST_COOLDOWN = 2.0;

/** Oil slicks: fixed spots on the track (progress fraction, lateral offset in px, radius). */
export const OILS = [
  { at: 0.30, offset: 22, radius: 26 },
  { at: 0.63, offset: -24, radius: 26 },
  { at: 0.90, offset: 0, radius: 30 },
];
export const OIL_SPIN_TIME = 0.55;

export const AI_CARS = [
  { name: 'VEX', color: '#e5534b', topSpeed: 332, offset: -26 },
  { name: 'NOVA', color: '#f2c94c', topSpeed: 320, offset: 24 },
  { name: 'ORBIT', color: '#9b7bea', topSpeed: 308, offset: 0 },
];

export const PALETTE = {
  backdrop: '#10160f',
  grass: '#2c5a2e',
  grassDark: '#265026',
  grassLight: '#33702f',
  asphalt: '#3a3f46',
  asphaltEdge: '#2e3238',
  curbA: '#e8e8e8',
  curbB: '#d0342c',
  line: '#f5f5f5',
  startDark: '#161616',
  startLight: '#f5f5f5',
  boost: '#39d0d8',
  oil: '#14100c',
  player: '#ff7a1a',
  playerDark: '#c85a10',
  text: '#f2f4ef',
  muted: '#a8b39a',
  gold: '#f2c94c',
  panel: '#1d241c',
  panelEdge: '#3a4a38',
  danger: '#ff5a4e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total time (milliseconds) is kept between visits (this browser only). */
export const BEST_KEY = 'ember-circuit.best-ms';
