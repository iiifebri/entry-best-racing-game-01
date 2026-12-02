// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
// Car select happens on the title screen (keys 1-3 or click a card); SPACE starts.
//
// ?seed=N fixes the AI mistakes and the dust. ?shot=start|play|action|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, MUTE_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createRace } from './race.js';
import {
  ACTION_CAR1, ACTION_CAR2, ACTION_CAR3, ACTION_CONFIRM, ACTION_MUTE,
  ACTION_PAUSE, ACTION_RESTART, createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(seed);
const renderer = createRenderer(canvas);
const hud = createHud(canvas);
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
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function readMuted() {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMuted(value) {
  try {
    window.localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // Storage can be off: the mute then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race.state, scene.screen, scene.best);
    hud.draw(race.state, scene.screen, scene.best, audio.isMuted(), renderer.getView());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let muted = readMuted();
  audio.setMuted(muted);
  let accumulator = 0;
  let last = performance.now();
  let lastLamps = -1;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function drainAudioEvents() {
    const queue = race.state.eventQueue;
    while (queue.length > 0) {
      const kind = queue.shift();
      if (kind === 'slipstream') audio.slipstream();
      else if (kind === 'earlyBrake') audio.earlyBrake();
      else if (kind === 'drift') audio.slipstream();
      else if (kind === 'overtake') audio.overtake();
      else if (kind === 'scrape') audio.scrape();
      else if (kind === 'jumpStart') audio.scrape();
      else if (kind === 'lap') audio.lapChime();
      else if (kind === 'finish') audio.finishFanfare();
    }
  }

  function startGame(skipCountdown) {
    audio.ensure();
    audio.click();
    race.reset(skipCountdown);
    accumulator = 0;
    lastLamps = -1;
    screen = SCREEN_PLAY;
    announce('Playing. 3 laps of the Ridge Loop.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (race.state.results && race.state.results.total > best) {
      best = race.state.results.total;
      saveBest(best);
    }
    announce(`Race complete. Finished ${race.state.results ? race.state.results.position : 0} of 6. Total ${race.state.results ? race.state.results.total : 0}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    const clicks = input.takeClicks();
    if (actions & ACTION_MUTE) {
      muted = !muted;
      audio.setMuted(muted);
      saveMuted(muted);
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CAR1) { race.state.selectedCar = 'COMET'; audio.ensure(); audio.click(); }
      else if (actions & ACTION_CAR2) { race.state.selectedCar = 'VOLT'; audio.ensure(); audio.click(); }
      else if (actions & ACTION_CAR3) { race.state.selectedCar = 'EMBER'; audio.ensure(); audio.click(); }
      let clicked = false;
      for (const c of clicks) {
        const hit = renderer.hitTitle(c.x, c.y);
        if (hit === 'COMET' || hit === 'VOLT' || hit === 'EMBER') {
          race.state.selectedCar = hit;
          audio.ensure();
          audio.click();
          clicked = true;
        } else if (hit === 'start') {
          clicked = true;
          startGame(false);
        }
      }
      // A click on a car card selects the car; it must not also start the race
      // (pointerdown raises ACTION_CONFIRM too). An empty-area click still starts.
      if ((actions & ACTION_CONFIRM) && !clicked) startGame(false);
    } else if (screen === SCREEN_PLAY) {
      for (const c of clicks) {
        if (renderer.hitPause(c.x, c.y)) {
          screen = SCREEN_PAUSED;
          announce('Paused.');
        }
      }
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (screen === SCREEN_OVER) {
      if (actions & (ACTION_CONFIRM | ACTION_RESTART)) startGame(true);
      for (const c of clicks) startGame(true);
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const events = race.step(STEP, {
      throttle: input.throttle(),
      brake: input.brake(),
      steer: input.steer(),
      drift: input.driftHeld(),
    });
    void events;
    // Countdown beeps and the GO chord, once per lamp.
    const lamps = race.state.lampsLit;
    if (race.state.phase === 'countdown' && lamps !== lastLamps && lamps > 0) {
      audio.countdownBeep();
      lastLamps = lamps;
    }
    if (race.state.phase === 'race' && lastLamps !== 99) {
      audio.goChord();
      lastLamps = 99;
    }
    audio.engine(Math.min(1, Math.abs(race.state.player.speed) / race.state.player.spec.top));
    if (race.state.player.drifting) audio.driftStart();
    else audio.driftStop();
    drainAudioEvents();
    if (race.state.phase === 'done' && screen === SCREEN_PLAY) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(race.state, screen, best);
    if (screen !== SCREEN_TITLE) {
      hud.draw(race.state, screen, best, muted, renderer.getView());
    }
  }

  // Leaving the tab pauses a running game rather than letting cars race unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('VOLT APEX. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
