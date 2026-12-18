// Tests No Overview at start-up. Run: gjs -m tests/test-nooverview.js
import { noOverview } from '../newworkspaceshortcut@barnix.io/extension/nooverview.js';
import { check, fail, finish } from './harness.js';

const KEY = 'no-overview-on-startup';

function fakeSettings(on) {
  const values = { [KEY]: on };
  return { values, get_boolean: k => values[k] };
}

// Mirrors LayoutManager: _startingUp clears before 'startup-complete' is emitted.
function fakeLayout(startingUp) {
  const handlers = new Map();
  let nextId = 1;
  return {
    _startingUp: startingUp,
    connect(signal, fn) {
      const id = nextId++;
      handlers.set(id, [signal, fn]);
      return id;
    },
    disconnect(id) {
      if (!handlers.delete(id)) throw new Error(`no handler ${id}`);
    },
    emit(signal) {
      if (signal === 'startup-complete') this._startingUp = false;
      for (const [s, fn] of [...handlers.values()])
        if (s === signal) fn(this);
    },
    count(signal) {
      return [...handlers.values()].filter(([s]) => s === signal).length;
    },
  };
}

// Mirrors Overview: hide() starts the close animation, and visible stays true until it ends.
function fakeOverview(open, { throws = false } = {}) {
  return {
    visible: open,
    visibleTarget: open,
    _activationTime: 0,
    hides: 0,
    hide() {
      this.hides++;
      if (throws) throw new Error('hide failed');
      this.visibleTarget = false;
    },
    reopen() {
      this.visible = this.visibleTarget = true;
    },
  };
}

const fresh = () => ({ startupHandled: false });

function noThrow(label, fn) {
  try {
    fn();
    check(label, 'no throw', 'no throw');
  } catch (e) {
    fail(`${label}: ${e}`);
    check(label, 'threw', 'no throw');
  }
}

print('\n=== early path ===');
{
  const state = fresh(), lm = fakeLayout(true), ov = fakeOverview(true);
  new noOverview(fakeSettings(true), lm, ov, state);
  check('early, on: no hide before startup-complete', ov.hides, 0);
  check('early, on: one handler connected', lm.count('startup-complete'), 1);
  lm.emit('startup-complete');
  check('early, on: hides once at startup-complete', ov.hides, 1);
  check('early, on: handler disconnected', lm.count('startup-complete'), 0);
  check('early, on: startupHandled', state.startupHandled, true);
}
{
  const state = fresh(), lm = fakeLayout(true), ov = fakeOverview(true);
  new noOverview(fakeSettings(false), lm, ov, state);
  lm.emit('startup-complete');
  check('early, off: leaves the Overview', ov.hides, 0);
  check('early, off: startupHandled', state.startupHandled, true);
}
{
  const state = fresh(), lm = fakeLayout(true), ov = fakeOverview(true);
  const settings = fakeSettings(false);
  new noOverview(settings, lm, ov, state);
  settings.values[KEY] = true;
  lm.emit('startup-complete');
  check('early: setting read at startup-complete', ov.hides, 1);
}

print('\n=== late path ===');
{
  const state = fresh(), lm = fakeLayout(false), ov = fakeOverview(true);
  new noOverview(fakeSettings(true), lm, ov, state);
  check('late, on, visible: closes at once', ov.hides, 1);
  check('late, on, visible: nothing connected', lm.count('startup-complete'), 0);
  check('late, on, visible: startupHandled', state.startupHandled, true);
}

print('\n=== other hider ran first ===');
{
  const state = fresh(), ov = fakeOverview(false);
  new noOverview(fakeSettings(true), fakeLayout(false), ov, state);
  check('other hider ran first (late): no hide', ov.hides, 0);
  check('other hider ran first (late): startupHandled', state.startupHandled, true);
}
{
  const state = fresh(), lm = fakeLayout(true), ov = fakeOverview(true);
  new noOverview(fakeSettings(true), lm, ov, state);
  ov.visible = ov.visibleTarget = false;
  lm.emit('startup-complete');
  check('other hider ran first (early): no hide', ov.hides, 0);
}
{
  const state = fresh(), ov = fakeOverview(true);
  ov.visibleTarget = false;
  new noOverview(fakeSettings(true), fakeLayout(false), ov, state);
  check('other hider is still closing it: no hide', ov.hides, 0);
}

print('\n=== user reopened the Overview before a late enable ===');
{
  const state = fresh(), ov = fakeOverview(true);
  ov._activationTime = 12.5;
  new noOverview(fakeSettings(true), fakeLayout(false), ov, state);
  check('late, Overview opened by show() since start-up: no hide', ov.hides, 0);
  check('late, Overview opened by show() since start-up: startupHandled', state.startupHandled, true);
}
{
  const state = fresh(), ov = fakeOverview(true);
  delete ov._activationTime;
  new noOverview(fakeSettings(true), fakeLayout(false), ov, state);
  check('late, _activationTime missing: still closes', ov.hides, 1);
}

print('\n=== once per shell process ===');
{
  const state = fresh(), ov = fakeOverview(true);
  const a = new noOverview(fakeSettings(false), fakeLayout(false), ov, state);
  a.destroy();
  new noOverview(fakeSettings(true), fakeLayout(false), ov, state);
  check('late, off, then switch turned on (F9): no hide', ov.hides, 0);
}
{
  const state = fresh(), lm = fakeLayout(true), ov = fakeOverview(true);
  const a = new noOverview(fakeSettings(true), lm, ov, state);
  lm.emit('startup-complete');
  a.destroy();
  ov.reopen();
  new noOverview(fakeSettings(true), lm, ov, state);
  check('unlock after early path: hides only once in total', ov.hides, 1);
}
{
  const state = fresh(), lm = fakeLayout(true), ov = fakeOverview(true);
  const a = new noOverview(fakeSettings(true), lm, ov, state);
  a.destroy();
  check('turned off before startup-complete (F8): disconnected', lm.count('startup-complete'), 0);
  check('turned off before startup-complete (F8): not handled yet', state.startupHandled, false);
  new noOverview(fakeSettings(true), lm, ov, state);
  check('turned off before startup-complete (F8): reconnected', lm.count('startup-complete'), 1);
  lm.emit('startup-complete');
  check('turned off before startup-complete (F8): hides once', ov.hides, 1);
}
{
  const state = fresh(), lm = fakeLayout(true), ov = fakeOverview(true);
  const a = new noOverview(fakeSettings(true), lm, ov, state);
  a.destroy();
  lm._startingUp = false;
  new noOverview(fakeSettings(true), lm, ov, state);
  check('turned off early, re-enabled late: hides', ov.hides, 1);
}

print('\n=== failure handling ===');
for (const value of [undefined, 1]) {
  const state = fresh(), lm = fakeLayout(value), ov = fakeOverview(true);
  new noOverview(fakeSettings(true), lm, ov, state);
  check(`_startingUp ${value}: nothing connected`, lm.count('startup-complete'), 0);
  check(`_startingUp ${value}: no hide`, ov.hides, 0);
  check(`_startingUp ${value}: startupHandled`, state.startupHandled, true);
}
{
  const state = fresh(), ov = fakeOverview(true, { throws: true });
  noThrow('late: hide throws, constructor does not',
    () => new noOverview(fakeSettings(true), fakeLayout(false), ov, state));
  check('late: hide throws, startupHandled', state.startupHandled, true);
}
{
  const state = fresh(), lm = fakeLayout(true), ov = fakeOverview(true, { throws: true });
  new noOverview(fakeSettings(true), lm, ov, state);
  noThrow('early: hide throws, emit does not', () => lm.emit('startup-complete'));
  check('early: hide throws, startupHandled', state.startupHandled, true);
  check('early: hide throws, handler disconnected', lm.count('startup-complete'), 0);
}
{
  const lm = fakeLayout(true);
  const waiting = new noOverview(fakeSettings(true), lm, fakeOverview(true), fresh());
  noThrow('destroy is idempotent while waiting', () => { waiting.destroy(); waiting.destroy(); });
  const done = new noOverview(fakeSettings(true), fakeLayout(false), fakeOverview(true), fresh());
  noThrow('destroy is idempotent after finishing', () => { done.destroy(); done.destroy(); });
}

// Mutates the real module-scope state, so it must run last.
print('\n=== default state ===');
{
  const ov = fakeOverview(true);
  new noOverview(fakeSettings(true), fakeLayout(false), ov);
  check('default state is module scope: first instance hides', ov.hides, 1);
  ov.reopen();
  new noOverview(fakeSettings(true), fakeLayout(false), ov);
  check('default state is module scope: second instance does not', ov.hides, 1);
}

finish();
