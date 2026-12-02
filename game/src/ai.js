// One rival driver: a racing line, corner braking, draft following, rubber-banding
// that keeps the field close, and a human mistake at the hairpin. The driver only
// uses the inputs a player has (throttle, brake, steer, drift), so its lap times
// prove the game is finishable at the designed pace.

import { AI, RUBBER_BAND, STEER_RATE, STEER_SPEED_FACTOR } from './config.js';

export function createRivalDriver(car, index, random) {
  return {
    car,
    index,
    baseFactor: AI.baseFactor[index],
    lateralOffset: AI.lateralOffset[index],
    rubberFactor: 1,
    mistakeThisLap: random() < 0.25,
    random,
    stuckReverse: 0,
  };
}

/**
 * Rubber-band factor for one AI car from its gap to the player, in px along the
 * track. Inside the 300 px dead zone the factor is 1: a close fight is untouched.
 * Ahead by more it falls, behind by more it rises, clamped to 0.88..1.15.
 */
export function rubberBandGap(driver, playerDist, aiDist) {
  const gap = aiDist - playerDist;
  let factor = 1;
  if (gap > RUBBER_BAND.deadZone) {
    factor = 1 - RUBBER_BAND.aheadCut * Math.min(1, (gap - RUBBER_BAND.deadZone) / RUBBER_BAND.aheadOver);
  } else if (gap < -RUBBER_BAND.deadZone) {
    factor = 1 + RUBBER_BAND.behindGain * Math.min(1, (-gap - RUBBER_BAND.deadZone) / RUBBER_BAND.behindOver);
  }
  driver.rubberFactor = Math.max(RUBBER_BAND.min, Math.min(RUBBER_BAND.max, factor));
  return driver.rubberFactor;
}

/** Steer toward a point: -1..1, proportional to the heading error. */
function steerToward(car, tx, ty) {
  let want = Math.atan2(ty - car.y, tx - car.x) - car.heading;
  while (want > Math.PI) want -= Math.PI * 2;
  while (want < -Math.PI) want += Math.PI * 2;
  return Math.max(-1, Math.min(1, want * 2.5));
}

export function driveRival(driver, car, ctx, dt) {
  const { track } = ctx;
  const spec = car.spec;

  // Lap 3: the field gets 0.03 faster, so the final lap must be earned.
  let factor = driver.baseFactor + (car.lap >= 3 ? AI.lap3Bonus : 0);
  factor *= driver.rubberFactor;
  car.aiFactor = factor;

  // Fix round 1, wall escape: pinned on the wall, steer at a short lookahead
  // straight at the centreline and ignore the racing-line offset.
  const pinned = Math.abs(car.lateral) >= 85;
  const look = pinned ? 60 : 140 + car.speed * 0.35;
  let targetLateral = driver.lateralOffset;
  const ahead = track.pointAt(car.s + look);
  const curve = track.curvatureAt(car.s + look);
  if (car.lap >= 2 && track.segmentAt(car.s) === 8) {
    targetLateral += (curve >= 0 ? 1 : -1) * 15;
  }
  // A mistake this lap: brake late at the hairpin and run wide onto the verge.
  // Fix round 3: running wide means the OUTSIDE of the turn, +lateral for a
  // right/clockwise turn (curve > 0), so the sign is +1 there.
  const apex = track.hairpinApex;
  const inHairpin = car.s >= track.brakeZoneStart && car.s < apex + 40;
  if (driver.mistakeThisLap && inHairpin) {
    targetLateral = (curve >= 0 ? 1 : -1) * 50;
  }
  if (pinned) targetLateral = 0;
  const nx = Math.sin(ahead.angle);
  const ny = -Math.cos(ahead.angle);
  const tx = ahead.x + nx * targetLateral;
  const ty = ahead.y + ny * targetLateral;
  const steer = steerToward(car, tx, ty);

  // Speed: the corner cap ahead, at grip, or the top speed, whichever is lower.
  // The AI brakes 40 px before the player braking zone, which teaches the player
  // where the zone is.
  const capAhead = track.cornerCapAt(car.s + car.speed * 0.45);
  const capSpeed = capAhead === null ? Infinity : capAhead * spec.grip * 0.98;
  const topSpeed = spec.top * factor;
  // Fix round 1, curvature guard: never ask for more speed than the steering
  // rate can turn through the sharpest bend ahead (v <= steerRate / curv).
  // Fix round 4: shorter lookahead (60/110/160) so the car brakes at the kink
  // instead of crawling 220 px early; the corner-cap guard (0.45 s lookahead)
  // still handles corner entry.
  const curveAhead = Math.max(
    Math.abs(track.curvatureAt(car.s + 60)),
    Math.abs(track.curvatureAt(car.s + 110)),
    Math.abs(track.curvatureAt(car.s + 160)),
  );
  const curveSpeed = STEER_RATE / (curveAhead + (STEER_RATE * STEER_SPEED_FACTOR) / spec.top);
  let targetSpeed = Math.min(topSpeed, capSpeed, curveSpeed);
  if (pinned && car.speed > 160) targetSpeed = Math.min(targetSpeed, 120);
  let brake = false;
  let throttle = true;
  if (driver.mistakeThisLap && inHairpin && car.s < apex - 100) {
    // Brake late: hold the throttle until 100 px before the apex.
    targetSpeed = topSpeed;
  }
  if (car.speed > targetSpeed + 8) {
    brake = true;
    throttle = false;
  }

  // Stuck recovery: reverse out if stopped for more than a second.
  if (car.stuckTime > 1) {
    driver.stuckReverse = 0.8;
  }
  if (driver.stuckReverse > 0) {
    driver.stuckReverse -= dt;
    return { throttle: false, brake: true, steer: -steer, drift: false };
  }

  return { throttle, brake, steer, drift: false };
}
