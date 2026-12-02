// The screenshot scenes behind ?shot=start|play|action|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a simple
// autopilot that only uses the inputs a player has (throttle, brake, steer, drift),
// so the frame is what a short game really looks like and the same seed always gives
// the same frame. Play and action use two passes: pass 1 records the best step, pass 2
// re-simulates from the same seed and stops there.

import { DRAFT, STEER_RATE, STEER_SPEED_FACTOR, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const START_STEPS = 107;
const PLAY_LIMIT_SECONDS = 150;
const END_LIMIT_SECONDS = 240;

const IDLE = { throttle: false, brake: false, steer: 0, drift: false };

/** Fix round 1, staging: never throttle during the countdown, or every staged
 * shot records a jump start. During countdown the input is always IDLE. */
function inputFor(race, aggression) {
  return race.state.phase === 'countdown' ? IDLE : autopilotInput(race, aggression);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** The rival directly ahead of the player inside the draft window, or null. */
function draftRivalAhead(car, cars) {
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
 * The autopilot: steer toward a lookahead point on the racing line, throttle unless
 * the corner cap ahead needs braking, brake at the first chevrons for the hairpin,
 * draft the rival ahead until the meter fills, drift the hairpin and release at 50%.
 */
export function autopilotInput(race, aggression) {
  const state = race.state;
  const car = state.player;
  const track = state.track;
  const spec = car.spec;
  const mult = aggression || 1;

  // Fix round 1, wall escape: pinned on the wall, steer at a short lookahead
  // straight at the centreline instead of at a point across the fold.
  const pinned = Math.abs(car.lateral) >= 85;
  const look = pinned ? 60 : 130 + car.speed * 0.3;
  const p = track.pointAt(car.s + look);
  let targetLateral = 0;
  const rival = draftRivalAhead(car, state.cars);
  if (!pinned && rival && car.draftMeter < 100) targetLateral = rival.lateral;
  else if (!pinned && car.surge > 0) targetLateral = car.lateral >= 0 ? 40 : -40;
  const nx = Math.sin(p.angle);
  const ny = -Math.cos(p.angle);
  const tx = p.x + nx * targetLateral;
  const ty = p.y + ny * targetLateral;
  const want = wrapAngle(Math.atan2(ty - car.y, tx - car.x) - car.heading);
  const steer = Math.max(-1, Math.min(1, want * 2.5));

  const capAhead = track.cornerCapAt(car.s + car.speed * 0.5);
  let target = spec.top * mult;
  if (capAhead !== null) target = Math.min(target, capAhead * spec.grip * 0.98 * mult);
  // Fix round 1, curvature guard: never ask for more speed than the steering
  // rate can turn through the sharpest bend ahead (v <= steerRate / curv).
  // Fix round 4: shorter lookahead (60/110/160) so the car brakes at the kink
  // instead of crawling 220 px early; the corner-cap guard (0.5 s lookahead)
  // still handles corner entry.
  const curveAhead = Math.max(
    Math.abs(track.curvatureAt(car.s + 60)),
    Math.abs(track.curvatureAt(car.s + 110)),
    Math.abs(track.curvatureAt(car.s + 160)),
  );
  target = Math.min(target, STEER_RATE / (curveAhead + (STEER_RATE * STEER_SPEED_FACTOR) / spec.top));
  let brake = false;
  let throttle = true;
  const distToApex = track.hairpinApex - car.s;
  if (distToApex > 0 && distToApex < 260 && car.speed > 130) {
    brake = true;
    throttle = false;
  } else if (car.speed > target + 5) {
    brake = true;
    throttle = false;
  }
  let drift = false;
  if (!pinned && car.s > track.brakeZoneStart && car.s < track.hairpinApex
    && car.speed > 200 && car.driftMeter < 50 && steer !== 0) {
    drift = true;
  }
  if (pinned) {
    drift = false;
    if (car.speed > 160) {
      brake = true;
      throttle = false;
    }
  }
  if (car.stuckTime > 1) return { throttle: false, brake: true, steer: -steer, drift: false };
  return { throttle, brake, steer, drift };
}

function simulate(race, seconds, aggression, stopAt) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    race.step(STEP, inputFor(race, aggression));
    if (stopAt && stopAt(race, i)) return i;
    if (race.state.phase === 'done') return i;
  }
  return steps - 1;
}

/**
 * Set the race to the named scene (start, play, action or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, race) {
  const state = race.state;
  if (name === 'start') {
    state.selectedCar = 'VOLT';
    race.reset(false);
    for (let i = 0; i < START_STEPS; i += 1) {
      race.step(STEP, { throttle: false, brake: false, steer: 0, drift: false });
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }

  if (name === 'play') {
    state.selectedCar = 'VOLT';
    // Pass 1: race lap 2 and keep the step with the highest DRAFT meter on the
    // start straight (M11 fallback: highest draft in lap 2, not the first frame).
    race.reset(false);
    let bestStep = -1;
    let bestDraft = -1;
    let step = 0;
    const limit = Math.floor(PLAY_LIMIT_SECONDS / STEP);
    for (; step < limit; step += 1) {
      race.step(STEP, inputFor(race, 1));
      const car = state.player;
      if (car.lap === 2 && car.s >= state.track.finishDist && car.s <= state.track.boundaries[1]) {
        if (car.draftMeter > bestDraft) {
          bestDraft = car.draftMeter;
          bestStep = step;
        }
      }
      if (car.lap > 2) break;
      if (state.phase === 'done') break;
    }
    if (bestStep < 0) bestStep = Math.min(step, limit - 1);
    // Pass 2: re-simulate from the same seed and stop at that step.
    race.reset(false);
    for (let i = 0; i <= bestStep; i += 1) {
      race.step(STEP, inputFor(race, 1));
    }
    return { screen: SCREEN_PLAY, best: state.eventPoints };
  }

  if (name === 'action') {
    state.selectedCar = 'EMBER';
    // Pass 1: race with the aggressive EMBER pilot and keep the step with the
    // highest drift angle at the hairpin in lap 2 or 3.
    race.reset(false);
    let bestStep = -1;
    let bestAngle = -1;
    let fallbackStep = -1;
    let step = 0;
    const limit = Math.floor(PLAY_LIMIT_SECONDS / STEP);
    for (; step < limit; step += 1) {
      race.step(STEP, inputFor(race, 1.05));
      const car = state.player;
      if (state.track.segmentAt(car.s) === 8) {
        if (car.lap === 3) fallbackStep = step;
        const angle = Math.abs(car.driftAngle);
        if ((car.lap === 2 || car.lap === 3) && angle > bestAngle) {
          bestAngle = angle;
          bestStep = step;
        }
      }
      if (car.lap > 3) break;
      if (state.phase === 'done') break;
    }
    if (bestStep < 0) bestStep = fallbackStep >= 0 ? fallbackStep : Math.min(step, limit - 1);
    // Pass 2: re-simulate from the same seed and stop at that step.
    race.reset(false);
    for (let i = 0; i <= bestStep; i += 1) {
      race.step(STEP, inputFor(race, 1.05));
    }
    return { screen: SCREEN_PLAY, best: state.eventPoints };
  }

  // End: race the full 3 laps until the player crosses the line the third time.
  state.selectedCar = 'VOLT';
  race.reset(false);
  simulate(race, END_LIMIT_SECONDS, 1);
  if (state.phase !== 'done') {
    race.reset(false);
    simulate(race, END_LIMIT_SECONDS, 1.15);
  }
  if (state.phase === 'done' && state.results) {
    return { screen: SCREEN_OVER, best: state.results.total };
  }
  return { screen: SCREEN_PLAY, best: state.eventPoints };
}
