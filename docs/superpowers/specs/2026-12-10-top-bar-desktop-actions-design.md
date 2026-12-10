# Top Bar & Desktop Actions — Design

**Release:** 512 · **Date:** 2026-12-10 · **Branch:** `feature/workspace-scroll` · **Status:** draft. §5 confirmed by the live probe on GNOME 51.1 (§10).

**Implements:** [`2026-12-10-top-bar-desktop-actions-spec.md`](2026-12-10-top-bar-desktop-actions-spec.md), referred to below as *the spec*. Requirement numbers (R1…) and section numbers in the form *spec §n* refer to it.

---

## 1. Files

| File | Status | Contents |
|---|---|---|
| `newworkspaceshortcut@barnix.io/extension/bardesktop-pure.js` | new | `scrollPairGate`, `grabSnapshot`, `isGrabClick`. No Shell imports. |
| `newworkspaceshortcut@barnix.io/extension/bardesktop.js` | new | `hookSet`, `featureToggle`, the four feature functions, `barDesktop` (the only export used elsewhere) |
| `tests/test-bardesktop.js` | new | Unit tests for `bardesktop-pure.js` |
| `newworkspaceshortcut@barnix.io/extension.js` | edit | 3 marked blocks (§6) |
| `newworkspaceshortcut@barnix.io/schemas/…gschema.xml` | edit | 4 keys (§7) |
| `newworkspaceshortcut@barnix.io/prefs.js` | edit | 1 marked page block (§8) |
| `newworkspaceshortcut@barnix.io/metadata.json` | edit | 512, description (§9) |
| `README.md`, `CHANGELOG.md` | edit | §9 |

**Reused, not re-implemented (R13):**
- Shell: `Main.wm.handleWorkspaceScroll`, `Main.overview.shouldToggleByCornerOrButton` + `Main.overview.toggle`, `Main.panel.get_action('window-drag')`.
- Extension: `plainRect` and `sameRect` from `extension/rect.js`; `makePage`, `makeGroup` and `addSwitchRow` from `prefs.js`; `check` and `finish` from `tests/harness.js`.

No existing extension function changes. The only edits to existing files are the marked seams.

---

## 2. Structure

```
barDesktop (export)                   one per enable(); owns four featureToggles
 └─ featureToggle(settings, key, attachFn)
     ├─ watches changed::<key>
     ├─ on  → attachFn(hooks)         a feature function wires its handlers into hooks
     └─ off → hooks.clear()           every handler, gesture and timeout goes in one call
         hookSet                       records what was connected, so clear() can undo it
```

A **feature function** is the whole of a feature: what to connect, and what to do when it fires. Removing one feature means deleting its function, its line in `barDesktop`, its schema key and its Preferences row.

Why functions rather than subclasses: a base class constructor would call `attach` before a subclass had set its fields. Passing a function avoids that ordering trap and keeps each feature under 15 lines.

---

## 3. `extension/bardesktop-pure.js`

```js
// Pure logic for extension/bardesktop.js. No Shell imports, so tests can load it.
import { plainRect, sameRect } from './rect.js';

// One scroll = smooth + discrete events sharing time_us; act only if both reached us.
// https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/backends/native/meta-seat-impl.c#L1245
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
// https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/compositor/meta-window-drag.c#L1378
export function isGrabClick(begin, end) {
  return !!begin && !!end &&
    begin.window === end.window &&
    begin.onEmptyBar && end.onEmptyBar &&
    sameRect(begin.rect, end.rect) &&
    begin.maximizedH === end.maximizedH &&
    begin.maximizedV === end.maximizedV;
}
```

---

## 4. `extension/bardesktop.js`

```js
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

  // Runs fn once when idle, unless clear() comes first.
  idle(fn) { /* GLib.idle_add, id kept in this._idles */ }

  clear() {
    this._signals.splice(0).forEach(([obj, id]) => obj.disconnect(id));
    this._gestures.splice(0).forEach(([actor, g]) => actor.remove_action(g));
    // …and removes every pending idle source.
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

// The event behind a grab signal, if it is a primary-button or touch press/release.
function grabEvent(buttonType, touchType) { /* Clutter.get_current_event(), filtered */ }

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

function desktopScroll(hooks) {
  const gate = new scrollPairGate();
  hooks.listen(global.stage, 'scroll-event', (_a, event) =>
    isBackground(event) ? switchOnScroll(gate, event) : Clutter.EVENT_PROPAGATE);
}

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
```

Notes:
- **A new gate on every attach.** No `time_us` survives a toggle-off/on.
- **The two scroll gates are separate.** A desktop scroll never admits a panel scroll, or the reverse.
- **`handleWorkspaceScroll` returns `EVENT_STOP` when it acted**, including a no-op move at the first or last workspace. A smooth event, or one refused by the 150 ms limit, propagates.
- **Super+scroll is left to GNOME (found in adversarial review).** `switchOnScroll` propagates any scroll with the compositor modifier held. GNOME's stage handler then switches for a wheel, and its finger-following swipe tracker keeps touchpad scrolls. Before this, the top-bar handler (which runs before the stage) switched mid-swipe and `animateSwitch` disabled the tracker.
- **A feature that throws while attaching stays off.** `_sync` catches it, logs `barDesktop: <key> could not start`, and clears that feature's hooks, so an API difference on an untested GNOME version can't break the extension's `enable()`.
- **Idempotent.** `_sync` compares against `_on`, so a repeated `changed::` signal never stacks hooks. `destroy()` clears unconditionally.
- **Lock/unlock.** Shell calls `disable()`, which destroys everything; `enable()` rebuilds it. No state is worth keeping across a lock.
- **Desktop hooks on `global.stage`, not `global.window_group`.** Clutter delivers an event only to reactive actors and the stage ([`clutter-actor.c#L18881`](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/clutter/clutter/clutter-actor.c#L18881)). `window_group` is not reactive, and the probe confirms it never sees wallpaper input (§10.3). GNOME's own Super+scroll handler is a stage `scroll-event` handler too. The stage hooks need no re-attaching when wallpaper or monitors change.
- **`isBackground` checks `window_group.contains(actor)`.** This keeps the spec's guarantee (spec §5) that Overview and lock-screen backgrounds never match, now that the hook sits above them.
- **Super+scroll over the desktop.** GNOME's stage handler was connected first. It switches and returns `EVENT_STOP`, so ours never runs. When its 150 ms limit refuses, ours is refused by the same limit.

---

## 5. Click mechanism (confirmed on 51.1)

The probe (§10) chose mechanism P1, a `Clutter.ClickGesture`, on both surfaces. The panel needs the gesture plus the grab path. The desktop gesture sits on the stage. Raw signals (P2) are not viable on the panel: GNOME's window-drag gesture takes every panel press, so `button-press-event` never reaches `Main.panel`.

### 5.1 Top Bar Click

There are two paths. A press on the empty bar takes exactly one of them:

| Press on empty bar | What GNOME does | Our path |
|---|---|---|
| No draggable window below | window-drag gesture recognizes and does nothing (51), or `_onButtonPress` propagates (49) | **Gesture**: our `ClickGesture` recognizes on release |
| Draggable (maximized/tiled) window below | `begin_grab_op(MOVING)`: the release goes to mutter's grab, and our gesture never recognizes | **Grab**: `grab-op-begin`/`grab-op-end`, `isGrabClick` |

```js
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

  // GNOME's drag starts on any button; only a primary click or a tap counts.
  let begin = null;
  const snap = (win, event) => grabSnapshot(win, win.get_frame_rect(),
    win.maximized_horizontally, win.maximized_vertically, onEmptyBar(event));
  hooks.listen(global.display, 'grab-op-begin', (_d, win, op) => {
    const press = grabEvent(Clutter.EventType.BUTTON_PRESS, Clutter.EventType.TOUCH_BEGIN);
    begin = op === Meta.GrabOp.MOVING && win && press ? snap(win, press) : null;
  });
  hooks.listen(global.display, 'grab-op-end', (_d, win) => {
    const release = grabEvent(Clutter.EventType.BUTTON_RELEASE, Clutter.EventType.TOUCH_END);
    // The drag is still active here, and the Overview won't open during one.
    if (begin && win && release && isGrabClick(begin, snap(win, release)))
      hooks.idle(toggleOverview);
    begin = null;
  });
}
```

- **`can_not_cancel` is set in both directions.** GNOME's drag gesture can't cancel ours, and ours never cancels GNOME's drag. Clutter stores these as weak references, so nothing lingers after `hooks.clear()` removes our gesture (spec §4.7; [`clutter-gesture.c#L1810`](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/clutter/clutter/clutter-gesture.c#L1810)).
- **`get_action('window-drag')`** looks up GNOME's own gesture by the name GNOME registered it under. That name is GNOME API, not a private field. On 49 it returns `null`: 49 uses a signal handler, which propagates when no drag starts.
- **The two paths are exclusive.** In the probe, every press with a draggable window below started a grab and the gesture never recognized. Every press without one recognized the gesture and started no grab. If a future GNOME ever fired both, `shouldToggleByCornerOrButton()` would refuse the second toggle.
- **Without `can_not_cancel` the gesture is dead.** The probe's plain gesture never recognized: GNOME's drag gesture cancels it on press. The shielded one recognized for mouse and touch.
- **The grab path only accepts a `MOVING` grab that began with the pointer on the empty bar.** The panel's grab is exactly `Meta.GrabOp.MOVING` (logged as `WINDOW_BASE`, the same value). An Alt+drag or titlebar drag begins over a window, and a keyboard move has a different op, so neither qualifies.
- **The toggle waits for idle (found in code review).** mutter emits `grab-op-end` before the drag's `ended` signal, and only `ended` clears the compositor's current drag ([`meta-window-drag.c#L421`](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/compositor/meta-window-drag.c#L421)). Inside the handler `global.display.is_grabbed()` is still true, so `Overview._syncGrab()` would hide the Overview again at once. `hookSet.idle()` runs the toggle after the drag is gone, and `clear()` cancels it if the feature is switched off first.
- **Only a primary click or a tap counts, judged by its own event (found in code review).** GNOME 50/51's drag gesture starts the grab for any button, and mutter ends it on a middle release, so the pointer alone would let a middle-click through. `grabEvent()` reads `Clutter.get_current_event()` at both signals: a `BUTTON_PRESS`/`BUTTON_RELEASE` with the primary button, or a `TOUCH_BEGIN`/`TOUCH_END`. `onEmptyBar(event)` picks at that event's coordinates, so touch works on 49–51 without the grab sprite (which `grab-op-begin` only passes from 51). A grab ended by Escape has no qualifying event, so it never counts.
- **A window that changed during the grab is a drag (found in adversarial review).** A maximized window dragged down and back to the top edge is re-maximized by mutter before `grab-op-end` (`end_grab_op` processes the tile preview first), and an X11 window's rect updates at once, so both snapshots match. `panelClick` therefore watches `position-changed`, `size-changed` and `notify::maximized-*` on the grabbed window via a child `hookSet`, and `isGrabClick(begin, end, moved)` rejects any change. A click, or jitter under mutter's shake threshold, emits none of them.
- **GNOME 49 has no TARGET phase (found in adversarial review).** mutter 49's `ClutterEventPhase` is only CAPTURE and BUBBLE. The gesture uses `TARGET ?? BUBBLE`, plus a `should-handle-sequence` filter on `get_event_actor(event) === Main.panel`, so presses on panel items never count on any version.
- **What counts as a click on the grab path.** A press-release with 3 px of jitter keeps the rect, so it is a click. A drag that unmaximizes changes the rect, so it is not. A 20 px drag on a snapped window keeps the rect, because mutter waits for the shake threshold, but it ends off the bar, so it is not a click either.

### 5.2 Desktop Click

```js
function desktopClick(hooks) {
  const click = new Clutter.ClickGesture({ required_button: Clutter.BUTTON_PRIMARY });
  // Compete only for presses that land on wallpaper.
  click.connect('should-handle-sequence', (_g, event) => isBackground(event));
  click.connect('recognize', toggleOverview);
  hooks.gesture(global.stage, 'barDesktop-desktop-click', click);
}
```

- **Long-press versus click (R10).** GNOME's background `LongPressGesture` recognizes first on a long hold and cancels ours, so a long-press opens only the menu (confirmed by the probe). `ClickGesture` cancels itself once the pointer moves past its 36 px cancel threshold, so a press-drag-release is not a click (also confirmed).
- **Right-click** uses the background's own secondary `ClickGesture`. Ours requires the primary button, so it never competes.
- **`should-handle-sequence`** stops our gesture from even joining a sequence that started anywhere other than a desktop background actor. It never touches window or shell-UI input. In the probe it returned false for every panel press and touch.

### 5.3 Fallback (not needed)

The probe rejected neither gesture, so no raw-signal fallback is built. Had one been needed, it would only have worked on the desktop: raw presses reach the stage there, but on the panel GNOME's gesture takes them first.

---

## 6. `extension.js` seam

```js
// barDesktop: remove with extension/bardesktop.js
import { barDesktop } from './extension/bardesktop.js';

// end of enable(), after the snapRestore block
    // barDesktop: remove with extension/bardesktop.js
    this._barDesktop = new barDesktop(this._settings);

// disable(), after the snapRestore block, before `this._settings = null`
    // barDesktop: remove with extension/bardesktop.js
    this._barDesktop.destroy();
    this._barDesktop = null;
```

Unlike `focusChanger` and `highlightFocus`, whose on/off wiring sits in `extension.js`, `barDesktop` subscribes to its own keys. That is what keeps the seam to three blocks (R12).

## 7. Schema

Added after the `focus-changer-*` keys:

```xml
    <key name="panel-scroll-toggle" type="b">
      <default>false</default>
      <summary>Top bar: scroll to switch workspace</summary>
      <description>Switch workspace by scrolling over the top bar. Remove with extension/bardesktop.js.</description>
    </key>

    <key name="panel-click-toggle" type="b">
      <default>false</default>
      <summary>Top bar: click to open the Overview</summary>
      <description>Toggle the Overview by clicking empty top-bar space. Remove with extension/bardesktop.js.</description>
    </key>

    <key name="desktop-scroll-toggle" type="b">
      <default>false</default>
      <summary>Desktop: scroll to switch workspace</summary>
      <description>Switch workspace by scrolling over the desktop where no window is. Remove with extension/bardesktop.js.</description>
    </key>

    <key name="desktop-click-toggle" type="b">
      <default>false</default>
      <summary>Desktop: click to open the Overview</summary>
      <description>Toggle the Overview by clicking the desktop where no window is. Remove with extension/bardesktop.js.</description>
    </key>
```

## 8. Preferences

Added between the *Focus Changer* page and the *About* page:

```js
        // barDesktop: remove with extension/bardesktop.js
        // Page: Top Bar & Desktop
        const page_bardesktop = makePage(window, 'Top Bar & Desktop', 'input-mouse-symbolic');

        const bdBarGroup = makeGroup(page_bardesktop, 'Top bar');
        bdBarGroup.description = 'Scroll anywhere on the top bar, or click its empty space. Items with their own action, such as the volume icon, keep it.';
        addSwitchRow(s, bdBarGroup, 'Scroll to switch workspace', 'panel-scroll-toggle');
        addSwitchRow(s, bdBarGroup, 'Click to open the Overview', 'panel-click-toggle');

        const bdDesktopGroup = makeGroup(page_bardesktop, 'Desktop');
        bdDesktopGroup.description = 'Scroll or click on the desktop where no window is open.';
        addSwitchRow(s, bdDesktopGroup, 'Scroll to switch workspace', 'desktop-scroll-toggle');
        addSwitchRow(s, bdDesktopGroup, 'Click to open the Overview', 'desktop-click-toggle');
```

`addSwitchRow` binds with `settings.bind`, so every switch applies live (R14).

## 9. Release 512

- `metadata.json`: `"version": 512`, `"version-name": "512"`. `description` ends with "…, and switch workspaces or open the Overview by scrolling or clicking on the top bar and desktop."
- `CHANGELOG.md`, new top entry:
  ```
  # 512 (Dec 2026)
  ## NEW FEATURES
  - Top Bar & Desktop: four separate switches, all off by default, in Preferences → Top Bar & Desktop:
    - Scroll over the top bar to switch workspace. Icons with their own scroll action, such as volume, keep it.
    - Click empty top-bar space to open or close the Overview. Dragging a maximized window down from the bar still works.
    - Scroll over the desktop where no window is open to switch workspace.
    - Click the desktop where no window is open to open the Overview. Right-click and long-press still open the background menu.
  ```
- `README.md`: a *Top Bar & Desktop* section after *Focus Changer* with:
  - a table of the four features and their keys,
  - the `gsettings` CLI example,
  - a note to turn off other extensions that act on top-bar scrolls or clicks, such as Panel Workspace Scroll,
  - the desktop-icons limitation.

  Also add `test-bardesktop.js` to the Contributing test list.

**Removal:** delete `extension/bardesktop.js`, `extension/bardesktop-pure.js`, `tests/test-bardesktop.js`, the four keys, the README section and test-list entry, and every `barDesktop:` block. Check with `grep -rn "barDesktop:\|bardesktop\|panel-scroll-toggle\|desktop-scroll-toggle\|panel-click-toggle\|desktop-click-toggle" .`, which should then return nothing.

---

## 10. Probe

A throwaway logging-only extension, run in the real GNOME 51.1 Wayland session on 2026-12-10. It never acted on input: its gestures only reported what they *would* recognize, and its signal handlers returned `EVENT_PROPAGATE`. It lived at `~/.local/share/gnome-shell/extensions/probe2-bardesktop@barnix.io/` and is deleted after use.

### 10.1 How it ran

- **A scripted driver did the input.** The probe replayed every manual step with Clutter virtual devices (pointer, keyboard, touchscreen) against a throwaway GTK window titled `probe-win`, on an empty workspace. Virtual devices go through the same mutter seat paths as libinput (`meta_seat_impl_notify_discrete_scroll_in_impl` and `…_scroll_continuous_in_impl`), so wheel and touchpad pairing is the real one.
- **Hot reload.** A loader `extension.js` imported `probe.js?v=<time>` on every enable. That let the second run move the desktop hooks to the stage without another logout.
- **`panel-scroll@taygun86` was disabled** during the runs. Single monitor, 1440×960, drag threshold 8.

### 10.2 Results

| Step | Input | Observed |
|---|---|---|
| 1 | Click empty bar, no window below | `panel-gesture-shielded recognize`; plain gesture silent; no grab; no raw `button-press-event` on the panel |
| 2 | Maximized window, click empty bar | `grab-op-begin/end op=WINDOW_BASE` (= `MOVING`), same rect and flags, pointer on the panel at both; no gesture |
| 2b | Same, 3 px jitter | Same as 2 |
| 3 | Drag down 300 px | `grab-op-end` rect changed, `maxV=false` |
| 4 | Snapped left (`maxV` only), click | Grab, same rect, pointer on the panel at both |
| 4b | Snapped, drag 20 px | Grab, same rect, but the pointer ended on the window |
| 5 | Left-click wallpaper | First run, `window_group`: nothing. Second run, stage: `stage-gesture recognize` |
| 6 | Right-click wallpaper | Background menu opens; no recognize |
| 7 | Hold 1.2 s on wallpaper | Background menu opens; no recognize |
| 8 | Drag 100 px on wallpaper | No recognize |
| 9 | Wheel notch: bar / volume | Bar: emulated smooth + real `UP`, same `us`, both reach the panel. Volume: emulated smooth reaches the panel; the real discrete never does |
| 9b | High-res wheel (8 × ⅛ notch) | One discrete, sharing `us` with the 4th smooth; same volume behaviour as 9 |
| 10 | Touchpad: bar / volume | Bar: real smooths + emulated `UP` sharing the 7th smooth's `us`. Volume: real smooths consumed; only the emulated `UP` reaches the panel, unpaired |
| 11, 11b | Wheel / touchpad over wallpaper | No `window_group` signal at all. On the stage: the same pairs as on the bar |
| 12 | Touch tap empty bar | `panel-gesture-shielded recognize` |
| 13 | Touch tap wallpaper | `stage-gesture recognize` |

No unintended `overview showing` line appeared in either run.

### 10.3 Decisions

| Finding | Decision |
|---|---|
| Steps 1, 12: shielded gesture recognizes; plain never does | §5.1 gesture with mutual `can_not_cancel` |
| Steps 2–4b: grab path separates clicks from drags | §5.1 grab path as written, `op === Meta.GrabOp.MOVING` |
| Steps 5, 11: `global.window_group` gets nothing | Desktop hooks move to `global.stage` (§4, §5.2); `isBackground` adds `window_group.contains` |
| Steps 5–8, 13 on the stage | §5.2 as written, on the stage |
| Steps 9–11: pairs share `us`; over volume nothing pairs | Pair gate confirmed live, unchanged |

---

## 11. Tests: `tests/test-bardesktop.js`

`gjs -m tests/test-bardesktop.js`, in the style of `test-focus.js`.

**`scrollPairGate`**
- fresh gate rejects
- wheel: smooth(t) then discrete(t) → admitted
- touchpad: smooth(t) then discrete(t), with several discretes at t → all admitted
- high-res wheel: smooth(t1), smooth(t2), discrete(t2) → admitted
- touchpad over volume: discrete(t) with no smooth(t) → rejected
- a stale smooth: smooth(t1), discrete(t2) → rejected

**`isGrabClick`**
- unchanged window, began and ended on the empty bar → true
- rect moved → false
- `maximizedV` changed (unsnapped in place) → false
- ended off the bar → false
- began off the bar → false
- different window → false
- null begin → false

**Static and manual:** spec §7.1–7.2 unchanged.
