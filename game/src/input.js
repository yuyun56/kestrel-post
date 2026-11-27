// input.js — keyboard state plus mouse-drag steering.
// Exposes a plain controls object the flight model reads each step, and a
// pressed-once queue the state machine uses for Enter / P / R style keys.

export function createInput(canvas) {
  const down = new Set();
  const pressedQueue = [];
  let dragging = false;
  let dragDX = 0;
  let dragDY = 0;
  let mousePitch = 0;
  let mouseRoll = 0;

  function onKeyDown(event) {
    const code = event.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      event.preventDefault();
    }
    if (!down.has(code)) pressedQueue.push(code);
    down.add(code);
  }
  function onKeyUp(event) {
    down.delete(event.code);
  }
  function onPointerDown(event) {
    dragging = true;
    dragDX = event.clientX;
    dragDY = event.clientY;
    if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event) {
    if (!dragging) return;
    mouseRoll = clampUnit((event.clientX - dragDX) / 140);
    mousePitch = clampUnit((dragDY - event.clientY) / 140);
  }
  function onPointerUp() {
    dragging = false;
    mouseRoll = 0;
    mousePitch = 0;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  function clampUnit(v) {
    return Math.max(-1, Math.min(1, v));
  }

  return {
    // Continuous controls for the flight model.
    readControls() {
      let pitch = 0;
      let roll = 0;
      let yaw = 0;
      let throttleDelta = 0;
      if (down.has('ArrowUp')) pitch += 1;
      if (down.has('ArrowDown')) pitch -= 1;
      if (down.has('ArrowLeft')) roll -= 1;
      if (down.has('ArrowRight')) roll += 1;
      if (down.has('KeyA')) yaw -= 1;
      if (down.has('KeyD')) yaw += 1;
      if (down.has('KeyW')) throttleDelta += 1;
      if (down.has('KeyS')) throttleDelta -= 1;
      if (dragging) {
        pitch += mousePitch;
        roll += mouseRoll;
      }
      return {
        pitch: clampUnit(pitch),
        roll: clampUnit(roll),
        yaw: clampUnit(yaw),
        throttleDelta,
      };
    },
    isDown(code) {
      return down.has(code);
    },
    // Returns true once per physical press of the given code.
    consumePressed(code) {
      const idx = pressedQueue.indexOf(code);
      if (idx === -1) return false;
      pressedQueue.splice(idx, 1);
      return true;
    },
    clearPressed() {
      pressedQueue.length = 0;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    },
  };
}
