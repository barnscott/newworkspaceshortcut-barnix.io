// Top Bar & Desktop: scroll to switch workspace, click to toggle the Overview.
// Every touch point outside this file is marked "barDesktop:".
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { scrollPairGate, grabSnapshot, isGrabClick } from './bardesktop-pure.js';

// Records connections so one clear() undoes them all.
class hookSet {
  constructor() {
    this._signals = [];
    this._gestures = [];
    this._idles = new Set();
    this._children = [];
  }

  listen(obj, signal, fn) {
    this._signals.push([obj, obj.connect(signal, fn)]);
  }

  gesture(actor, name, gesture, phase = Clutter.EventPhase.BUBBLE) {
    actor.add_action_full(name, phase, gesture);
    this._gestures.push([actor, gesture]);
  }

  // Runs fn once when idle, unless clear() comes first.
  idle(fn) {
    const id = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
      this._idles.delete(id);
      fn();
      return GLib.SOURCE_REMOVE;
    });
    this._idles.add(id);
  }

  // A set for short-lived connections; clearing this one clears it too.
  child() {
    const set = new hookSet();
    this._children.push(set);
    return set;
  }

  clear() {
    this._signals.splice(0).forEach(([obj, id]) => obj.disconnect(id));
    this._gestures.splice(0).forEach(([actor, g]) => actor.remove_action(g));
    this._idles.forEach(id => GLib.source_remove(id));
    this._idles.clear();
    this._children.splice(0).forEach(set => set.clear());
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
    if (!on) {
      this._hooks.clear();
      return;
    }
    try {
      this._attach(this._hooks);
    } catch (e) {
      // One broken feature must not take the rest of the extension down.
      console.error(`barDesktop: ${this._key} could not start`, e);
      this._hooks.clear();
      this._on = false;
    }
  }
}

// Desktop wallpaper only: Overview and lock-screen backgrounds live outside window_group.
function isBackground(event) {
  const actor = global.stage.get_event_actor(event);
  return actor instanceof Meta.BackgroundActor && global.window_group.contains(actor);
}

// The event behind a grab signal, if it is a primary-button or touch press/release.
function grabEvent(buttonType, touchType) {
  const event = Clutter.get_current_event();
  const type = event?.type();
  if (type === touchType) return event;
  if (type === buttonType && event.get_button() === Clutter.BUTTON_PRIMARY) return event;
  return null;
}

// True if the event is over the bar itself, not one of its items.
function onEmptyBar(event) {
  const [x, y] = event.get_coords();
  return global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y) === Main.panel;
}

// GNOME's handler: direction, edges, RTL, and its shared 150 ms limit.
// https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/windowManager.js#L1907
function switchOnScroll(gate, event) {
  // Super+scroll stays GNOME's, including its finger-following touchpad swipe.
  const { compositorModifiers } = global.display;
  if (compositorModifiers && (event.get_state() & compositorModifiers) === compositorModifiers)
    return Clutter.EVENT_PROPAGATE;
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
  // Only presses on the panel itself, i.e. its empty space. TARGET phase is mutter 50+.
  click.connect('should-handle-sequence', (_g, event) => global.stage.get_event_actor(event) === Main.panel);
  click.connect('recognize', toggleOverview);
  hooks.gesture(Main.panel, 'barDesktop-panel-click', click,
    Clutter.EventPhase.TARGET ?? Clutter.EventPhase.BUBBLE);

  // GNOME's drag starts on any button; only a primary click or a tap counts.
  let begin = null;
  let moved = false;
  const during = hooks.child();
  const snap = (win, event) => grabSnapshot(win, win.get_frame_rect(),
    win.maximized_horizontally, win.maximized_vertically, onEmptyBar(event));
  hooks.listen(global.display, 'grab-op-begin', (_d, win, op) => {
    during.clear();
    const press = grabEvent(Clutter.EventType.BUTTON_PRESS, Clutter.EventType.TOUCH_BEGIN);
    begin = op === Meta.GrabOp.MOVING && win && press ? snap(win, press) : null;
    moved = false;
    if (!begin) return;
    // Any change mid-grab is a drag, even one undone by the release.
    for (const signal of ['position-changed', 'size-changed',
      'notify::maximized-horizontally', 'notify::maximized-vertically'])
      during.listen(win, signal, () => { moved = true; });
  });
  hooks.listen(global.display, 'grab-op-end', (_d, win) => {
    during.clear();
    const release = grabEvent(Clutter.EventType.BUTTON_RELEASE, Clutter.EventType.TOUCH_END);
    // The drag is still active here, and the Overview won't open during one.
    if (begin && win && release && isGrabClick(begin, snap(win, release), moved))
      hooks.idle(toggleOverview);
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
