// The circuit: a closed loop built as a Catmull-Rom spline through control points, sampled
// into a dense polyline. Everything about position on the track (progress, off-track checks,
// AI racing line, lap counting) is measured against this polyline.

import { FIELD, TRACK_HALF } from './config.js';

// Control points, clockwise around the loop, starting on the bottom straight where the
// start/finish line sits. The loop fills the 1280x720 field with a fast sweeper, a tight
// hairpin on the right and an S-curve along the top.
const CONTROL = [
  [640, 592],
  [900, 604],
  [1064, 528],
  [1132, 368],
  [1084, 208],
  [928, 132],
  [700, 152],
  [516, 118],
  [336, 168],
  [196, 282],
  [168, 434],
  [282, 542],
  [462, 600],
];

const SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function buildSamples() {
  const points = [];
  const n = CONTROL.length;
  const per = Math.max(1, Math.floor(SAMPLES / n));
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j += 1) {
      const t = j / per;
      points.push([catmullRom(p0[0], p1[0], p2[0], p3[0], t), catmullRom(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  return points;
}

export function createTrack() {
  const pts = buildSamples();
  const count = pts.length;
  // Cumulative arc length at each sample; length is the lap length.
  const cum = new Float64Array(count + 1);
  for (let i = 0; i < count; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % count];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[count];

  function wrapS(s) {
    let v = s % length;
    if (v < 0) v += length;
    return v;
  }

  // Sample index for a distance s along the loop.
  function indexAt(s) {
    const target = wrapS(s);
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return Math.min(count - 1, Math.max(0, lo - 1));
  }

  function pointAt(s, out) {
    const i = indexAt(s);
    const j = (i + 1) % count;
    const span = cum[i + 1] - cum[i] || 1;
    const t = (wrapS(s) - cum[i]) / span;
    out.x = pts[i][0] + (pts[j][0] - pts[i][0]) * t;
    out.y = pts[i][1] + (pts[j][1] - pts[i][1]) * t;
    return out;
  }

  function tangentAt(s, out) {
    const a = pointAt(s - 2, { x: 0, y: 0 });
    const b = pointAt(s + 2, { x: 0, y: 0 });
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    out.x = dx / len;
    out.y = dy / len;
    return out;
  }

  /** Normal pointing to the left of travel (screen coords: rotate tangent -90 deg). */
  function normalAt(s, out) {
    const t = tangentAt(s, { x: 0, y: 0 });
    out.x = t.y;
    out.y = -t.x;
    return out;
  }

  /**
   * Nearest sample distance along the track to (x, y), searching a window around a hint
   * sample index. Returns { s, dist, index }. A full search runs when hint is -1.
   */
  function nearest(x, y, hint) {
    let best = -1;
    let bestD = Infinity;
    const scan = (i) => {
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    };
    if (hint < 0) {
      for (let i = 0; i < count; i += 1) scan(i);
    } else {
      const half = 90;
      for (let k = -half; k <= half; k += 1) scan((hint + k + count) % count);
    }
    return { s: cum[best], dist: Math.sqrt(bestD), index: best };
  }

  return {
    length,
    half: TRACK_HALF,
    points: pts,
    cum,
    wrapS,
    indexAt,
    pointAt,
    tangentAt,
    normalAt,
    nearest,
    startPoint: pointAt(0, { x: 0, y: 0 }),
    startAngle: Math.atan2(tangentAt(0, { x: 0, y: 0 }).y, tangentAt(0, { x: 0, y: 0 }).x),
  };
}

// Keep the module's field import honest: the spline is built for the 1280x720 field.
export const FIELD_SIZE = FIELD;
