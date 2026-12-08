// Keyboard input. The game reads a frame snapshot: held keys plus the keys
// pressed and released since the last frame, so edge actions (pass, shoot
// release, switch) are never missed between fixed steps.

const BIND = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  pass: ['KeyX', 'KeyJ'],
  shoot: ['Space', 'KeyK'],
  lob: ['KeyC', 'KeyL'],
  pause: ['KeyP', 'Escape'],
  mute: ['KeyM'],
  restart: ['KeyR'],
  enter: ['Enter', 'NumpadEnter'],
};

export function createInput(target) {
  const held = new Set();
  let pressed = new Set();
  let released = new Set();
  const block = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);

  target.addEventListener('keydown', (e) => {
    if (block.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    pressed.add(e.code);
  });
  target.addEventListener('keyup', (e) => {
    held.delete(e.code);
    released.add(e.code);
  });
  target.addEventListener('blur', () => held.clear());

  const any = (set, action) => BIND[action].some((c) => set.has(c));

  // Gamepad (standard mapping): left stick / d-pad run, A pass, X shoot,
  // B lofted ball, RB/RT sprint, Start pause. Buttons are folded into the
  // same held/pressed/released sets under virtual codes, polled each frame.
  const PAD = { 0: 'KeyX', 2: 'Space', 1: 'KeyC', 5: 'ShiftLeft', 7: 'ShiftLeft', 9: 'KeyP', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
  const padHeld = new Set();
  let stick = { x: 0, y: 0 };
  function pollPad() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && Array.from(pads).find((p) => p && p.connected);
    if (!gp) {
      stick = { x: 0, y: 0 };
      return;
    }
    const dz = (v) => (Math.abs(v) < 0.25 ? 0 : v);
    stick = { x: dz(gp.axes[0] || 0), y: dz(gp.axes[1] || 0) };
    for (const [i, code] of Object.entries(PAD)) {
      const down = gp.buttons[i] && gp.buttons[i].pressed;
      const key = `pad:${i}`;
      if (down && !padHeld.has(key)) {
        padHeld.add(key);
        held.add(code);
        pressed.add(code);
      } else if (!down && padHeld.has(key)) {
        padHeld.delete(key);
        held.delete(code);
        released.add(code);
      }
    }
  }
  if (typeof window !== 'undefined') window.addEventListener('gamepadconnected', pollPad);

  return {
    held: (a) => any(held, a),
    pressed: (a) => any(pressed, a),
    released: (a) => any(released, a),
    anyPressed: () => pressed.size > 0,
    /** Call once at the start of each rendered frame. */
    poll: pollPad,
    /** The match's per-frame control packet. */
    snapshot() {
      const kx = (any(held, 'right') ? 1 : 0) - (any(held, 'left') ? 1 : 0);
      const ky = (any(held, 'down') ? 1 : 0) - (any(held, 'up') ? 1 : 0);
      return {
        mx: kx || stick.x,
        my: ky || stick.y,
        sprint: any(held, 'sprint'),
        pass: any(pressed, 'pass'),
        lob: any(pressed, 'lob'),
        shootDown: any(pressed, 'shoot'),
        shootHeld: any(held, 'shoot'),
        shootUp: any(released, 'shoot'),
        skip: any(pressed, 'shoot') || any(pressed, 'enter'),
      };
    },
    /** Call once per rendered frame, after the frame's steps consumed the edges. */
    endFrame() {
      pressed = new Set();
      released = new Set();
    },
  };
}
