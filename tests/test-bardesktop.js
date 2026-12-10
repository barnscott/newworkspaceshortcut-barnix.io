// Tests Top Bar & Desktop's pure logic. Run: gjs -m tests/test-bardesktop.js
import { scrollPairGate, grabSnapshot, isGrabClick } from '../newworkspaceshortcut@barnix.io/extension/bardesktop-pure.js';
import { check, finish } from './harness.js';

print('\n=== scrollPairGate ===');
{
  const g = new scrollPairGate();
  check('fresh gate rejects', g.admits(100), false);
}
{
  const g = new scrollPairGate();
  g.sawSmooth(100);
  check('wheel: smooth then discrete, same time_us', g.admits(100), true);
}
{
  const g = new scrollPairGate();
  g.sawSmooth(200);
  check('touchpad: first discrete at the smooth time_us', g.admits(200), true);
  check('touchpad: second discrete at the same time_us', g.admits(200), true);
}
{
  const g = new scrollPairGate();
  g.sawSmooth(300);
  g.sawSmooth(315);
  check('high-res wheel: discrete shares the last smooth time_us', g.admits(315), true);
}
{
  const g = new scrollPairGate();
  g.sawSmooth(600);
  check('touchpad over volume: lone discrete rejected', g.admits(700), false);
}
{
  const g = new scrollPairGate();
  g.sawSmooth(800);
  g.sawSmooth(900);
  check('stale smooth: older time_us rejected', g.admits(800), false);
}

print('\n=== grabSnapshot ===');
{
  const live = { x: 0, y: 32, width: 1440, height: 928 };
  const s = grabSnapshot('w', live, true, true, true);
  live.x = 99;
  check('copies the rect, not a live reference', s.rect.x, 0);
  check('keeps the window', s.window, 'w');
}

print('\n=== isGrabClick ===');
{
  const win = { id: 'a' };
  const other = { id: 'b' };
  const maxRect = { x: 0, y: 32, width: 1440, height: 928 };
  const snap = (o = {}) => grabSnapshot(o.window ?? win, o.rect ?? maxRect,
    o.maxH ?? true, o.maxV ?? true, o.onBar ?? true);

  check('unchanged maximized window, on the bar at both ends', isGrabClick(snap(), snap()), true);
  const tiled = { rect: { x: 0, y: 32, width: 720, height: 928 }, maxH: false };
  check('unchanged snapped window', isGrabClick(snap(tiled), snap(tiled)), true);
  check('rect moved', isGrabClick(snap(), snap({ rect: { x: 252, y: 316, width: 600, height: 400 } })), false);
  check('maximizedV changed', isGrabClick(snap(), snap({ maxV: false })), false);
  check('maximizedH changed', isGrabClick(snap(), snap({ maxH: false })), false);
  check('ended off the bar', isGrabClick(snap(), snap({ onBar: false })), false);
  check('began off the bar', isGrabClick(snap({ onBar: false }), snap()), false);
  check('different window', isGrabClick(snap(), snap({ window: other })), false);
  check('null begin', isGrabClick(null, snap()), false);
  check('null end', isGrabClick(snap(), null), false);
  check('window changed during the grab, back in place at the end', isGrabClick(snap(), snap(), true), false);
  check('window never changed during the grab', isGrabClick(snap(), snap(), false), true);
}

finish();
