import test from 'node:test';
import assert from 'node:assert/strict';
import { TvLiteEngine } from './TvLiteEngine';

function createMockContainer() {
  const children: any[] = [];
  const noop = () => {};
  const mockCtx2d = {
    createLinearGradient: () => ({ addColorStop: noop }),
    fillRect: noop,
    beginPath: noop,
    arc: noop,
    ellipse: noop,
    moveTo: noop,
    lineTo: noop,
    closePath: noop,
    fill: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    fillStyle: '#000',
  };

  const makeEl = (tag: string): any => ({
    tagName: tag.toUpperCase(),
    width: 0,
    height: 0,
    style: {},
    parentNode: null as any,
    getContext: (kind: string) => (kind === '2d' ? mockCtx2d : null),
  });

  const container: any = {
    clientWidth: 1280,
    clientHeight: 720,
    firstChild: null,
    appendChild(child: any) {
      children.push(child);
      child.parentNode = container;
      container.firstChild = children[0] ?? null;
      return child;
    },
    removeChild(child: any) {
      const idx = children.indexOf(child);
      if (idx >= 0) children.splice(idx, 1);
      child.parentNode = null;
      container.firstChild = children[0] ?? null;
      return child;
    },
  };

  return { container, children, makeEl };
}

test('TvLiteEngine boots with zero WebGL, spawns cities, drives with telemetry, and disposes cleanly', async () => {
  const { container, children, makeEl } = createMockContainer();
  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  const rafQueue: Array<(t: number) => void> = [];

  (globalThis as any).document = {
    createElement: (tag: string) => makeEl(tag),
  };
  (globalThis as any).window = {
    location: { search: '?tv=1' },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (cb: (t: number) => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    cancelAnimationFrame: () => {},
  };

  try {
    const emitted: any[] = [];
    const engine = new TvLiteEngine(container, {
      onStatsChange: (s) => emitted.push(s),
      onContextLost: () => {},
      onError: (msg) => {
        throw new Error(`Unexpected error: ${msg}`);
      },
      forceSmartTv: true,
      skipInitialShowroom: true,
    });

    assert.equal(children.length, 1);
    assert.equal(children[0].width, 720);
    assert.equal(children[0].height, 405);

    await engine.prepareWorldSpawn({
      kind: 'coords',
      x: 10,
      z: 20,
      cityId: 'miami',
      areaLabel: 'Miami Beach',
    });

    assert.equal(engine.getActiveCityId(), 'miami');
    assert.equal(emitted.at(-1)?.currentArea, 'Miami Beach');

    engine.setTouchControl({ throttle: 1, steer: 0.4, gear: 'D', boost: true });
    assert.equal(engine.isBoostHeld(), true);

    // Step simulation frames
    for (let i = 0; i < 8; i++) {
      const cb = rafQueue.shift();
      if (cb) cb(performance.now() + i * 50);
    }

    const tel = engine.getDriveTelemetry();
    assert.ok(tel.speedKmh > 0, 'Expected speedKmh > 0 after throttle frames');
    assert.ok(tel.rpm > 800, 'Expected rpm > 800 under throttle');
    assert.equal(tel.engineState, 'running');

    engine.dispose();
    assert.equal(children.length, 0);
  } finally {
    (globalThis as any).document = prevDoc;
    (globalThis as any).window = prevWin;
  }
});
