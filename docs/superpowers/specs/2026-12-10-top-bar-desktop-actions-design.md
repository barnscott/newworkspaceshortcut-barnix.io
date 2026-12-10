# Top Bar & Desktop Actions — Design

**Release:** 512 · **Date:** 2026-12-10 · **Branch:** `feature/workspace-scroll` · **Status:** draft. §5 waits on the probe results (§10).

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

const isBackground = event => global.stage.get_event_actor(event) instanceof Meta.BackgroundActor;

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

function desktopScroll(hooks) {
  const gate = new scrollPairGate();
  hooks.listen(global.window_group, 'scroll-event', (_a, event) =>
    isBackground(event) ? switchOnScroll(gate, event) : Clutter.EVENT_PROPAGATE);
}

function panelClick(hooks) { /* §5.1 */ }

function desktopClick(hooks) { /* §5.2 */ }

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
```

Notes:
- **A new gate on every attach.** No `time_us` survives a toggle-off/on.
- **The two scroll gates are separate.** A desktop scroll never admits a panel scroll, or the reverse.
- **`handleWorkspaceScroll` returns `EVENT_STOP` only when it switched.** Everything else propagates.
- **Idempotent.** `_sync` compares against `_on`, so a repeated `changed::` signal never stacks hooks. `destroy()` clears unconditionally.
- **Lock/unlock.** Shell calls `disable()`, which destroys everything; `enable()` rebuilds it. No state is worth keeping across a lock.
- **Desktop hooks on `global.window_group`.** They need no re-attaching when wallpaper or monitors change (spec §4.5).

---

## 5. Click mechanism (provisional until §10)

These sections show the design **expected** from reading the source (spec §4.6–4.7). The probe either confirms it, or selects the fallback in §5.3. §10.3 says how each probe result maps to a choice.

### 5.1 Top Bar Click

There are two paths. A press on the empty bar takes exactly one of them:

| Press on empty bar | What GNOME does | Our path |
|---|---|---|
| No draggable window below | window-drag gesture recognizes and does nothing (51), or `_onButtonPress` propagates (49) | **Gesture**: our `ClickGesture` recognizes on release |
| Draggable (maximized/tiled) window below | `begin_grab_op(MOVING)`: the release goes to mutter's grab | **Grab**: `grab-op-begin`/`grab-op-end`, `isGrabClick` |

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
```

- **`can_not_cancel` is set in both directions.** GNOME's drag gesture can't cancel ours, and ours never cancels GNOME's drag. Clutter stores these as weak references, so nothing lingers after `hooks.clear()` removes our gesture (spec §4.7; [`clutter-gesture.c#L1810`](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/clutter/clutter/clutter-gesture.c#L1810)).
- **`get_action('window-drag')`** looks up GNOME's own gesture by the name GNOME registered it under. That name is GNOME API, not a private field. On 49 it returns `null`: 49 uses a signal handler, which propagates when no drag starts.
- **One click can trigger both paths.** If the gesture still recognizes after a grab, both paths fire for one click. That is harmless: `shouldToggleByCornerOrButton()` refuses a second toggle right after an activation. The probe records whether it happens.
- **The grab path only accepts a `MOVING` grab that began with the pointer on the empty bar.** An Alt+drag or titlebar drag begins over a window, and a keyboard move has a different op, so neither qualifies. The probe confirms the exact `op` value the panel produces.

### 5.2 Desktop Click

```js
function desktopClick(hooks) {
  const click = new Clutter.ClickGesture({ required_button: Clutter.BUTTON_PRIMARY });
  // Compete only for presses that land on wallpaper.
  click.connect('should-handle-sequence', (_g, event) => isBackground(event));
  click.connect('recognize', toggleOverview);
  hooks.gesture(global.window_group, 'barDesktop-desktop-click', click);
}
```

- **Long-press versus click (R10).** GNOME's background `LongPressGesture` recognizes first on a long hold and cancels ours, so a long-press opens only the menu. `ClickGesture` itself gives up past its long-press duration and cancel threshold, so press-drag-release is not a click.
- **Right-click** uses the background's own secondary `ClickGesture`. Ours requires the primary button, so it never competes.
- **`should-handle-sequence`** stops our gesture from even joining a sequence that started anywhere other than a background actor. It never touches window or shell-UI input.

### 5.3 Fallback, if the probe rejects a gesture (mechanism P2)

For each surface where the probe shows the gesture never recognizes, or recognizes when it should not, use raw signals instead:
- `button-press-event` / `button-release-event` (primary) and `touch-event` (`TOUCH_BEGIN`/`TOUCH_END`)
- a pure `isClick(press, release, threshold, maxMs)` added to `bardesktop-pure.js`, with unit tests
- the threshold and time from `Clutter.Settings.get_default()`: `dnd-drag-threshold` and `long-press-duration`

This is used only where the probe shows the raw release actually reaches the hook (the `panel-signal` / `wg-signal` lines in §10). If neither a gesture nor raw signals work on a surface, I stop and come back to you before going further.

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

A logging-only extension, `probe-bardesktop@barnix.io`, installed at `~/.local/share/gnome-shell/extensions/probe-bardesktop@barnix.io/`. It never acts on input. Its gestures report what they *would* recognize, and its signal handlers return `EVENT_PROPAGATE`. Delete the folder when done.

### 10.1 What it logs (`[probe]` prefix)

| Line | Tells us |
|---|---|
| `stage-captured …` | Every press/release/touch/scroll that reached Clutter at all, with target actor |
| `panel-signal …`, `wg-signal …` | Whether raw signals reach `Main.panel` / `global.window_group` (P2 viability) |
| `panel-gesture-plain recognize/cancel` | A ClickGesture **without** `can_not_cancel` (expected: cancelled on 51) |
| `panel-gesture-shielded recognize/cancel` | The §5.1 gesture (expected: recognizes on release) |
| `wg-gesture should-handle-sequence / recognize / cancel` | The §5.2 gesture |
| `grab-op-begin/end op=… win=… rect=… maxV=…` | The §5.1 grab path, including the exact `op` |
| `bg-menu[i] open=…`, `overview showing/hiding` | Side effects to rule out |
| scroll lines with `us=` and `emulated=` | Live check of the pair gate (spec §4.4) |

### 10.2 Procedure

Logging out ends this terminal session. Resume afterwards with `claude --continue` from the repo folder.

1. `gnome-extensions disable panel-scroll@taygun86`
2. Log out and back in, then `gnome-extensions enable probe-bardesktop@barnix.io`
3. Do each step below in order, pausing about 3 seconds between steps:
   1. Click empty top-bar space with **no** maximized window open.
   2. Maximize a window. Click empty top-bar space above it without moving the mouse.
   3. Same window: press on empty top bar and drag down, so it unmaximizes.
   4. Snap a window to the left half (`Super+Left`). Click empty top bar above it.
   5. Click bare desktop (primary monitor, then secondary).
   6. Right-click bare desktop, then press Escape.
   7. Long-press (hold ~1 s) bare desktop, then press Escape.
   8. Press on bare desktop, drag ~100 px, release.
   9. Wheel one notch over empty top bar, then over the volume icon.
   10. Touchpad two-finger scroll over empty top bar, then over the volume icon.
   11. Wheel one notch over bare desktop.
4. Run `gnome-extensions disable probe-bardesktop@barnix.io`
5. Run `journalctl --user -b -o cat /usr/bin/gnome-shell | grep '\[probe\]' > ~/probe-bardesktop.log`, or tell me and I'll read the journal directly.

### 10.3 Decision rules

| Result | Decision |
|---|---|
| Steps 1, 2, 4: `panel-gesture-shielded recognize` (1) or `grab-op-end` with unchanged rect (2, 4) | §5.1 as written |
| Step 1: shielded gesture cancelled | P2 on the panel, if `panel-signal button-release-event` appears in step 1 |
| Step 3: rect changed in `grab-op-end` | Confirms the grab path rejects drags |
| Steps 5–8: `wg-gesture recognize` in 5 only | §5.2 as written |
| Step 6 or 7: `wg-gesture recognize` | Add a menu-open check, or use P2 on the desktop |
| Steps 9–11: smooth and discrete lines share `us=`; over volume on touchpad only an emulated discrete reaches `panel-signal` | Pair gate confirmed live |

The design doc is then updated with the outcome, and §5 loses its "provisional" label.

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
