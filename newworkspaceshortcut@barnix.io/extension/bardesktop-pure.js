// Pure logic for extension/bardesktop.js. No Shell imports, so tests can load it.
import { plainRect, sameRect } from './rect.js';

// One scroll = smooth + discrete events sharing time_us; act only if both reached us.
// https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/backends/native/meta-seat-impl.c#L1333
export class scrollPairGate {
  constructor() {
    this._smoothTimeUs = null;
  }

  sawSmooth(timeUs) {
    this._smoothTimeUs = timeUs;
  }

  admits(timeUs) {
    return timeUs === this._smoothTimeUs;
  }
}

// What a click-vs-drag decision needs from a window and the pointer.
export function grabSnapshot(window, frameRect, maximizedH, maximizedV, onEmptyBar) {
  return { window, rect: plainRect(frameRect), maximizedH, maximizedV, onEmptyBar };
}

// mutter moves a maximized/tiled window only past its shake threshold, so "untouched" means "click".
// `moved`: it changed mid-grab, e.g. dragged off and re-maximized at the top edge.
// https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/compositor/meta-window-drag.c#L1378
export function isGrabClick(begin, end, moved = false) {
  return !!begin && !!end && !moved &&
    begin.window === end.window &&
    begin.onEmptyBar && end.onEmptyBar &&
    sameRect(begin.rect, end.rect) &&
    begin.maximizedH === end.maximizedH &&
    begin.maximizedV === end.maximizedV;
}
