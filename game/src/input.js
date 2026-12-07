// Keyboard and mouse input for the Halcyon Reach.
// Keyboard: WASD or arrows to thrust, Space to brake, E to hold the
// survey scanner, P to pause, M to mute. Mouse: click space to set a nav
// target (the autopilot flies there), click a planet to select it and read
// its scan, click the Survey button to scan. No input ever leaves the page.

export function createInput() {
  return {
    keys: new Set(),
    thrustX: 0,
    thrustY: 0,
    brake: false,
    surveyHeld: false,
    clicked: null, // { x, y } in canvas pixels, consumed by the game loop
    pressed: new Set(), // keys pressed since last read, consumed by the loop
  };
}

export function bindInput(input, canvas, callbacks) {
  const onKeyDown = (event) => {
    if (event.repeat) return;
    input.keys.add(event.code);
    input.pressed.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (event.code === 'KeyM') callbacks.onMute?.();
    if (event.code === 'KeyP' || event.code === 'Escape') callbacks.onPause?.();
  };
  const onKeyUp = (event) => {
    input.keys.delete(event.code);
  };
  const onMouseDown = (event) => {
    const rect = canvas.getBoundingClientRect();
    input.clicked = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const onBlur = () => {
    input.keys.clear();
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousedown', onMouseDown);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('mousedown', onMouseDown);
  };
}

/** Fold the held keys into a thrust vector for this frame. */
export function readThrust(input) {
  let x = 0;
  let y = 0;
  if (input.keys.has('KeyA') || input.keys.has('ArrowLeft')) x -= 1;
  if (input.keys.has('KeyD') || input.keys.has('ArrowRight')) x += 1;
  if (input.keys.has('KeyW') || input.keys.has('ArrowUp')) y -= 1;
  if (input.keys.has('KeyS') || input.keys.has('ArrowDown')) y += 1;
  const mag = Math.hypot(x, y);
  if (mag > 0) {
    x /= mag;
    y /= mag;
  }
  input.thrustX = x;
  input.thrustY = y;
  input.brake = input.keys.has('Space');
  input.surveyHeld = input.keys.has('KeyE');
  return input;
}

/** True once for a key pressed since the last call; the press is consumed. */
export function consumePress(input, code) {
  if (input.pressed.has(code)) {
    input.pressed.delete(code);
    return true;
  }
  return false;
}
