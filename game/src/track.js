// The Ridge Loop: a closed centripetal Catmull-Rom spline through control points,
// scaled to the DESIGN centreline length of 4200 px. Pure geometry, no drawing,
// no browser, no sound. Every module that needs the road (cars, AI, autopilot,
// render, minimap) shares this.
//
// Why a spline, not the DESIGN arc list: the DESIGN turn angles sum to 510, not 360,
// so no literal arc turtle can close the loop, and the literal segments do not fit the
// 1280x720 field (a 400 px straight south from the sweeper exits the box). The spline
// keeps what the race hangs on: total length 4200 px, one 180 degree hairpin fold on
// the left and a second 180 degree fold at the top-left corner, a sweeper on the right, an S-curve pair on the bottom, a connector and a
// turn 4, and the finish line 400 px into the start straight. Segment boundaries are
// set by feature (control-point ranges), so each corner cap falls on the corner the
// driver sees, not on a straight 400 px away from it. Segment lengths therefore differ
// from the DESIGN nominal lengths; the total stays 4200 px and the lap time stays
// near 18 s. Distance 0 is the start of S1; the finish line is at FINISH_DIST.

import { FINISH_DIST, TRACK_LENGTH_PX, TRACK_SEGMENTS } from './config.js';

/** Control points of the loop, clockwise, in field coordinates. Fix round 1:
 * the hairpin fold and the top-left fold are now even 5-point arcs (tangent steps
 * about 45 degrees per span) instead of 2-point kinks whose tangent jumped about
 * 150 degrees over one short span, faster than any car can steer. */
const CONTROL_POINTS = [
  [230, 178], [1010, 180], [1100, 230], [1140, 340], [1100, 470], [1000, 545],
  [880, 572], [760, 545], [650, 575], [500, 565], [330, 575], [210, 550],
  [180, 557], [134, 538], [115, 492], [134, 446], [180, 427], [300, 440],
  [600, 445], [850, 440], [900, 360], [880, 300], [700, 295], [500, 300],
  [320, 295], [275, 300], [230, 302], [186, 284], [168, 240], [186, 196],
];

/** Control-point index where each DESIGN segment starts (30 wraps to point 0).
 * Fix round 1: 13 segments, the top-left fold is its own segment (northwest). */
const SEGMENT_STARTS = [0, 2, 4, 6, 7, 8, 9, 10, 12, 17, 20, 22, 25, 30];

const SAMPLES_PER_SPAN = 40;
const TARGET_CENTRE = { x: 640, y: 382 };
const FIT_BOX = { x0: 40, x1: 1240, y0: 130, y1: 700 };

function lerpPoint(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * Centripetal Catmull-Rom (Barry-Goldman form). Fix round 2: the uniform form
 * folded into a cusp wherever control points were unevenly spaced (the 780 px
 * start straight as p3 looped the NW fold: tangent jumped -2.71 to -0.06 rad in
 * 50 px, curv 0.4638 at s=4125; the sweeper spiked to curv 0.1509 at s=900).
 * Centripetal steps grow with the square root of each chord, so a long span can
 * no longer drag a short span into a loop. Distinct control points guarantee no
 * cusp or self-intersection inside a span. The 1e-6 floor only guards division;
 * no two control points here are closer than 30 px.
 */
function catmullRom(p0, p1, p2, p3, t) {
  const d01 = Math.max(1e-6, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]));
  const d12 = Math.max(1e-6, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
  const d23 = Math.max(1e-6, Math.hypot(p3[0] - p2[0], p3[1] - p2[1]));
  const t0 = 0;
  const t1 = t0 + Math.sqrt(d01);
  const t2 = t1 + Math.sqrt(d12);
  const t3 = t2 + Math.sqrt(d23);
  const tt = t1 + (t2 - t1) * t;
  const a1 = lerpPoint(p0, p1, (tt - t0) / (t1 - t0));
  const a2 = lerpPoint(p1, p2, (tt - t1) / (t2 - t1));
  const a3 = lerpPoint(p2, p3, (tt - t2) / (t3 - t2));
  const b1 = lerpPoint(a1, a2, (tt - t0) / (t2 - t0));
  const b2 = lerpPoint(a2, a3, (tt - t1) / (t3 - t1));
  return lerpPoint(b1, b2, (tt - t1) / (t2 - t1));
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function buildTrack() {
  const n = CONTROL_POINTS.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SPAN; j += 1) {
      raw.push(catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SPAN));
    }
  }

  // Revert round 5 (parent, probe ronde 5): path smoothing gave no lap gain
  // (max |curv| 0.0195 to 0.0188, laps unchanged) and EMBER spread worsened
  // on one seed, so the extra transform is removed; the folds stay genuinely
  // tight (r about 32 px from the control-point layout, not the design r120)
  // and the realistic lap is about 22 to 23 s for VOLT, which the game is
  // built and tuned around.

  // Arc-length table of the raw spline, then a uniform scale about its centroid so
  // the total is exactly TRACK_LENGTH_PX, centred on the field.
  function measure(pts) {
    const cum = [0];
    let total = 0;
    for (let i = 1; i <= pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i % pts.length];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]);
      cum.push(total);
    }
    return { cum, total };
  }
  let cx = 0;
  let cy = 0;
  for (const p of raw) { cx += p[0]; cy += p[1]; }
  cx /= raw.length;
  cy /= raw.length;
  const rawMeasure = measure(raw);
  const scale = TRACK_LENGTH_PX / rawMeasure.total;
  let pts = raw.map((p) => [
    TARGET_CENTRE.x + (p[0] - cx) * scale,
    TARGET_CENTRE.y + (p[1] - cy) * scale,
  ]);

  // Fit guard: if the scaled loop ever spills past the safe box, shrink it uniformly
  // about the centre and take the measured length instead of the nominal one.
  function boundsOf(list) {
    let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
    for (const p of list) {
      if (p[0] < x0) x0 = p[0];
      if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    }
    return { x0, x1, y0, y1 };
  }
  let box = boundsOf(pts);
  const fit = Math.min(
    1,
    (FIT_BOX.x1 - FIT_BOX.x0) / (box.x1 - box.x0),
    (FIT_BOX.y1 - FIT_BOX.y0) / (box.y1 - box.y0),
  );
  if (fit < 1) {
    pts = pts.map((p) => [
      TARGET_CENTRE.x + (p[0] - TARGET_CENTRE.x) * fit,
      TARGET_CENTRE.y + (p[1] - TARGET_CENTRE.y) * fit,
    ]);
    box = boundsOf(pts);
  }
  const { cum, total: length } = measure(pts);

  // Per-sample heading and signed curvature, for steering, understeer and the AI.
  // Fix round 2: curvature is the heading change over the true chord between the
  // neighbouring samples (the old stepLen divided by the same 2-span length, so
  // the spike readings were real spline defects, not measurement noise), then
  // smoothed so one noisy sample cannot fake a hairpin and trigger the curve
  // brake. Fix round 4: smoothing widened to a +/-12 sample window (about 84 px
  // of road) to damp the narrow joint kinks (hairpin entry 0.0323, turn 4 0.0224,
  // northwest 0.0221) that made the guard brake 220 px early. The genuine
  // corners keep their shape (hairpin 341 px, S-curves 158/179 px) and the
  // segment caps stay the main brake (hairpin 110, sweeper 220, northwest 150).
  const count = pts.length;
  const angles = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const a = pts[(i - 1 + count) % count];
    const b = pts[(i + 1) % count];
    angles[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  const curves = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const prev = angles[(i - 1 + count) % count];
    const next = angles[(i + 1) % count];
    const pa = pts[(i - 1 + count) % count];
    const pb = pts[(i + 1) % count];
    const ds = Math.max(1, Math.hypot(pb[0] - pa[0], pb[1] - pa[1]));
    curves[i] = wrapAngle(next - prev) / ds;
  }
  const SMOOTH_SAMPLES = 12;
  const smoothed = new Array(count);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let k = -SMOOTH_SAMPLES; k <= SMOOTH_SAMPLES; k += 1) {
      sum += curves[(i + k + count) % count];
    }
    smoothed[i] = sum / (2 * SMOOTH_SAMPLES + 1);
  }
  for (let i = 0; i < count; i += 1) curves[i] = smoothed[i];

  // Segment boundaries from the control-point ranges, in arc length.
  const sampleAtPoint = (pi) => (pi % n) * SAMPLES_PER_SPAN;
  const boundaries = SEGMENT_STARTS.map((pi) => cum[sampleAtPoint(pi)]);
  boundaries[boundaries.length - 1] = length;

  function wrapDist(d) {
    let v = d % length;
    if (v < 0) v += length;
    return v;
  }
  function indexAt(d) {
    const target = wrapDist(d);
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= target) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }
  function pointAt(d) {
    const i = indexAt(d);
    const j = (i + 1) % count;
    const span = cum[i + 1] - cum[i] || 1;
    const f = (wrapDist(d) - cum[i]) / span;
    const x = pts[i][0] + (pts[j][0] - pts[i][0]) * f;
    const y = pts[i][1] + (pts[j][1] - pts[i][1]) * f;
    return { x, y, angle: angles[i] };
  }
  function segmentAt(d) {
    const target = wrapDist(d);
    for (let s = 0; s < boundaries.length - 1; s += 1) {
      if (target >= boundaries[s] && target < boundaries[s + 1]) return s;
    }
    return boundaries.length - 2;
  }
  function cornerCapAt(d) {
    return TRACK_SEGMENTS[segmentAt(d)].cap;
  }
  function curvatureAt(d) {
    return curves[indexAt(d)];
  }
  // Closest sample to a point, with signed lateral offset (positive = left of travel).
  function nearest(x, y) {
    let best = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < count; i += 1) {
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
    const a = angles[best];
    const nx = Math.sin(a);
    const ny = -Math.cos(a);
    const lateral = (x - pts[best][0]) * nx + (y - pts[best][1]) * ny;
    return { dist: cum[best], lateral, index: best };
  }

  // Hairpin apex: the westernmost sample inside the hairpin segment range.
  const hairStart = boundaries[8];
  const hairEnd = boundaries[9];
  let apexDist = (hairStart + hairEnd) / 2;
  let apexX = Infinity;
  for (let i = 0; i < count; i += 1) {
    if (cum[i] >= hairStart && cum[i] <= hairEnd && pts[i][0] < apexX) {
      apexX = pts[i][0];
      apexDist = cum[i];
    }
  }
  const brakeZoneStart = apexDist - 260;

  return {
    samples: pts,
    cum,
    length,
    nominalLength: TRACK_LENGTH_PX,
    bounds: box,
    boundaries,
    segments: TRACK_SEGMENTS.map((seg, i) => ({
      name: seg.name,
      cap: seg.cap,
      start: boundaries[i],
      end: boundaries[i + 1],
      length: boundaries[i + 1] - boundaries[i],
    })),
    finishDist: FINISH_DIST,
    hairpinApex: apexDist,
    brakeZoneStart,
    wrapDist,
    pointAt,
    angleAt: (d) => angles[indexAt(d)],
    segmentAt,
    cornerCapAt,
    curvatureAt,
    nearest,
  };
}
