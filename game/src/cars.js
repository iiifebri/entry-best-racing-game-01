// One car: its state on the track plus the physics that moves it. A car lives in
// track coordinates (s = distance along the centreline, lateral = offset from it) and
// the renderer derives x, y from those, so a car can never leave the road model.
// Heading is free: the driver steers it, the road does not steer the car.

import {
  BRAKE_DECEL, CARS, DRAFT, DRIFT, EARLY_BRAKE, FINISH_DIST, JUMP_START,
  LAP_COUNT, LATE_BRAKE_PX, OFFTRACK_FACTOR, REVERSE_MAX, SCRAPE_FACTOR,
  STEER_RATE, STEER_SPEED_FACTOR, TRACK_WIDTH_PX, WALL_LAT,
} from './config.js';

const DRIFT_MAX_RAD = (DRIFT.maxAngleDeg * Math.PI) / 180;

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createCar(opts) {
  const spec = CARS[opts.type];
  return {
    id: opts.id,
    name: opts.name,
    type: opts.type,
    spec,
    color: opts.color,
    outline: opts.outline,
    number: opts.number,
    isPlayer: !!opts.isPlayer,
    s: 0,
    lateral: 0,
    heading: 0,
    x: 0,
    y: 0,
    speed: 0,
    dist: 0,
    lap: 1,
    lapStarted: false,
    lapStart: 0,
    lapTimes: [],
    finished: false,
    finishTime: 0,
    rank: 6,
    driftAngle: 0,
    driftMeter: 0,
    drifting: false,
    draftMeter: 0,
    drafting: false,
    surge: 0,
    driftBoost: 0,
    earlyBoost: 0,
    jumpPenalty: 0,
    offTrack: false,
    scraping: false,
    scrapeCooldown: 0,
    cleanLap: true,
    earlyBrakes: 0,
    brakeStartS: null,
    brakeChecked: false,
    lastMarkS: 0,
    stuckTime: 0,
    overtakeCooldown: {},
    aiFactor: 1,
  };
}

/** Place a car on the grid (or anywhere) and sync its world position. */
export function placeCar(car, track, s, lateral) {
  car.s = track.wrapDist(s);
  car.lateral = lateral;
  const p = track.pointAt(car.s);
  car.heading = p.angle;
  car.speed = 0;
  car.dist = 0;
  syncWorld(car, track);
}

export function syncWorld(car, track) {
  const p = track.pointAt(car.s);
  const nx = Math.sin(p.angle);
  const ny = -Math.cos(p.angle);
  car.x = p.x + nx * car.lateral;
  car.y = p.y + ny * car.lateral;
}

/** The rival directly ahead of this car, inside the draft window, or null. */
function draftTarget(car, cars) {
  let best = null;
  let bestGap = Infinity;
  for (const other of cars) {
    if (other === car || other.finished) continue;
    const gap = other.dist - car.dist;
    if (gap >= DRAFT.windowMin && gap <= DRAFT.windowMax
      && Math.abs(other.lateral - car.lateral) <= DRAFT.lateralMax && gap < bestGap) {
      best = other;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * Advance one car one fixed step. `input` is { throttle, brake, steer, drift }.
 * `ctx` is the race: track, cars, time, and the award / float / particle / mark
 * hooks plus lapCrossed and finished callbacks.
 */
export function stepCar(car, dt, input, ctx) {
  const { track } = ctx;
  const spec = car.spec;

  // Timers first: boosts and penalties shape this step's top speed.
  if (car.surge > 0) car.surge -= dt;
  if (car.driftBoost > 0) car.driftBoost -= dt;
  if (car.earlyBoost > 0) car.earlyBoost -= dt;
  if (car.jumpPenalty > 0) car.jumpPenalty -= dt;
  if (car.scrapeCooldown > 0) car.scrapeCooldown -= dt;

  const trackAngle = track.angleAt(car.s);
  const cornerCap = track.cornerCapAt(car.s);
  const cap = cornerCap === null ? null : cornerCap * spec.grip;

  // Draft: a rival in the window fills the meter and lifts the top speed.
  const ahead = draftTarget(car, ctx.cars);
  car.drafting = ahead !== null;
  if (car.drafting) {
    car.draftMeter += DRAFT.meterFill * dt;
    if (car.draftMeter >= 100) {
      car.draftMeter = 0;
      car.surge = DRAFT.surgeSeconds;
      ctx.award(car, DRAFT.points, 'SLIPSTREAM');
      ctx.emit('slipstream');
    }
  }

  let top = spec.top;
  if (car.drafting) top *= DRAFT.topBoost;
  if (car.surge > 0) top *= car.lap >= 3 ? DRAFT.surgeBoostLap3 : DRAFT.surgeBoost;
  if (car.driftBoost > 0) top *= DRIFT.boostTop;
  if (car.earlyBoost > 0) top *= EARLY_BRAKE.exitBoost;
  if (car.aiFactor !== 1) top *= car.aiFactor;

  // Throttle, brake, reverse, drag.
  let accel = spec.accel;
  if (car.jumpPenalty > 0) accel *= JUMP_START.accelFactor;
  if (input.throttle) car.speed += accel * dt;
  if (input.brake) {
    if (car.speed > 5) car.speed -= BRAKE_DECEL * dt;
    else car.speed = Math.max(-REVERSE_MAX, car.speed - 60 * dt);
  }
  if (!input.throttle && car.speed > 0) car.speed = Math.max(0, car.speed - 14 * dt);
  if (!input.brake && car.speed < 0) car.speed = Math.min(0, car.speed + 30 * dt);

  // Off the asphalt the top speed is capped, not the current speed.
  car.offTrack = Math.abs(car.lateral) > TRACK_WIDTH_PX / 2;
  if (car.offTrack) {
    car.cleanLap = false;
    const offTop = spec.top * OFFTRACK_FACTOR;
    if (car.speed > offTop) car.speed = Math.max(offTop, car.speed - 240 * dt);
    if (Math.abs(car.speed) > 60 && ctx.random() < 0.35) {
      ctx.addParticle(car.x, car.y, (ctx.random() - 0.5) * 40, (ctx.random() - 0.5) * 40, 0.4, '#6b5a3e', 3);
    }
  }
  if (car.speed > top) car.speed = Math.max(top, car.speed - 300 * dt);

  // Drift: hold SPACE and steer above 200 px/s. The car yaws up to 28 degrees past
  // its velocity direction; release at 50% meter or more for the exit boost.
  const steer = input.steer || 0;
  if (input.drift && steer !== 0 && car.speed >= DRIFT.triggerSpeed) {
    car.drifting = true;
    const target = steer * DRIFT_MAX_RAD;
    car.driftAngle += (target - car.driftAngle) * Math.min(1, dt * 10);
    car.driftMeter = Math.min(100, car.driftMeter + spec.driftFill * dt);
    car.speed = Math.max(0, car.speed - DRIFT.bleed * dt);
    if (Math.abs(car.s - car.lastMarkS) > 12) {
      car.lastMarkS = car.s;
      ctx.addMark(car.x, car.y, car.heading);
    }
    if (ctx.random() < 0.5) {
      ctx.addParticle(car.x, car.y, (ctx.random() - 0.5) * 30, (ctx.random() - 0.5) * 30, 0.5, '#dfe6f2', 3);
    }
  } else {
    if (car.drifting) {
      if (car.driftMeter >= DRIFT.boostThreshold) {
        car.driftBoost = DRIFT.boostSeconds;
        ctx.award(car, DRIFT.points, 'DRIFT BOOST');
        ctx.emit('drift');
      }
      car.driftMeter = 0;
      car.drifting = false;
    }
    car.driftAngle += (0 - car.driftAngle) * Math.min(1, dt * 8);
    if (car.driftMeter > 0) car.driftMeter = Math.max(0, car.driftMeter - DRIFT.meterDecay * dt);
  }

  // Corner cap: above the cap the car scrubs speed and slides toward the outside.
  // Fix round 3: a right/clockwise turn (curve > 0) slides the car to the left of
  // travel, which is the outside of the loop (+lateral), so outward is +1 there.
  if (cap !== null && car.speed > cap) {
    const over = car.speed - cap;
    car.speed = Math.max(cap, car.speed - 160 * dt);
    const curve = track.curvatureAt(car.s);
    const outward = curve >= 0 ? 1 : -1;
    car.lateral += outward * over * 0.35 * dt;
  }

  // Early-brake reward at the hairpin. Braking is recorded the first time the brake
  // goes down inside the zone; it pays when the car reaches the apex entry slow.
  const apex = track.hairpinApex;
  const zoneStart = track.brakeZoneStart;
  const distToApex = apex - car.s;
  if (car.s >= zoneStart && car.s < apex && !car.brakeChecked) {
    if (input.brake && car.brakeStartS === null) car.brakeStartS = car.s;
  }
  if (car.s >= apex - 130 && !car.brakeChecked && car.s < apex) {
    car.brakeChecked = true;
    const started = car.brakeStartS === null ? Infinity : apex - car.brakeStartS;
    // M8: only a brake started under 115 px before the apex is late; a brake started
    // at 200-260 px out, arriving at 130 px/s or less, earns the bonus.
    if (car.earlyBrakes < EARLY_BRAKE.maxPerRace && started >= EARLY_BRAKE.windowMin
      && started <= EARLY_BRAKE.windowMax && car.speed <= EARLY_BRAKE.entrySpeedMax) {
      car.earlyBrakes += 1;
      car.earlyBoost = EARLY_BRAKE.exitSeconds;
      ctx.award(car, EARLY_BRAKE.points, 'EARLY BRAKE');
      ctx.emit('earlyBrake');
    }
  }
  if (car.s < zoneStart - 10 || car.s > apex + 10) {
    car.brakeStartS = null;
    if (car.s > apex + 10) car.brakeChecked = false;
  }

  // Steering: the rate falls as speed rises, so the hairpin cannot be taken flat.
  const steerRate = STEER_RATE * (1 - STEER_SPEED_FACTOR * Math.min(1, Math.abs(car.speed) / spec.top));
  car.heading += steer * steerRate * dt;

  // Move along the heading, split into along-track and lateral parts.
  // Fix round 3: lateral rate is velocity dot left-normal n=(sin th, -cos th),
  // which is sin(th - phi) = -sin(rel), so the sign is minus. With plus, steering
  // toward the centreline pushed lateral outward and pinned cars on the wall.
  const forward = car.speed * dt;
  const rel = car.heading - trackAngle;
  const ds = forward * Math.cos(rel);
  car.lateral -= forward * Math.sin(rel);
  const prevS = car.s;
  car.s = track.wrapDist(car.s + ds);
  car.dist += ds;
  syncWorld(car, track);

  // The wall: speed x0.85 on first touch, then a short cooldown.
  // Fix round 3: the old heading nudge (2 rad/s back toward the track) nearly
  // cancelled recovery steering (~2.07 rad/s), so pinned cars never came off the
  // wall. With the lateral sign fixed, autopilot/AI steering alone recovers.
  car.scraping = false;
  if (Math.abs(car.lateral) >= WALL_LAT) {
    car.lateral = Math.sign(car.lateral) * WALL_LAT;
    car.scraping = true;
    car.cleanLap = false;
    if (car.scrapeCooldown <= 0) {
      car.speed *= SCRAPE_FACTOR;
      car.scrapeCooldown = 0.5;
      ctx.addFloat(car.x, car.y - 30, 'SCRAPE', '#ff5a5a');
      ctx.emit('scrape');
      for (let i = 0; i < 10; i += 1) {
        ctx.addParticle(car.x, car.y, (ctx.random() - 0.5) * 160, (ctx.random() - 0.5) * 160, 0.3, '#ffd166', 2);
      }
    }
    syncWorld(car, track);
  }

  // Stuck detection, for the AI and the autopilot reverse recovery.
  if (Math.abs(car.speed) < 5) car.stuckTime += dt;
  else car.stuckTime = 0;

  // Finish line crossing. The grid sits behind the line, so the first crossing
  // after GO only starts lap 1 (no lap time, no increment, no award); each later
  // crossing completes a lap. The race is still 3 full laps plus the start stub,
  // and the car finishes when lap passes 3. HUD LAP stays 1/3 from GO.
  if (prevS < FINISH_DIST && car.s >= FINISH_DIST && !car.finished) {
    if (!car.lapStarted) {
      car.lapStarted = true;
      car.lapStart = ctx.time;
      car.cleanLap = true;
      car.brakeStartS = null;
      car.brakeChecked = false;
    } else {
      const lapTime = ctx.time - car.lapStart;
      car.lapTimes.push(lapTime);
      ctx.lapCrossed(car, lapTime);
      car.lap += 1;
      car.lapStart = ctx.time;
      car.cleanLap = true;
      car.brakeStartS = null;
      car.brakeChecked = false;
      if (car.lap > LAP_COUNT) {
        car.finished = true;
        car.finishTime = ctx.time;
        ctx.finished(car);
      }
    }
  }
}
