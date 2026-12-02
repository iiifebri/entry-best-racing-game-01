// Keyboard and pointer input. Held keys give throttle, brake and steering; one-shot
// presses (start or restart, pause, mute, car select) are queued as bit flags and taken
// once by the loop, so a press between two frames is never lost and never counted twice.
// Pointer clicks are queued with their field coordinates for the menu hit tests.

import { FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;
export const ACTION_CAR1 = 16;
export const ACTION_CAR2 = 32;
export const ACTION_CAR3 = 64;

const THROTTLE = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const DRIFT = new Set(['Space']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);
const CAR1 = new Set(['Digit1', 'Numpad1']);
const CAR2 = new Set(['Digit2', 'Numpad2']);
const CAR3 = new Set(['Digit3', 'Numpad3']);

export function createInput(target) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let drift = false;
  let actions = 0;
  let clicks = [];

  function fieldPoint(clientX, clientY) {
    const rect = target.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    return { x: (clientX - rect.left - ox) / scale, y: (clientY - rect.top - oy) / scale };
  }

  window.addEventListener('keydown', (event) => {
    if (THROTTLE.has(event.code)) up = true;
    else if (BRAKE.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (DRIFT.has(event.code)) {
      drift = true;
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (CAR1.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CAR1;
    } else if (CAR2.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CAR2;
    } else if (CAR3.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CAR3;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (THROTTLE.has(event.code)) up = false;
    else if (BRAKE.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (DRIFT.has(event.code)) drift = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    drift = false;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    clicks.push(fieldPoint(event.clientX, event.clientY));
  });

  return {
    /** True while the throttle key is held. */
    throttle() { return up; },
    /** True while the brake key is held. */
    brake() { return down; },
    /** -1 for left, 1 for right, 0 for neither or both. */
    steer() { return (right ? 1 : 0) - (left ? 1 : 0); },
    /** True while SPACE is held (drift). */
    driftHeld() { return drift; },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The pointer clicks since the last call, in field coordinates. */
    takeClicks() {
      const taken = clicks;
      clicks = [];
      return taken;
    },
  };
}
