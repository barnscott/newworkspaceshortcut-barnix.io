// Top Bar & Desktop: scroll to switch workspace, click to toggle the Overview.
// Every touch point outside this file is marked "barDesktop:".
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { scrollPairGate, grabSnapshot, isGrabClick } from './bardesktop-pure.js';

// Records connections so one clear() undoes them all.
class hookSet {
  constructor() {
    this._signals = [];
    this._gestures = [];
  }

  listen(obj, signal, fn) {
    this._signals.push([obj, obj.connect(signal, fn)]);
  }

  gesture(actor, name, gesture, phase = Clutter.EventPhase.BUBBLE) {
    actor.add_action_full(name, phase, gesture);
    this._gestures.push([actor, gesture]);
  }

  clear() {
    this._signals.splice(0).forEach(([obj, id]) => obj.disconnect(id));
    this._gestures.splice(0).forEach(([actor, g]) => actor.remove_action(g));
  }
}

// Attaches a feature while its settings key is on.
class featureToggle {
  constructor(settings, key, attach) {
    this._settings = settings;
    this._key = key;
    this._attach = attach;
    this._hooks = new hookSet();
    this._on = false;
    this._keyId = settings.connect(`changed::${key}`, () => this._sync());
    this._sync();
  }

  destroy() {
    this._settings.disconnect(this._keyId);
    this._hooks.clear();
    this._on = false;
    this._settings = null;
  }

  _sync() {
    const on = this._settings.get_boolean(this._key);
    if (on === this._on) return;
    this._on = on;
    if (on) this._attach(this._hooks);
    else this._hooks.clear();
  }
}

// Desktop wallpaper only: Overview and lock-screen backgrounds live outside window_group.
function isBackground(event) {
  const actor = global.stage.get_event_actor(event);
  return actor instanceof Meta.BackgroundActor && global.window_group.contains(actor);
}

// True over the bar itself, not over one of its items.
function onEmptyBar() {
  const [x, y] = global.get_pointer();
  return global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y) === Main.panel;
}

// GNOME's handler: direction, edges, RTL, and its shared 150 ms limit.
// https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/windowManager.js#L1907
function switchOnScroll(gate, event) {
  const timeUs = event.get_time_us();
  if (event.get_scroll_direction() === Clutter.ScrollDirection.SMOOTH) {
    gate.sawSmooth(timeUs);
    return Clutter.EVENT_PROPAGATE;
  }
  if (!gate.admits(timeUs)) return Clutter.EVENT_PROPAGATE;
  return Main.wm.handleWorkspaceScroll(event);
}

// Same guard as the Activities button and hot corner.
function toggleOverview() {
  if (Main.overview.shouldToggleByCornerOrButton())
    Main.overview.toggle();
}

function panelScroll(hooks) {
  const gate = new scrollPairGate();
  hooks.listen(Main.panel, 'scroll-event', (_a, event) => switchOnScroll(gate, event));
}

// The stage, because non-reactive window_group never receives wallpaper input.
function desktopScroll(hooks) {
  const gate = new scrollPairGate();
  hooks.listen(global.stage, 'scroll-event', (_a, event) =>
    isBackground(event) ? switchOnScroll(gate, event) : Clutter.EVENT_PROPAGATE);
}

// Gesture when no window is below; the panel's window grab when one is.
function panelClick(hooks) {
  const click = new Clutter.ClickGesture({ required_button: Clutter.BUTTON_PRIMARY });
  // GNOME's drag gesture recognizes on every press; without this it cancels ours.
  const drag = Main.panel.get_action('window-drag');
  if (drag) {
    drag.can_not_cancel(click);
    click.can_not_cancel(drag);
  }
  click.connect('recognize', toggleOverview);
  // Target phase: only presses on the panel itself, i.e. its empty space.
  hooks.gesture(Main.panel, 'barDesktop-panel-click', click, Clutter.EventPhase.TARGET);

  let begin = null;
  const snap = win => grabSnapshot(win, win.get_frame_rect(),
    win.maximized_horizontally, win.maximized_vertically, onEmptyBar());
  hooks.listen(global.display, 'grab-op-begin', (_d, win, op) => {
    begin = op === Meta.GrabOp.MOVING && win && onEmptyBar() ? snap(win) : null;
  });
  hooks.listen(global.display, 'grab-op-end', (_d, win) => {
    if (begin && win && isGrabClick(begin, snap(win))) toggleOverview();
    begin = null;
  });
}

function desktopClick(hooks) {
  const click = new Clutter.ClickGesture({ required_button: Clutter.BUTTON_PRIMARY });
  // Compete only for presses that land on wallpaper.
  click.connect('should-handle-sequence', (_g, event) => isBackground(event));
  click.connect('recognize', toggleOverview);
  hooks.gesture(global.stage, 'barDesktop-desktop-click', click);
}

export class barDesktop {
  constructor(settings) {
    this._toggles = [
      new featureToggle(settings, 'panel-scroll-toggle', panelScroll),
      new featureToggle(settings, 'desktop-scroll-toggle', desktopScroll),
      new featureToggle(settings, 'panel-click-toggle', panelClick),
      new featureToggle(settings, 'desktop-click-toggle', desktopClick),
    ];
  }

  destroy() {
    this._toggles.forEach(t => t.destroy());
    this._toggles = null;
  }
}
