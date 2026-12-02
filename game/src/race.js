// The race: countdown, laps, positions, scoring, results. No drawing, no browser,
// no sound. step(dt, input) advances the world one fixed step and returns the event
// flags raised this step; named events also land in state.eventQueue for audio.

import {
  AI, BEST_LAP_BONUS, CARS, CLEAN_LAP, COUNTDOWN, FINISH_POINTS, GRID,
  LAP_COUNT, OVERTAKE, POOL_SIZE, STEP, TYRE_POOL,
} from './config.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';
import { createCar, placeCar, stepCar } from './cars.js';
import { createRivalDriver, driveRival, rubberBandGap } from './ai.js';

export const EVENT_SLIPSTREAM = 1;
export const EVENT_EARLY_BRAKE = 2;
export const EVENT_DRIFT = 4;
export const EVENT_OVERTAKE = 8;
export const EVENT_SCRAPE = 16;
export const EVENT_JUMP_START = 32;
export const EVENT_LAP = 64;
export const EVENT_FINISH = 128;

const RIVAL_TYPES = ['VOLT', 'EMBER', 'COMET', 'VOLT', 'EMBER'];

export function createRace(seed) {
  // The seeded stream is rebuilt on every reset, so the two-pass staging in
  // shots.js re-simulates the exact same race from the same seed.
  let random = createRandom(seed);
  const track = buildTrack();
  const state = {
    track,
    phase: 'title',
    time: 0,
    countdownT: 0,
    lampsLit: 0,
    jumpStarted: false,
    cars: [],
    drivers: [],
    player: null,
    selectedCar: 'VOLT',
    eventPoints: 0,
    floats: [],
    particles: [],
    marks: [],
    events: 0,
    eventQueue: [],
    results: null,
    bestLap: null,
    fastestLap: null,
    fastestLapName: null,
    leaderId: -1,
    leadChanges: 0,
    finalLapShown: false,
    banner: null,
    bannerT: 0,
  };

  function addFloat(x, y, text, color) {
    state.floats.push({ x, y, text, color, life: 0.9 });
  }
  function addParticle(x, y, vx, vy, life, color, size) {
    if (state.particles.length >= POOL_SIZE) state.particles.shift();
    state.particles.push({ x, y, vx, vy, life, maxLife: life, color, size });
  }
  function addMark(x, y, angle) {
    if (state.marks.length >= TYRE_POOL) state.marks.shift();
    state.marks.push({ x, y, angle, life: 6 });
  }
  function emit(kind) {
    state.eventQueue.push(kind);
  }

  function award(car, points, label) {
    if (!car.isPlayer) return;
    state.eventPoints += points;
    addFloat(car.x, car.y - 34, '+' + points + ' ' + label, '#ffd166');
    if (label === 'SLIPSTREAM') state.events |= EVENT_SLIPSTREAM;
    else if (label === 'EARLY BRAKE') state.events |= EVENT_EARLY_BRAKE;
    else if (label === 'DRIFT BOOST') state.events |= EVENT_DRIFT;
  }

  function rankCars() {
    const order = [...state.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.dist - a.dist;
    });
    order.forEach((car, i) => { car.rank = i + 1; });
    return order;
  }

  function lapCrossed(car, lapTime) {
    if (car.isPlayer) {
      if (car.cleanLap) {
        state.eventPoints += CLEAN_LAP.points;
        addFloat(car.x, car.y - 34, '+' + CLEAN_LAP.points + ' CLEAN LAP', '#ffd166');
      }
      if (state.bestLap === null || lapTime < state.bestLap) state.bestLap = lapTime;
      state.events |= EVENT_LAP;
      emit('lap');
      if (car.lap + 1 === LAP_COUNT) {
        state.banner = 'FINAL LAP';
        state.bannerT = 1.5;
      }
    }
    // Best lap of the field, kept live for the results panel.
    if (state.fastestLap === null || lapTime < state.fastestLap) {
      state.fastestLap = lapTime;
      state.fastestLapName = car.name;
    }
    // Next lap's hairpin mistake roll for the AI.
    const driver = car.driver;
    if (driver) driver.mistakeThisLap = random() < 0.25;
  }

  function finished(car) {
    if (!car.isPlayer) return;
    const pos = car.rank;
    let total = state.eventPoints;
    // M6 (corrected example): a P1 finish with no drafting is 50 + 30 = 80 event
    // points, total 180. A P2 finish with strong drafting (385 event points) totals
    // 465 and wins: the score pays for how the race was driven.
    if (state.bestLap !== null && state.fastestLap !== null
      && state.bestLap <= state.fastestLap + 0.001) {
      state.eventPoints += BEST_LAP_BONUS;
      total = state.eventPoints;
    }
    const finishPoints = FINISH_POINTS[pos - 1];
    total = state.eventPoints + finishPoints;
    state.results = {
      position: pos,
      eventPoints: state.eventPoints,
      finishPoints,
      total,
      bestLap: state.bestLap,
      fastestLap: state.fastestLap,
      fastestLapName: state.fastestLapName,
    };
    state.phase = 'done';
    state.events |= EVENT_FINISH;
    emit('finish');
  }

  const ctx = {
    track,
    cars: state.cars,
    get time() { return state.time; },
    random() { return random(); },
    award,
    addFloat,
    addParticle,
    addMark,
    emit,
    lapCrossed,
    finished,
  };

  function buildCars() {
    state.cars = [];
    state.drivers = [];
    const player = createCar({
      id: 0, name: 'YOU', type: state.selectedCar,
      color: CARS[state.selectedCar].body, outline: CARS[state.selectedCar].outline, number: 6,
      isPlayer: true,
    });
    state.cars.push(player);
    state.player = player;
    for (let i = 0; i < AI.count; i += 1) {
      const type = RIVAL_TYPES[i];
      const rival = createCar({
        id: i + 1, name: AI.names[i], type,
        color: AI.colors[i], outline: '#f2f5f9', number: i + 1,
      });
      const driver = createRivalDriver(rival, i, random);
      rival.driver = driver;
      state.cars.push(rival);
      state.drivers.push(driver);
    }
    // Grid: 2 columns x 3 rows behind the finish line, player last (row 3).
    // Row 1: AXEL, NOVA. Row 2: PIKE, RUE. Row 3: SOL, YOU.
    const gridOrder = [1, 2, 3, 4, 5, 0];
    gridOrder.forEach((carIndex, slot) => {
      const row = Math.floor(slot / 2);
      const col = slot % 2;
      const car = state.cars[carIndex];
      placeCar(car, track, GRID.rows[row], GRID.cols[col]);
      car.lap = 1;
      car.lapStarted = false;
      car.lapStart = 0;
    });
    ctx.cars = state.cars;
  }

  function reset(skipCountdown) {
    random = createRandom(seed);
    buildCars();
    state.eventPoints = 0;
    state.floats = [];
    state.particles = [];
    state.marks = [];
    state.events = 0;
    state.eventQueue = [];
    state.results = null;
    state.bestLap = null;
    state.fastestLap = null;
    state.fastestLapName = null;
    state.leaderId = -1;
    state.leadChanges = 0;
    state.finalLapShown = false;
    state.banner = null;
    state.bannerT = 0;
    state.time = 0;
    state.countdownT = 0;
    state.lampsLit = 0;
    state.jumpStarted = false;
    state.phase = skipCountdown ? 'race' : 'countdown';
  }

  function step(dt, playerInput) {
    state.events = 0;
    if (state.phase === 'title' || state.phase === 'done') return state.events;

    if (state.phase === 'countdown') {
      state.countdownT += dt;
      state.lampsLit = Math.min(COUNTDOWN.lamps, Math.floor(state.countdownT / COUNTDOWN.lampSeconds) + 1);
      if (playerInput.throttle && state.countdownT < COUNTDOWN.lamps * COUNTDOWN.lampSeconds && !state.jumpStarted) {
        state.jumpStarted = true;
        state.player.jumpPenalty = 1.0;
        addFloat(state.player.x, state.player.y - 34, 'JUMP START', '#ff5a5a');
        state.events |= EVENT_JUMP_START;
        emit('jumpStart');
      }
      if (state.countdownT >= COUNTDOWN.lamps * COUNTDOWN.lampSeconds + COUNTDOWN.goSeconds) {
        state.phase = 'race';
        state.time = 0;
        for (const car of state.cars) car.lapStart = 0;
      }
      return state.events;
    }

    // Race.
    state.time += dt;
    if (state.bannerT > 0) state.bannerT -= dt;
    const player = state.player;

    for (const driver of state.drivers) {
      rubberBandGap(driver, player.dist, driver.car.dist);
    }
    const prevRank = player.rank;
    const prevLeader = state.leaderId;
    for (const car of state.cars) {
      if (car.finished) continue;
      const input = car.isPlayer ? playerInput : driveRival(car.driver, car, ctx, dt);
      stepCar(car, dt, input, ctx);
    }
    const order = rankCars();
    if (order[0].id !== prevLeader) {
      if (prevLeader !== -1) state.leadChanges += 1;
      state.leaderId = order[0].id;
    }
    // Overtake: the player gains a rank on a rival, 5 s cooldown per rival.
    if (player.rank < prevRank && !player.finished) {
      for (const car of state.cars) {
        if (car.isPlayer || car.finished) continue;
        if (car.rank > player.rank && (state.time - (player.overtakeCooldown[car.id] || -99)) >= OVERTAKE.cooldown) {
          player.overtakeCooldown[car.id] = state.time;
          state.eventPoints += OVERTAKE.points;
          addFloat(player.x, player.y - 34, '+' + OVERTAKE.points + ' OVERTAKE', '#ffd166');
          state.events |= EVENT_OVERTAKE;
          emit('overtake');
        }
      }
    }
    if (player.scraping) state.events |= EVENT_SCRAPE;

    // Floating texts rise and fade; particles fly; tyre marks fade over 6 s.
    for (const f of state.floats) { f.y -= 44 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const m of state.marks) m.life -= dt;
    state.marks = state.marks.filter((m) => m.life > 0);
    return state.events;
  }

  buildCars();
  return { state, track, reset, step, rankCars };
}

export { STEP };
