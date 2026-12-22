// Keyboard and mouse input for the kart. Held keys drive (WASD / arrows), Shift or Space
// drifts, E/F or a mouse click fires the held item, and holding the mouse button steers
// toward the pointer. One-shot presses are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_ITEM = 4;
export const ACTION_MUTE = 8;
export const ACTION_RESPAWN = 16;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const DRIFT = new Set(['ShiftLeft', 'ShiftRight', 'Space']);
const ITEM = new Set(['KeyE', 'KeyF']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

/**
 * Wire keyboard and pointer on `target` (the canvas). The returned reader is polled once
 * per simulation step by main.js; `pointer` is in logical 1280x720 view coordinates.
 */
export function createInput(target) {
  const held = { left: false, right: false, up: false, down: false, drift: false };
  let actions = 0;
  const pointer = { x: 640, y: 360, down: false, clicked: false };

  function setHeld(code, value) {
    if (LEFT.has(code)) held.left = value;
    else if (RIGHT.has(code)) held.right = value;
    else if (UP.has(code)) held.up = value;
    else if (DOWN.has(code)) held.down = value;
    else if (DRIFT.has(code)) held.drift = value;
    else return false;
    return true;
  }

  window.addEventListener('keydown', (event) => {
    if (setHeld(event.code, true)) {
      if (event.code === 'Space' && !event.repeat) actions |= ACTION_CONFIRM;
    } else if (ITEM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_ITEM;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyM') {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (event.code === 'KeyR') {
      if (!event.repeat) actions |= ACTION_RESPAWN;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => setHeld(event.code, false));
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    for (const key of Object.keys(held)) held[key] = false;
    pointer.down = false;
  });

  function toLogical(event) {
    const rect = target.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 1280;
    pointer.y = ((event.clientY - rect.top) / rect.height) * 720;
  }
  target.addEventListener('pointermove', toLogical);
  target.addEventListener('pointerdown', (event) => {
    toLogical(event);
    pointer.down = true;
    pointer.clicked = true;
    actions |= ACTION_CONFIRM | ACTION_ITEM;
  });
  window.addEventListener('pointerup', () => {
    pointer.down = false;
  });

  return {
    pointer,
    /** The player's driving controls for one step; mouse steering is folded in by main.js. */
    controls() {
      return {
        steer: (held.right ? 1 : 0) - (held.left ? 1 : 0),
        throttle: held.up,
        brake: held.down,
        drift: held.drift,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      pointer.clicked = false;
      return taken;
    },
  };
}
