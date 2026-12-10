# Top Bar & Desktop Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-extended-cc:subagent-driven-development (recommended) or superpowers-extended-cc:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four independent, off-by-default switches to the `newworkspaceshortcut@barnix.io` GNOME Shell extension: scroll the top bar or the bare desktop to switch workspace, and click empty top-bar space or the bare desktop to toggle the Overview.

**Architecture:** All feature code lives in two new files: `extension/bardesktop.js` (Shell wiring) and `extension/bardesktop-pure.js` (pure logic, unit-tested). A `barDesktop` object owns four `featureToggle`s. Each subscribes to its own GSettings key and attaches or clears one feature function's hooks. Existing files get only marked `barDesktop:` blocks: 3 in `extension.js` and 1 in `prefs.js`, plus 4 schema keys.

**Tech Stack:** GJS ES modules, GNOME Shell 49–51 extension API, Clutter gestures (`Clutter.ClickGesture`), Mutter grab-op signals, GSettings, libadwaita prefs.

**Specs:** [`docs/superpowers/specs/2026-12-10-top-bar-desktop-actions-spec.md`](../specs/2026-12-10-top-bar-desktop-actions-spec.md) (the spec) and [`docs/superpowers/specs/2026-12-10-top-bar-desktop-actions-design.md`](../specs/2026-12-10-top-bar-desktop-actions-design.md) (the design). The design's code is final; this plan reproduces it with the probe corrections applied.

**User decisions (already made):**
- Four features, "two seperate toggles" for scroll, then "these should be indepenet toggles in the settings applets" for click: four keys in total.
- Off by default, persistent, stored in the GSettings schema "so, they can also be enabled via cli".
- Code "somewhat isolated from the rest of app code ... easy to pull out", and it should "not re-implement any functions that are already present".
- Prefs: "One new page", organised "One page, by surface".
- Scroll input: "Wheel + touchpad". Monitors: "Any monitor". Extras: "None, keep it minimal".
- Top bar click vs drag: "Click opens, drag still drags". Click action: "Toggle". Click input: "Primary click + touch tap".
- "spec looks good", "design approved, proceed with implementation plan".
- "do all the tests on my behalf": live checks are run by the agent with virtual input devices, not by hand.

**Environment notes (read before starting):**
- The agent runs in a Fedora toolbox. `gjs` exists **only on the host**: run it as `flatpak-spawn --host gjs -m tests/<file>.js` from the repo root. `gnome-extensions`, `journalctl --user` and `gsettings` for the live session also need `flatpak-spawn --host`. `node`, `glib-compile-schemas`, `zip` and `unzip` work in the toolbox.
- The installed extension at `~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io` is a **symlink to this repo's** `newworkspaceshortcut@barnix.io/` folder.
- GNOME on Wayland caches extension modules until **logout**. New extension folders are also only discovered at login. Task 6 needs one logout, done by the user.
- Code comments: sparse, under 20 words each; reference links are exempt.

---

## File map

| File | Status | Responsibility |
|---|---|---|
| `newworkspaceshortcut@barnix.io/extension/bardesktop-pure.js` | create | `scrollPairGate`, `grabSnapshot`, `isGrabClick`. Imports only `rect.js`. |
| `tests/test-bardesktop.js` | create | Unit tests for the pure file |
| `newworkspaceshortcut@barnix.io/schemas/org.gnome.shell.extensions.newworkspaceshortcut.gschema.xml` | modify | 4 boolean keys after `focus-changer-right` |
| `newworkspaceshortcut@barnix.io/extension/bardesktop.js` | create | `hookSet`, `featureToggle`, helpers, 4 feature functions, exported `barDesktop` |
| `newworkspaceshortcut@barnix.io/extension.js` | modify | 3 `barDesktop:` blocks: import, create in `enable()`, destroy in `disable()` |
| `newworkspaceshortcut@barnix.io/prefs.js` | modify | 1 `barDesktop:` block: the *Top Bar & Desktop* page |
| `newworkspaceshortcut@barnix.io/metadata.json` | modify | version 512, description |
| `CHANGELOG.md`, `README.md` | modify | 512 entry; feature section; test list |

Task order: 1 → 2 → 3 → 4 → 5 → 6. Tasks 1 and 2 are independent of each other. Task 3 needs both. Tasks 4 and 5 need 2. Task 6 needs all.

---

### Task 1: Pure logic and unit tests

**Goal:** `bardesktop-pure.js` provides the scroll pair gate and the grab click-vs-drag decision, covered by `tests/test-bardesktop.js`.

**Files:**
- Create: `newworkspaceshortcut@barnix.io/extension/bardesktop-pure.js`
- Create: `tests/test-bardesktop.js`

**Acceptance Criteria:**
- [ ] `flatpak-spawn --host gjs -m tests/test-bardesktop.js` prints `ALL CHECKS PASSED` and exits 0
- [ ] `bardesktop-pure.js` imports nothing except `./rect.js` (reuses `plainRect`, `sameRect`)
- [ ] The three existing test files still print `ALL CHECKS PASSED`

**Verify:** `for t in tests/test-*.js; do echo "$t: $(flatpak-spawn --host gjs -m "$t" | tail -2 | tr -d '\n')"; done` → four lines, each ending `ALL CHECKS PASSED`

**Steps:**

- [ ] **Step 1: Write the failing test** — create `tests/test-bardesktop.js`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `flatpak-spawn --host gjs -m tests/test-bardesktop.js; echo "exit=$?"`
Expected: an import error naming `bardesktop-pure.js` (file not found), and `exit=1` or another non-zero exit.

- [ ] **Step 3: Write the implementation** — create `newworkspaceshortcut@barnix.io/extension/bardesktop-pure.js`:

```js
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
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `for t in tests/test-*.js; do echo "$t: $(flatpak-spawn --host gjs -m "$t" | tail -2 | tr -d '\n')"; done`
Expected: four lines, each ending `ALL CHECKS PASSED`.

- [ ] **Step 5: Commit**

```bash
git add newworkspaceshortcut@barnix.io/extension/bardesktop-pure.js tests/test-bardesktop.js
git commit -m "Add Top Bar & Desktop pure logic: scroll pair gate and grab click check

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Schema keys

**Goal:** The schema has four boolean keys, all defaulting to `false`, settable with `gsettings`.

**Files:**
- Modify: `newworkspaceshortcut@barnix.io/schemas/org.gnome.shell.extensions.newworkspaceshortcut.gschema.xml` (after the `focus-changer-right` key, before `</schema>`)

**Acceptance Criteria:**
- [ ] `glib-compile-schemas --strict --dry-run newworkspaceshortcut@barnix.io/schemas` exits 0 with no output
- [ ] Against a temporary compiled copy, `gsettings get` returns `false` for `panel-scroll-toggle`, `desktop-scroll-toggle`, `panel-click-toggle` and `desktop-click-toggle`

**Verify:** the script in Step 2 → `SCHEMA OK` followed by four `<key>=false` lines

**Steps:**

- [ ] **Step 1: Add the keys.** Use Edit. old_string:

```xml
    <key name="focus-changer-right" type="as">
      <default><![CDATA[['<Shift><Control><Alt>Right']]]></default>
      <summary>Focus window to the right</summary>
      <description>Move focus to the nearest window to the right of the current one.</description>
    </key>

  </schema>
```

new_string:

```xml
    <key name="focus-changer-right" type="as">
      <default><![CDATA[['<Shift><Control><Alt>Right']]]></default>
      <summary>Focus window to the right</summary>
      <description>Move focus to the nearest window to the right of the current one.</description>
    </key>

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

  </schema>
```

- [ ] **Step 2: Verify**

```bash
glib-compile-schemas --strict --dry-run newworkspaceshortcut@barnix.io/schemas && echo "SCHEMA OK"
d=$(mktemp -d)
cp newworkspaceshortcut@barnix.io/schemas/*.gschema.xml "$d"
glib-compile-schemas "$d"
for k in panel-scroll-toggle desktop-scroll-toggle panel-click-toggle desktop-click-toggle; do
  echo "$k=$(gsettings --schemadir "$d" get org.gnome.shell.extensions.newworkspaceshortcut "$k")"
done
rm -rf "$d"
```

Expected: `SCHEMA OK`, then `panel-scroll-toggle=false`, `desktop-scroll-toggle=false`, `panel-click-toggle=false`, `desktop-click-toggle=false`.

- [ ] **Step 3: Commit**

```bash
git add newworkspaceshortcut@barnix.io/schemas/org.gnome.shell.extensions.newworkspaceshortcut.gschema.xml
git commit -m "Add Top Bar & Desktop schema keys, all off by default

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Runtime module and `extension.js` seam

**Goal:** `bardesktop.js` implements the four features exactly as in the design (desktop hooks on `global.stage`), and `extension.js` creates and destroys it in three marked blocks.

**Files:**
- Create: `newworkspaceshortcut@barnix.io/extension/bardesktop.js`
- Modify: `newworkspaceshortcut@barnix.io/extension.js` (the import block near line 27; the end of `enable()`; `disable()` just before `this._settings = null;`)

**Acceptance Criteria:**
- [ ] `bardesktop.js`, `bardesktop-pure.js` and `extension.js` pass `node --check` when parsed as ES modules
- [ ] `grep -c "barDesktop: remove with extension/bardesktop.js" newworkspaceshortcut@barnix.io/extension.js` prints `3`
- [ ] `bardesktop.js` hooks the desktop on `global.stage` (no `global.window_group.connect` and no `window_group` gesture), and `isBackground` uses `global.window_group.contains`
- [ ] Reuses `Main.wm.handleWorkspaceScroll`, `Main.overview.shouldToggleByCornerOrButton`/`toggle` and `Main.panel.get_action('window-drag')`; no workspace-switch or Overview logic is re-implemented
- [ ] All four unit-test files still pass

**Verify:** the commands in Step 3 → `OK` for the three files, then `3`, then `0` window_group hooks

**Steps:**

- [ ] **Step 1: Create `newworkspaceshortcut@barnix.io/extension/bardesktop.js`:**

```js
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
```

- [ ] **Step 2: Add the three `extension.js` blocks with Edit.**

Edit A: old_string:

```js
// snapRestore: remove with extension/snaprestore.js
import { snapRestoreFix } from './extension/snaprestore.js';
```

new_string:

```js
// snapRestore: remove with extension/snaprestore.js
import { snapRestoreFix } from './extension/snaprestore.js';
// barDesktop: remove with extension/bardesktop.js
import { barDesktop } from './extension/bardesktop.js';
```

Edit B (end of `enable()`): old_string:

```js
    this._snapRestoreHandlerId = this._settings.connect('changed::snap-restore-fix', () => {
      if (snapRestoreFix.isAffected() && this._settings.get_boolean('snap-restore-fix'))
        this._snapRestore.enable();
      else
        this._snapRestore.disable();
    });
  }
```

new_string:

```js
    this._snapRestoreHandlerId = this._settings.connect('changed::snap-restore-fix', () => {
      if (snapRestoreFix.isAffected() && this._settings.get_boolean('snap-restore-fix'))
        this._snapRestore.enable();
      else
        this._snapRestore.disable();
    });

    // barDesktop: remove with extension/bardesktop.js
    this._barDesktop = new barDesktop(this._settings);
  }
```

Edit C (in `disable()`): old_string:

```js
      this._snapRestoreHandlerId = null;
    }
    this._settings = null;
```

new_string:

```js
      this._snapRestoreHandlerId = null;
    }
    // barDesktop: remove with extension/bardesktop.js
    this._barDesktop.destroy();
    this._barDesktop = null;
    this._settings = null;
```

- [ ] **Step 3: Verify**

```bash
for f in newworkspaceshortcut@barnix.io/extension.js newworkspaceshortcut@barnix.io/extension/bardesktop.js newworkspaceshortcut@barnix.io/extension/bardesktop-pure.js; do
  t=$(mktemp --suffix=.mjs); cat "$f" > "$t"
  node --check "$t" && echo "OK $f" || echo "FAIL $f"
  rm -f "$t"
done
grep -c "barDesktop: remove with extension/bardesktop.js" newworkspaceshortcut@barnix.io/extension.js
grep -cE "window_group\.(connect|add_action)|hooks\.(listen|gesture)\(global\.window_group" newworkspaceshortcut@barnix.io/extension/bardesktop.js
for t in tests/test-*.js; do echo "$t: $(flatpak-spawn --host gjs -m "$t" | tail -2 | tr -d '\n')"; done
```

Expected: three `OK …` lines; `3`; `0`; four lines ending `ALL CHECKS PASSED`.

(`node --check` needs the `.mjs` copy: on a `.js` file it silently accepts ESM syntax errors. `bin/packager.sh` does the same.)

- [ ] **Step 4: Commit**

```bash
git add newworkspaceshortcut@barnix.io/extension/bardesktop.js newworkspaceshortcut@barnix.io/extension.js
git commit -m "Add Top Bar & Desktop runtime module and extension.js seam

Panel scroll on Main.panel, desktop scroll and click on global.stage
filtered to window_group wallpaper, panel click via a shielded
ClickGesture plus the window-drag grab path.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Preferences page

**Goal:** Preferences gets a *Top Bar & Desktop* page between *Focus Changer* and *About*, with two groups and four live-bound switches.

**Files:**
- Modify: `newworkspaceshortcut@barnix.io/prefs.js` (insert before `        // Page: About`, about line 271)

**Acceptance Criteria:**
- [ ] `prefs.js` passes `node --check` as an ES module
- [ ] The page uses the existing `makePage`, `makeGroup` and `addSwitchRow` helpers (no new widget code)
- [ ] The block starts with `// barDesktop: remove with extension/bardesktop.js` and binds all four keys

**Verify:** the commands in Step 2 → `OK prefs.js`, `1`, `4`

**Steps:**

- [ ] **Step 1: Insert the page with Edit.** old_string:

```js
        // Page: About
        const aboutPage = makePage(window, 'About', 'help-about-symbolic');
```

new_string:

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

        // Page: About
        const aboutPage = makePage(window, 'About', 'help-about-symbolic');
```

- [ ] **Step 2: Verify**

```bash
t=$(mktemp --suffix=.mjs); cat newworkspaceshortcut@barnix.io/prefs.js > "$t"
node --check "$t" && echo "OK prefs.js" || echo "FAIL prefs.js"; rm -f "$t"
grep -c "barDesktop: remove with extension/bardesktop.js" newworkspaceshortcut@barnix.io/prefs.js
grep -cE "addSwitchRow\(s, bd(Bar|Desktop)Group, .*'(panel|desktop)-(scroll|click)-toggle'\)" newworkspaceshortcut@barnix.io/prefs.js
```

Expected: `OK prefs.js`, `1`, `4`. The page's look is checked live in Task 6.

- [ ] **Step 3: Commit**

```bash
git add newworkspaceshortcut@barnix.io/prefs.js
git commit -m "Add Top Bar & Desktop preferences page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Release 512 metadata and docs

**Goal:** Version 512 with an updated description, a CHANGELOG entry, a README section, and the new test in the Contributing list; the packager builds an archive containing both new modules.

**Files:**
- Modify: `newworkspaceshortcut@barnix.io/metadata.json`
- Modify: `CHANGELOG.md` (new top entry)
- Modify: `README.md` (new section after *Focus Changer*; the Contributing test list)

**Acceptance Criteria:**
- [ ] `metadata.json` has `"version": 512` and `"version-name": "512"`
- [ ] `CHANGELOG.md` starts with `# 512 (Dec 2026)`
- [ ] README has a `### Top Bar & Desktop` section with all four keys and a `gsettings` example, and lists `test-bardesktop.js` under Contributing
- [ ] `bin/packager.sh <tmpdir>` succeeds and the zip contains `extension/bardesktop.js` and `extension/bardesktop-pure.js`

**Verify:** the commands in Step 5 → `512 512`, `# 512 (Dec 2026)`, a positive README count, and two `bardesktop` lines from `unzip -l`

**Steps:**

- [ ] **Step 1: `metadata.json`.** Edit old_string:

```json
  "description": "Shortcuts to insert and reorder workspaces, reposition floating windows, navigate keyboard focus directionally between windows, and highlight the focused window with a configurable border.",
```

new_string:

```json
  "description": "Shortcuts to insert and reorder workspaces, reposition floating windows, navigate keyboard focus directionally between windows, and highlight the focused window with a configurable border. Optionally, switch workspaces or open the Overview by scrolling or clicking on the top bar and desktop.",
```

Then Edit old_string `  "version": 511,\n  "version-name": "511"` → new_string `  "version": 512,\n  "version-name": "512"` (two separate lines in the file:

```json
  "version": 511,
  "version-name": "511"
```

becomes

```json
  "version": 512,
  "version-name": "512"
```
).

- [ ] **Step 2: `CHANGELOG.md`.** Edit old_string `# 511 (Nov 2026)\n## BUG FIXES` (the first two lines of the file:

```markdown
# 511 (Nov 2026)
## BUG FIXES
```
) to new_string:

```markdown
# 512 (Dec 2026)
## NEW FEATURES
- Top Bar & Desktop: four separate switches, all off by default, in Preferences → Top Bar & Desktop:
  - Scroll over the top bar to switch workspace. Icons with their own scroll action, such as volume, keep it.
  - Click empty top-bar space to open or close the Overview. Dragging a maximized window down from the bar still works.
  - Scroll over the desktop where no window is open to switch workspace.
  - Click the desktop where no window is open to open the Overview. Right-click and long-press still open the background menu.

# 511 (Nov 2026)
## BUG FIXES
```

- [ ] **Step 3: README section.** Edit old_string (end of the Focus Changer section):

```markdown
Desktops, docks and app windows hidden from the taskbar, such as desktop icons, are never focused; dialogs and tool windows are.

---

## Configuration
```

new_string:

````markdown
Desktops, docks and app windows hidden from the taskbar, such as desktop icons, are never focused; dialogs and tool windows are.

---

### Top Bar & Desktop

> **Disabled by default.** Four separate switches in the preferences panel under *Top Bar & Desktop*.

| Feature | Key | What it does |
|---|---|---|
| Top bar scroll | `panel-scroll-toggle` | Scroll anywhere on the top bar to switch workspace. Items with their own scroll action, such as the volume icon, keep it. |
| Top bar click | `panel-click-toggle` | Click empty top-bar space to open or close the Overview. Dragging a maximized or snapped window down from the bar still works. |
| Desktop scroll | `desktop-scroll-toggle` | Scroll over the desktop where no window is open to switch workspace, on any monitor. |
| Desktop click | `desktop-click-toggle` | Click the desktop where no window is open to open or close the Overview. Right-click and long-press still open the background menu. |

Scrolling works with a mouse wheel and a touchpad, and follows GNOME's own direction, speed and edge rules: there is no wrap-around. Clicks work with a mouse, touchpad tap-to-click and a touchscreen tap.

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io/schemas/ \
  set org.gnome.shell.extensions.newworkspaceshortcut panel-click-toggle true
```

Turn off other extensions that act on top-bar scrolls or clicks, such as [Panel Workspace Scroll](https://extensions.gnome.org/extension/6523/panel-workspace-scroll/), or both will act. Desktop-icon extensions such as Desktop Icons NG draw the desktop as a window, so the desktop features do not work over them.

---

## Configuration
````

- [ ] **Step 4: README Contributing list.** Edit old_string:

```markdown
- Run the tests in `tests/` with `gjs -m tests/<name>.js`: `test-migration.js`, `test-snaprestore.js` and `test-focus.js`.
```

new_string:

```markdown
- Run the tests in `tests/` with `gjs -m tests/<name>.js`: `test-migration.js`, `test-snaprestore.js`, `test-focus.js` and `test-bardesktop.js`.
```

- [ ] **Step 5: Verify**

```bash
python3 -c "import json; m=json.load(open('newworkspaceshortcut@barnix.io/metadata.json')); print(m['version'], m['version-name'])"
head -1 CHANGELOG.md
grep -cE "### Top Bar & Desktop|test-bardesktop.js|panel-scroll-toggle|desktop-scroll-toggle|panel-click-toggle|desktop-click-toggle" README.md
d=$(mktemp -d); bin/packager.sh "$d" && unzip -l "$d"/*.zip | grep bardesktop; rm -rf "$d"
```

Expected: `512 512`; `# 512 (Dec 2026)`; a count of at least `6`; the packager succeeds, and `unzip -l` lists `extension/bardesktop.js` and `extension/bardesktop-pure.js`.

- [ ] **Step 6: Commit**

```bash
git add newworkspaceshortcut@barnix.io/metadata.json CHANGELOG.md README.md
git commit -m "Release 512: Top Bar & Desktop docs, changelog and version

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Live verification in the GNOME 51 session

**Goal:** In the user's real GNOME 51.1 Wayland session, a throwaway driver extension replays the spec's §7.2 checks with virtual input against the newly loaded code. It logs `[verify] DONE passed=N failed=0` and the journal shows no extension errors.

**Files (outside the repo, deleted at the end):**
- Create: `~/.local/share/gnome-shell/extensions/verify-bardesktop@barnix.io/metadata.json`
- Create: `~/.local/share/gnome-shell/extensions/verify-bardesktop@barnix.io/extension.js` (hot-reload loader)
- Create: `~/.local/share/gnome-shell/extensions/verify-bardesktop@barnix.io/verify.js` (driver)
- Create: `~/.local/share/gnome-shell/extensions/verify-bardesktop@barnix.io/testwin.js` (throwaway GTK window)

**Acceptance Criteria:**
- [ ] After the user's logout/login, `gnome-extensions info newworkspaceshortcut@barnix.io` shows `State: ACTIVE`
- [ ] The `[verify]` log ends with `DONE passed=<n> failed=0` and contains no `FAIL` line (a `SKIP` line for a hidden volume icon is allowed)
- [ ] The journal since login has no `JS ERROR` or stack line mentioning `bardesktop` or `newworkspaceshortcut`
- [ ] Afterwards the four keys hold their pre-run values, the verify folder is deleted, and `panel-scroll@taygun86` is back in its pre-run enabled state
- [ ] The user receives the short list of checks that need real hardware or a person (Step 8)

**Verify:** `grep '\[verify\]' "$LOG" | grep -c FAIL` → `0`, and `grep '\[verify\] DONE' "$LOG"` → `… failed=0`

**Steps:**

- [ ] **Step 1: Compile the schema into the installed extension** (the shell needs the new keys at login; the output is gitignored):

```bash
glib-compile-schemas newworkspaceshortcut@barnix.io/schemas/ && ls newworkspaceshortcut@barnix.io/schemas/gschemas.compiled
git status --short   # gschemas.compiled must NOT appear (gitignored)
```

- [ ] **Step 2: Create the driver extension.** `V=~/.local/share/gnome-shell/extensions/verify-bardesktop@barnix.io; mkdir -p "$V"`, then write these four files.

`$V/metadata.json`:

```json
{
  "uuid": "verify-bardesktop@barnix.io",
  "name": "Verify: Top Bar & Desktop (temporary)",
  "description": "Throwaway live check for newworkspaceshortcut 512. Delete after use.",
  "shell-version": ["49", "50", "51"]
}
```

`$V/extension.js`:

```js
// Throwaway loader: re-imports verify.js fresh on every enable, so edits apply without logout.
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

export default class VerifyLoader extends Extension {
  enable() {
    const gen = this._gen = (this._gen ?? 0) + 1;
    import(`${this.dir.get_uri()}/verify.js?v=${Date.now()}`).then(m => {
      if (gen !== this._gen) return;
      this._verify = new m.Verify();
      this._verify.enable();
    }).catch(e => console.log(`[verify] LOAD FAIL ${e}\n${e.stack}`));
  }

  disable() {
    this._gen++;
    this._verify?.disable();
    this._verify = null;
  }
}
```

`$V/testwin.js`:

```js
imports.gi.versions.Gtk = '4.0';
const { Gtk, Gio, GLib } = imports.gi;
const title = ARGV[0] ?? 'verify-win';
const app = new Gtk.Application({ application_id: 'io.barnix.VerifyWin', flags: Gio.ApplicationFlags.NON_UNIQUE });
app.connect('activate', () => {
  const w = new Gtk.ApplicationWindow({ application: app, title, default_width: 600, default_height: 400 });
  w.present();
  GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 900, () => { app.quit(); return GLib.SOURCE_REMOVE; });
});
app.run([]);
```

`$V/verify.js`:

```js
// Throwaway live check for Top Bar & Desktop. Drives virtual input; logs "[verify] PASS/FAIL".
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'newworkspaceshortcut@barnix.io';
const SCHEMA = 'org.gnome.shell.extensions.newworkspaceshortcut';
const KEYS = ['panel-scroll-toggle', 'desktop-scroll-toggle', 'panel-click-toggle', 'desktop-click-toggle'];
const TEST_TITLE = 'verify-win';
const X11_TITLE = 'verify-x11';
const { UP, DOWN } = Clutter.ScrollDirection;
const log = m => console.log(`[verify] ${m}`);
const now = () => GLib.get_monotonic_time();
const ts = () => global.display.get_current_time_roundtrip();

let passed = 0, failed = 0;
function check(label, actual, expected) {
  const ok = actual === expected;
  if (ok) passed++; else failed++;
  log(`${ok ? 'PASS' : 'FAIL'} ${label}: ${actual}${ok ? '' : ` (expected ${expected})`}`);
}

function extSettings() {
  const dir = Main.extensionManager.lookup(UUID).dir.get_child('schemas').get_path();
  const src = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
  return new Gio.Settings({ settings_schema: src.lookup(SCHEMA, true) });
}

const actorAt = (x, y) => global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, Math.round(x), Math.round(y));
const wsIndex = () => global.workspace_manager.get_active_workspace_index();
const overviewOpen = () => Main.overview.visible;
const bgMenus = () => (Main.layoutManager._bgManagers ?? []).map(m => m.backgroundActor?._backgroundMenu).filter(Boolean);
const bgMenuOpen = () => bgMenus().some(m => m.isOpen);

function closeMenus() {
  bgMenus().forEach(m => m.close());
  Main.panel.statusArea.dateMenu?.menu?.close();
}

function barY() {
  const [, py] = Main.panel.get_transformed_position();
  return Math.round(py + Main.panel.height / 2);
}

// Empty panel x nearest the wanted x, within [lo, hi].
function emptyBarX(want, lo, hi) {
  const y = barY();
  for (let d = 0; d < hi - lo; d += 4) {
    for (const x of [want - d, want + d]) {
      if (x >= lo && x <= hi && actorAt(x, y) === Main.panel) return x;
    }
  }
  return null;
}

function bareDesktopPoint(mon) {
  for (const fy of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    for (const fx of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const x = mon.x + mon.width * fx, y = mon.y + mon.height * fy;
      if (actorAt(x, y) instanceof Meta.BackgroundActor) return [Math.round(x), Math.round(y)];
    }
  }
  return null;
}

function centerOf(actor) {
  const [x, y] = actor.get_transformed_position();
  const [w, h] = actor.get_transformed_size();
  return [Math.round(x + w / 2), Math.round(y + h / 2)];
}

class Driver {
  constructor(isCancelled) {
    this._isCancelled = isCancelled;
    const seat = global.stage.context.get_backend().get_default_seat();
    this.ptr = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    this.kbd = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    this.touch = seat.create_virtual_device(Clutter.InputDeviceType.TOUCHSCREEN_DEVICE);
  }

  async sleep(ms) {
    await new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { r(); return GLib.SOURCE_REMOVE; }));
    if (this._isCancelled()) throw new Error('cancelled');
  }

  async moveTo(x, y) { this.ptr.notify_absolute_motion(now(), x, y); await this.sleep(120); }
  press(b = Clutter.BUTTON_PRIMARY) { this.ptr.notify_button(now(), b, Clutter.ButtonState.PRESSED); }
  release(b = Clutter.BUTTON_PRIMARY) { this.ptr.notify_button(now(), b, Clutter.ButtonState.RELEASED); }

  async click(x, y, b = Clutter.BUTTON_PRIMARY, holdMs = 80) {
    await this.moveTo(x, y);
    this.press(b); await this.sleep(holdMs); this.release(b);
    await this.sleep(1500);
  }

  async doubleClick(x, y) {
    await this.moveTo(x, y);
    this.press(); await this.sleep(60); this.release(); await this.sleep(120);
    this.press(); await this.sleep(60); this.release();
    await this.sleep(1500);
  }

  async drag(x, y, dx, dy, steps = 20) {
    await this.moveTo(x, y);
    this.press(); await this.sleep(100);
    for (let i = 1; i <= steps; i++) {
      this.ptr.notify_absolute_motion(now(), x + dx * i / steps, y + dy * i / steps);
      await this.sleep(20);
    }
    await this.sleep(100); this.release();
    await this.sleep(1500);
  }

  async key(...keyvals) {
    for (const k of keyvals) { this.kbd.notify_keyval(now(), k, Clutter.KeyState.PRESSED); await this.sleep(40); }
    for (const k of [...keyvals].reverse()) { this.kbd.notify_keyval(now(), k, Clutter.KeyState.RELEASED); await this.sleep(40); }
    await this.sleep(800);
  }

  async wheel(x, y, dir) {
    await this.moveTo(x, y);
    this.ptr.notify_discrete_scroll(now(), dir, Clutter.ScrollSource.WHEEL);
    await this.sleep(900);
  }

  async superWheel(x, y, dir) {
    await this.moveTo(x, y);
    this.kbd.notify_keyval(now(), Clutter.KEY_Super_L, Clutter.KeyState.PRESSED); await this.sleep(60);
    this.ptr.notify_discrete_scroll(now(), dir, Clutter.ScrollSource.WHEEL); await this.sleep(60);
    this.kbd.notify_keyval(now(), Clutter.KEY_Super_L, Clutter.KeyState.RELEASED);
    await this.sleep(900);
  }

  // Eight 1/8-notch events, like a high-resolution wheel; sign +1 is down.
  async hiResWheel(x, y, sign) {
    await this.moveTo(x, y);
    for (let i = 0; i < 8; i++) {
      this.ptr.notify_scroll_continuous(now(), 0, sign * 1.25, Clutter.ScrollSource.WHEEL, Clutter.ScrollFinishFlags.NONE);
      await this.sleep(15);
    }
    await this.sleep(900);
  }

  // Two-finger scroll of 1.5 notches; sign +1 is down.
  async touchpad(x, y, sign) {
    await this.moveTo(x, y);
    for (let i = 0; i < 10; i++) {
      this.ptr.notify_scroll_continuous(now(), 0, sign * 1.5, Clutter.ScrollSource.FINGER, Clutter.ScrollFinishFlags.NONE);
      await this.sleep(16);
    }
    this.ptr.notify_scroll_continuous(now(), 0, 0, Clutter.ScrollSource.FINGER,
      Clutter.ScrollFinishFlags.HORIZONTAL | Clutter.ScrollFinishFlags.VERTICAL);
    await this.sleep(900);
  }

  async tap(x, y) {
    this.touch.notify_touch_down(now(), 0, x, y); await this.sleep(60);
    this.touch.notify_touch_up(now(), 0);
    await this.sleep(1500);
  }

  async superTouchpad(x, y, sign) {
    this.kbd.notify_keyval(now(), Clutter.KEY_Super_L, Clutter.KeyState.PRESSED); await this.sleep(60);
    await this.touchpad(x, y, sign);
    this.kbd.notify_keyval(now(), Clutter.KEY_Super_L, Clutter.KeyState.RELEASED);
    await this.sleep(900);
  }

  // A click whose pointer wanders a few pixels before the release.
  async jitterClick(x, y) {
    await this.moveTo(x, y);
    this.press(); await this.sleep(40);
    this.ptr.notify_absolute_motion(now(), x + 3, y + 2); await this.sleep(40);
    this.release();
    await this.sleep(1500);
  }

  // Press, drag dy down, come back to the very top edge, then release.
  async roundTrip(x, y, dy) {
    await this.moveTo(x, y);
    this.press(); await this.sleep(100);
    for (let i = 1; i <= 15; i++) {
      this.ptr.notify_absolute_motion(now(), x, y + dy * i / 15); await this.sleep(25);
    }
    for (let i = 14; i >= 0; i--) {
      this.ptr.notify_absolute_motion(now(), x, (y + dy) * i / 15); await this.sleep(25);
    }
    await this.sleep(500); this.release();
    await this.sleep(1500);
  }
}

async function run(isCancelled) {
  const d = new Driver(isCancelled);
  const wm = global.workspace_manager;
  const settings = extSettings();
  const saved = KEYS.map(k => [k, settings.get_boolean(k)]);
  const origWs = wm.get_active_workspace();
  const [origX, origY] = global.get_pointer();
  const pmon = Main.layoutManager.primaryMonitor;
  let win = null;
  let extOff = null;

  const keys = async on => {
    KEYS.forEach(k => settings.set_boolean(k, on.includes(k)));
    await d.sleep(500);
  };
  const reset = async idx => {
    closeMenus();
    if (Main.overview.visible) Main.overview.hide();
    await d.sleep(800);
    wm.get_workspace_by_index(idx).activate(ts());
    await d.sleep(1200);
  };
  const floatWin = async () => {
    win.unmaximize(); await d.sleep(500);
    win.move_frame(true, pmon.x + Math.round(pmon.width / 2) - 300, pmon.y + Math.round(pmon.height / 2) - 200);
    await d.sleep(500);
  };
  const winCenter = () => {
    const r = win.get_frame_rect();
    return [r.x + Math.round(r.width / 2), r.y + Math.round(r.height / 2)];
  };
  const rectStr = () => { const r = win.get_frame_rect(); return `${r.x},${r.y},${r.width}x${r.height}`; };

  // Records each grab and the event behind it, to prove which click path ran.
  let lastGrab = null;
  const grabbed = () => lastGrab?.op === Meta.GrabOp.MOVING;
  const grabIds = [
    global.display.connect('grab-op-begin', (_d, _w, op) => {
      const e = Clutter.get_current_event();
      lastGrab = { op };
      log(`grab-op-begin op=${op} event=${e?.type()}`);
    }),
    global.display.connect('grab-op-end', (_d, _w, op) => {
      log(`grab-op-end op=${op} event=${Clutter.get_current_event()?.type()}`);
    }),
  ];

  // Counts every workspace-scroll call, ours or GNOME's.
  let hwsCalls = 0;
  const origHws = Main.wm.handleWorkspaceScroll;
  Main.wm.handleWorkspaceScroll = function (...args) {
    hwsCalls++;
    return origHws.apply(this, args);
  };
  let x11 = null;

  try {
    const byTitle = t => global.get_window_actors().map(a => a.meta_window).find(w => w.get_title() === t);
    win = byTitle(TEST_TITLE);
    if (!win) throw new Error('test window not found');
    x11 = byTitle(X11_TITLE);
    log(`X11 test window: ${x11 ? `found, client type ${x11.get_client_type()}` : 'not found'}`);
    const W = wm.n_workspaces - 1;
    win.change_workspace(wm.get_workspace_by_index(W));
    await d.sleep(800);
    if (x11) {
      x11.change_workspace(wm.get_workspace_by_index(W));
      x11.minimize();
      await d.sleep(500);
    }
    const E = wm.n_workspaces - 1;
    if (W < 1 || E !== W + 1) throw new Error(`need dynamic workspaces with a window workspace before W; got W=${W} E=${E}`);
    await reset(W); await floatWin();

    await reset(E);
    const y = barY();
    const xBar = emptyBarX(pmon.x + Math.round(pmon.width * 0.3), pmon.x, pmon.x + pmon.width - 1);
    const xLeft = emptyBarX(pmon.x + Math.round(pmon.width * 0.25), pmon.x, pmon.x + Math.round(pmon.width / 2) - 40);
    const desk = bareDesktopPoint(pmon);
    const volActor = Main.panel.statusArea.quickSettings?._volumeOutput?._indicator;
    const vol = volActor?.visible ? centerOf(volActor) : null;
    const clock = centerOf(Main.panel.statusArea.dateMenu);
    log(`START W=${W} E=${E} bar=${xBar},${y} left=${xLeft} desk=${JSON.stringify(desk)} vol=${JSON.stringify(vol)} saved=${JSON.stringify(saved)}`);
    if (xBar === null || xLeft === null || !desk) throw new Error('no empty bar or bare desktop point');

    log('--- A: all off');
    await keys([]);
    await d.wheel(xBar, y, UP); check('A bar wheel', wsIndex(), E);
    await d.wheel(...desk, UP); check('A desktop wheel', wsIndex(), E);
    await d.click(xBar, y); check('A bar click', overviewOpen(), false);
    await d.click(...desk); check('A desktop click', overviewOpen(), false);

    log('--- B: panel-scroll only');
    await keys(['panel-scroll-toggle']);
    await reset(W); await d.wheel(xBar, y, DOWN); check('B bar wheel down', wsIndex(), E);
    await d.wheel(xBar, y, UP); check('B bar wheel up', wsIndex(), W);
    await reset(E); await d.wheel(xBar, y, DOWN); check('B bar wheel at last workspace (no wrap)', wsIndex(), E);
    await reset(E); await d.hiResWheel(xBar, y, -1); check('B high-res wheel up, one step', wsIndex(), W);
    await reset(E); await d.touchpad(xBar, y, -1); check('B touchpad up, one step', wsIndex(), W);
    if (vol) {
      await reset(W);
      await d.wheel(...vol, UP); check('B wheel up over volume', wsIndex(), W);
      await d.wheel(...vol, DOWN); check('B wheel down over volume', wsIndex(), W);
      await d.touchpad(...vol, -1); check('B touchpad up over volume', wsIndex(), W);
      await d.touchpad(...vol, 1); check('B touchpad down over volume', wsIndex(), W);
    } else {
      log('SKIP volume icon hidden');
    }
    await reset(E); await d.wheel(...desk, UP); check('B desktop wheel, desktop off', wsIndex(), E);
    // GNOME's finger-following Super swipe owns this; neither handler may switch.
    await reset(W); hwsCalls = 0;
    await d.superTouchpad(xBar, y, 1);
    check('B Super+touchpad over bar: no workspace-scroll call', hwsCalls, 0);

    log('--- C: desktop-scroll only');
    await keys(['desktop-scroll-toggle']);
    await reset(E); await d.wheel(...desk, UP); check('C desktop wheel up', wsIndex(), W);
    await reset(E); await d.touchpad(...desk, -1); check('C desktop touchpad up', wsIndex(), W);
    await reset(E); await d.wheel(xBar, y, UP); check('C bar wheel, bar off', wsIndex(), E);
    await reset(W); await floatWin(); await d.wheel(...winCenter(), DOWN); check('C wheel over a window', wsIndex(), W);
    await reset(E); await d.superWheel(...desk, UP); check('C Super+wheel over desktop switches once', wsIndex(), W);

    log('--- D: panel-click only');
    await keys(['panel-click-toggle']);
    await reset(E); await d.click(xBar, y); check('D bar click opens', overviewOpen(), true);
    await d.sleep(1000); await d.click(xBar, y); check('D bar click again closes', overviewOpen(), false);
    await reset(E); await d.doubleClick(xBar, y); check('D double-click leaves it open', overviewOpen(), true);
    await reset(E); await d.click(xBar, y, Clutter.BUTTON_SECONDARY); check('D right-click bar', overviewOpen(), false);
    await reset(E); await d.click(...clock); check('D click on clock', overviewOpen(), false);
    await reset(E); await d.tap(xBar, y); check('D touch tap bar opens', overviewOpen(), true);
    await reset(E); await d.click(...desk); check('D desktop click, desktop off', overviewOpen(), false);
    await reset(W); win.maximize(); await d.sleep(800);
    const maxRect = rectStr();
    lastGrab = null; await d.click(xBar, y);
    check('D click above maximized window opens', overviewOpen(), true);
    check('D click above maximized window took the grab path', grabbed(), true);
    await reset(W); check('D maximized window untouched', `${rectStr()} maxV=${win.maximized_vertically}`, `${maxRect} maxV=true`);
    await d.jitterClick(xBar, y); check('D 3 px jitter above maximized window opens', overviewOpen(), true);
    await reset(W);
    // Park the mouse off the bar, so only the touch event can say "on the bar".
    await d.moveTo(xBar, y + 300); lastGrab = null; await d.tap(xBar, y);
    check('D touch tap above maximized window opens', overviewOpen(), true);
    check('D touch tap took the grab path', grabbed(), true);
    await reset(W);
    lastGrab = null; await d.click(xBar, y, Clutter.BUTTON_MIDDLE);
    check('D middle-click above maximized window: no Overview', overviewOpen(), false);
    check('D middle-click took the grab path', grabbed(), true);
    // GNOME's own quirk: that grab only ends at the next press, so press in the window.
    await d.click(xBar, y + 300);
    await reset(W);
    await d.drag(xBar, y, 0, 300); check('D drag down: no Overview', overviewOpen(), false);
    check('D drag down unmaximizes', win.maximized_vertically, false);
    await reset(W); win.activate(ts()); await d.sleep(400);
    await d.key(Clutter.KEY_Super_L, Clutter.KEY_Left);
    check('D window snapped left', win.maximized_vertically && !win.maximized_horizontally, true);
    lastGrab = null; await d.click(xLeft, y);
    check('D click above snapped window opens', overviewOpen(), true);
    check('D click above snapped window took the grab path', grabbed(), true);
    await reset(W); await d.drag(xLeft, y, 0, 20, 5); check('D short drag on snapped: no Overview', overviewOpen(), false);
    if (x11) {
      // X11 sizes update at once, so only the mid-grab watch tells this drag from a click.
      await reset(W); win.minimize(); x11.unminimize(); x11.activate(ts()); await d.sleep(500);
      x11.maximize(); await d.sleep(800);
      lastGrab = null; await d.roundTrip(xBar, y, 300);
      check('D X11 drag down and back to the top: grab path', grabbed(), true);
      check('D X11 drag down and back to the top: re-maximized', x11.maximized_vertically, true);
      check('D X11 drag down and back to the top: no Overview', overviewOpen(), false);
      await reset(W); x11.minimize(); win.unminimize(); await d.sleep(500);
    } else {
      log('SKIP X11 round trip: no X11 test window');
    }

    log('--- E: desktop-click only');
    await keys(['desktop-click-toggle']);
    await reset(E); await d.click(...desk); check('E desktop click opens', overviewOpen(), true);
    await reset(E); await d.click(...desk, Clutter.BUTTON_SECONDARY);
    check('E right-click opens background menu', bgMenuOpen(), true); check('E right-click: no Overview', overviewOpen(), false);
    await reset(E); await d.click(...desk, Clutter.BUTTON_PRIMARY, 1200);
    check('E long press opens background menu', bgMenuOpen(), true); check('E long press: no Overview', overviewOpen(), false);
    await reset(E); await d.drag(...desk, 100, 0); check('E drag: no Overview', overviewOpen(), false);
    await reset(E); await d.tap(...desk); check('E touch tap opens', overviewOpen(), true);
    await reset(W); await floatWin(); await d.click(...winCenter()); check('E click on a window', overviewOpen(), false);
    await reset(E); await d.click(xBar, y); check('E bar click, bar off', overviewOpen(), false);

    log('--- F: switches apply live');
    await keys(KEYS);
    await reset(E); await d.click(xBar, y); check('F all on: bar click opens', overviewOpen(), true);
    await reset(E); settings.set_boolean('panel-click-toggle', false); await d.sleep(500);
    await d.click(xBar, y); check('F panel-click turned off live', overviewOpen(), false);
    settings.set_boolean('panel-click-toggle', true); await d.sleep(500);

    log('--- G: disable removes every hook; enable restores them (lock/unlock path)');
    // Call the extension object directly, as lock/unlock does; disableExtension() would also cycle this driver.
    const ext = Main.extensionManager.lookup(UUID).stateObj;
    ext.disable(); extOff = ext; await d.sleep(1000);
    await reset(E); await d.click(xBar, y); check('G disabled: bar click', overviewOpen(), false);
    await d.click(...desk); check('G disabled: desktop click', overviewOpen(), false);
    await d.wheel(...desk, UP); check('G disabled: desktop wheel', wsIndex(), E);
    await reset(W); await d.wheel(xBar, y, DOWN); check('G disabled: bar wheel', wsIndex(), W);
    ext.enable(); extOff = null; await d.sleep(1000);
    await reset(E); await d.click(xBar, y); check('G re-enabled: bar click opens', overviewOpen(), true);
    await reset(W); await d.wheel(xBar, y, DOWN); check('G re-enabled: bar wheel', wsIndex(), E);

    log(`DONE passed=${passed} failed=${failed}`);
  } catch (e) {
    log(`ABORT ${e}\n${e.stack}`);
  } finally {
    grabIds.forEach(id => global.display.disconnect(id));
    delete Main.wm.handleWorkspaceScroll;
    try { x11?.delete(ts()); } catch (e) {}
    try { extOff?.enable(); } catch (e) {}
    try { saved.forEach(([k, v]) => settings.set_boolean(k, v)); } catch (e) {}
    try { closeMenus(); } catch (e) {}
    try { if (Main.overview.visible) Main.overview.hide(); } catch (e) {}
    try { win?.delete(ts()); } catch (e) {}
    try { origWs.activate(ts()); } catch (e) {}
    try { d.ptr.notify_absolute_motion(now(), origX, origY); } catch (e) {}
    log('CLEANED UP');
  }
}

export class Verify {
  enable() {
    this._cancelled = false;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2000, () => {
      run(() => this._cancelled).catch(e => log(`ABORT ${e}`));
      return GLib.SOURCE_REMOVE;
    });
  }

  disable() {
    this._cancelled = true;
  }
}
```

Then check syntax:

```bash
V=~/.local/share/gnome-shell/extensions/verify-bardesktop@barnix.io
for f in extension.js verify.js; do t=$(mktemp --suffix=.mjs); cat "$V/$f" > "$t"; node --check "$t" && echo "OK $f" || echo "FAIL $f"; rm -f "$t"; done
node --check "$V/testwin.js" && echo "OK testwin.js"
```

Expected: `OK extension.js`, `OK verify.js`, `OK testwin.js`.

- [ ] **Step 3: Record the pre-run state, then disable the conflicting extension.**

```bash
flatpak-spawn --host gnome-extensions list --enabled | grep -q '^panel-scroll@taygun86$' && echo enabled > "$HOME/.cache/verify-bardesktop-taygun-state" || echo disabled > "$HOME/.cache/verify-bardesktop-taygun-state"
cat "$HOME/.cache/verify-bardesktop-taygun-state"
flatpak-spawn --host gnome-extensions disable panel-scroll@taygun86 || true
```

- [ ] **Step 4: USER ACTION — one logout.** Tell the user, in plain words:
  - The new code and the verify extension only load at login.
  - Logging out ends this terminal session. They should log out, log back in, run `claude --continue` in the repo folder, and say "go".
  - During the run (about 3 minutes), the mouse moves by itself, workspaces switch, the Overview and menus open and close, and the volume steps up and back down. They should not touch the mouse or keyboard. Volume can end one step off if it started at 0% or 100%.

  Wait for the user's reply before continuing.

- [ ] **Step 5: Confirm that the new code is loaded.**

```bash
flatpak-spawn --host gnome-extensions info newworkspaceshortcut@barnix.io | grep -E "State|Version"
flatpak-spawn --host journalctl --user -b -o cat /usr/bin/gnome-shell | grep -iE "newworkspaceshortcut|bardesktop" | grep -iE "error|exception" || echo "no extension errors"
```

Expected: `State: ACTIVE` and `no extension errors`. On `ERROR`/`OUT OF DATE` state, read the journal stack and use superpowers-extended-cc:systematic-debugging. A code fix needs another logout.

- [ ] **Step 6: Run the driver.**

```bash
V=~/.local/share/gnome-shell/extensions/verify-bardesktop@barnix.io
LOG=$(mktemp --suffix=.log); echo "$LOG"
flatpak-spawn --host gjs "$V/testwin.js" >/dev/null 2>&1 &
flatpak-spawn --host env GDK_BACKEND=x11 gjs "$V/testwin.js" verify-x11 >/dev/null 2>&1 &
sleep 3
SINCE=$(date '+%Y-%m-%d %H:%M:%S')
flatpak-spawn --host gnome-extensions enable verify-bardesktop@barnix.io
for i in $(seq 1 60); do
  flatpak-spawn --host journalctl --user -b -o cat --since "$SINCE" | grep -q '\[verify\] CLEANED UP' && break
  sleep 5
done
flatpak-spawn --host gnome-extensions disable verify-bardesktop@barnix.io
flatpak-spawn --host journalctl --user -b -o cat --since "$SINCE" > "$LOG"
grep '\[verify\]' "$LOG"
echo "FAIL lines: $(grep '\[verify\]' "$LOG" | grep -c FAIL)"
grep -nE "JS ERROR|bardesktop.js:[0-9]+" "$LOG" || echo "no JS errors"
```

Run this with a timeout of at least 400000 ms.
Expected: one `PASS` line per check, `DONE passed=<n> failed=0`, `CLEANED UP`, `FAIL lines: 0`, `no JS errors`.

If a check fails: decide whether the driver or the extension is wrong (superpowers-extended-cc:systematic-debugging). The driver hot-reloads: edit `verify.js`, relaunch the test window, and rerun Step 6 with no logout. An extension fix needs a commit plus another user logout (Step 4). Never weaken a check just to make it pass.

- [ ] **Step 7: Clean up and restore.**

```bash
rm -rf ~/.local/share/gnome-shell/extensions/verify-bardesktop@barnix.io
[ "$(cat "$HOME/.cache/verify-bardesktop-taygun-state")" = enabled ] && flatpak-spawn --host gnome-extensions enable panel-scroll@taygun86
rm -f "$HOME/.cache/verify-bardesktop-taygun-state"
flatpak-spawn --host ps -eo args | grep -c "[t]estwin.js"
for k in panel-scroll-toggle desktop-scroll-toggle panel-click-toggle desktop-click-toggle; do
  echo "$k=$(flatpak-spawn --host gsettings --schemadir "$PWD/newworkspaceshortcut@barnix.io/schemas" get org.gnome.shell.extensions.newworkspaceshortcut "$k")"
done
git status --short
```

Expected: `0` test-window processes; the four keys match the `saved=` values in the driver's `START` line; `git status` shows nothing from this task. The pre-existing untracked `docs/superpowers/specs/2026-11-07-top-scroll-design.md` is expected and is left alone.

- [ ] **Step 8: Report to the user.** Give them the pass count and any notes. Also point out that `panel-scroll@taygun86` is back on and duplicates Top Bar Scroll, so they should turn one of them off. Then hand over the checks that need real hardware or a person:
  1. Open Preferences (`gnome-extensions prefs newworkspaceshortcut@barnix.io`): the *Top Bar & Desktop* page sits between *Focus Changer* and *About*, and has two groups with two switches each.
  2. A real mouse wheel and a real touchpad over the bar and the desktop: one switch per notch, and touchpad switching that feels right.
  3. A second monitor, if available: desktop scroll and click on it, and after plugging or unplugging it.
  4. After changing the wallpaper: desktop scroll and click still work.
  5. Lock and unlock, then one bar scroll and one desktop click: each acts once.

  No commit for this task unless a fix was needed.

---

## Self-review (done while writing)

- **Spec coverage:**
  - R1–R3: Tasks 2 and 3 (`featureToggle` per key).
  - R4: Task 4.
  - R5–R8: Task 3 (`switchOnScroll` → GNOME's handler), checked live in Task 6 B/C.
  - R9: `toggleOverview`, checked in D.
  - R10: E.
  - R11: D, maximized and snapped.
  - R12: marked blocks in Tasks 3–5, with the removal grep in the design §9.
  - R13: reuse is listed in Task 3's criteria.
  - R14: F.
  - R15: `metadata.json` keeps 49–51. The live check covers 51 only; this limitation is recorded in the spec §8.
  - Spec §7.1: Tasks 1, 2 and 5 cover the automated checks.
  - Spec §7.2: Task 6 automates checks 1–8, 10–18, 19 (via disable/enable) and 21. Checks 9 and 20, plus real hardware, are the user's list in Step 8.
- **Placeholders:** none. Every code step has complete code.
- **Names are consistent across tasks:** `scrollPairGate.sawSmooth/admits`, `grabSnapshot(window, frameRect, maximizedH, maximizedV, onEmptyBar)`, `isGrabClick(begin, end)`, `barDesktop`/`destroy()`, and the keys `panel-scroll-toggle`, `desktop-scroll-toggle`, `panel-click-toggle`, `desktop-click-toggle`.
