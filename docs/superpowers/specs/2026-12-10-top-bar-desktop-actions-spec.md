# Top Bar & Desktop Actions — Feature Spec

**Release:** 512 · **Date:** 2026-12-10 · **Branch:** `feature/workspace-scroll` · **Status:** draft for review

Four new, independent, opt-in features for the GNOME top bar and the bare desktop:

| Feature | Surface | Gesture | Action |
|---|---|---|---|
| **Top Bar Scroll** | top bar | mouse wheel / touchpad scroll | previous / next workspace |
| **Desktop Scroll** | bare desktop | mouse wheel / touchpad scroll | previous / next workspace |
| **Top Bar Click** | empty part of the top bar | primary click / touch tap | toggle the Overview |
| **Desktop Click** | bare desktop | primary click / touch tap | toggle the Overview |

"Bare desktop" means wallpaper with no window under the pointer. "Empty part of the top bar" means bar space not covered by a button, menu or indicator.

This spec fixes *what* is built and *why*. Code-level detail (exact classes, signatures, line placement) belongs to the design doc that follows its approval. Where the right mechanism can only be settled by a live test, this spec names the options and the test that will choose between them (§5.3).

Supersedes [`2026-11-07-top-scroll-design.md`](2026-11-07-top-scroll-design.md), whose findings were re-checked against source (§4.8).

---

## 1. Requirements

| # | Requirement | Source |
|---|---|---|
| R1 | Four features, each with its own toggle, usable in any combination. | User |
| R2 | All four off by default. | User |
| R3 | Each toggle is a boolean key in the extension's GSettings schema, so it persists and can be set from the CLI with `gsettings`. | User |
| R4 | One new Preferences page, **Top Bar & Desktop**, placed after *Focus Changer*. It has two groups, *Top bar* and *Desktop*, each with a short description and two switches: scroll to switch workspace, and click to open the Overview. | User decision |
| R5 | Scroll features: mouse wheel **and** touchpad two-finger scroll. | User decision |
| R6 | Scrolling over a top-bar item that has its own scroll action, such as the volume icon, does only that item's action. | Needed by R5 |
| R7 | Desktop features work on the bare desktop of **every** monitor. | User decision |
| R8 | Scroll features are minimal: no wrap-around, direction inversion, modifier requirement, popup or speed setting. Direction, speed and edge handling are GNOME's own. | User decision |
| R9 | Click features **toggle** the Overview, like the Activities button and the hot corner: a click opens it, and a click while it is open closes it. | User decision |
| R10 | Click features respond to a primary mouse click (including touchpad tap-to-click) and to a touchscreen tap. Right-click and long-press on the desktop still open GNOME's background menu, and never also toggle the Overview. | User decision |
| R11 | Top Bar Click must not break GNOME's drag-to-unmaximize. Pressing on the empty bar above a maximized or snapped window and dragging still moves the window. Pressing and releasing **without moving the window** counts as a click. | User decision |
| R12 | Isolated: the feature code lives in its own files. Every touch point elsewhere is marked, so any feature, or all four, can be removed without changing another feature's code. | User |
| R13 | No re-implementation: reuse GNOME Shell's workspace-scroll handler, its Overview toggle guard, and the existing Preferences helpers. Existing extension code may receive only minor edits, and only where the new features need them. | User |
| R14 | Toggling any switch applies immediately, with no logout. | Follows from R3 and the existing toggle pattern |
| R15 | Supports GNOME Shell 49, 50 and 51, the versions in `metadata.json`. | Existing |

## 2. User-visible behaviour

### 2.1 Top Bar Scroll

| Situation | Result with the toggle on |
|---|---|
| Wheel up / down over empty bar space, the clock, or an icon that ignores scrolling | Previous / next workspace |
| Wheel tilt or horizontal two-finger scroll | Left / right workspace |
| Two-finger vertical scroll on a touchpad | Previous / next workspace, in discrete steps, at most one per 150 ms |
| Scroll over the **volume** icon | Volume changes. No workspace switch. |
| Scroll over **Activities** (GNOME 50+, which already switches there) | Exactly one switch per step, as GNOME does today |
| A top-bar menu is open | Nothing: the menu holds the pointer grab |
| Overview open | Switches, the same as outside the Overview |
| At the first or last workspace | Nothing (no wrap-around) |
| Vertical workspace layout, or a right-to-left language | Direction follows GNOME's own rules |

### 2.2 Desktop Scroll

| Situation | Result with the toggle on |
|---|---|
| Wheel or touchpad over bare desktop, on any monitor | Previous / next workspace, same speed and direction rules as §2.1 |
| Scroll over any window, including a maximized one | Goes to the window only, as today |
| Scroll over shell UI on the desktop (top bar, dock, notifications) | That UI's own behaviour. Over the top bar, Top Bar Scroll applies if it is on. |
| Background menu open | Nothing: the menu holds the grab |
| Overview open | Unchanged: the Overview already switches on scroll |
| `Super` + scroll anywhere | Unchanged: GNOME's built-in handler switches, once |

All scrolling shares GNOME's single 150 ms limit, so a sweep across the bar, the desktop and Activities never switches faster than GNOME itself does.

### 2.3 Top Bar Click

| Situation | Result with the toggle on |
|---|---|
| Click or tap empty bar space, no maximized/snapped window below the pointer | Overview opens |
| Same, with a maximized or snapped window below (GNOME arms a window drag on press) | Press and release without moving: Overview opens. Press and drag: the window moves or unmaximizes as today, and the Overview does not open. |
| Click on Activities, the clock, an indicator, the app menu | That item's own action only |
| Overview open, click empty bar space | Overview closes |
| Repeated clicks within GNOME's activation guard (the same guard Activities uses) | Ignored, so a double-click does not open and immediately close it |
| Right or middle click on empty bar | Unchanged (nothing) |
| A top-bar menu is open, click empty bar | Unchanged: the click closes the menu only |

### 2.4 Desktop Click

| Situation | Result with the toggle on |
|---|---|
| Primary click or tap on bare desktop, any monitor | Overview opens |
| Click on any window or shell UI | Unchanged |
| Right-click, or long-press, on bare desktop | GNOME's background menu opens, as today. No Overview. |
| Background menu open, click bare desktop | Unchanged: the click closes the menu only |
| Press on bare desktop, drag, release | No Overview (not a click) |
| Repeated clicks within GNOME's activation guard | Ignored |

Toggling the Overview from the bare desktop while the Overview is open does not arise: the Overview covers the desktop, and clicking its empty area already closes it.

---

## 3. Settings and CLI

| Key | Type | Default | Feature |
|---|---|---|---|
| `panel-scroll-toggle` | `b` | `false` | Top Bar Scroll |
| `desktop-scroll-toggle` | `b` | `false` | Desktop Scroll |
| `panel-click-toggle` | `b` | `false` | Top Bar Click |
| `desktop-click-toggle` | `b` | `false` | Desktop Click |

The `-toggle` suffix matches `highlight-toggle`, `focus-changer-toggle` and `winman-toggle`. "Panel" in key names follows GNOME's own name for the top bar (`Main.panel`); the user-facing name is "Top bar". CLI, following the README's existing pattern:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io/schemas/ \
  set org.gnome.shell.extensions.newworkspaceshortcut panel-click-toggle true
```

---

## 4. Findings

Checked against source at the GNOME Shell tags 49.0, 50.0 and 51.1 and the mutter tag 51.1. The dev machine runs GNOME Shell 51.1 on Wayland.

### 4.1 Reference: Panel Workspace Scroll (`panel-scroll@taygun86`, EGO 6523)

[Taygun86/panel-scroll](https://github.com/Taygun86/panel-scroll), about 30 lines. It connects `Main.panel`'s `scroll-event` and works out the neighbouring workspace itself.

- It acts on every discrete UP/DOWN event that reaches the panel, ignores LEFT/RIGHT and SMOOTH, and returns `EVENT_STOP` when it switches.
- It has **no rate limit**: a fast spin skips several workspaces. It has no vertical-layout or right-to-left handling.
- It has **no touchpad awareness**. It reacts to the emulated discrete events mutter creates from a touchpad scroll, so on a touchpad it **changes the volume and switches workspace together** (§4.4).
- **It is installed and enabled on the dev machine.** It and Top Bar Scroll would both handle the same panel scrolls. It must be disabled before testing, and the README should tell users not to run both.

Useful as a description of the behaviour. Not used as code: GNOME ships a better handler (§4.3).

### 4.2 Reference: Custom Hot Corners – Extended (EGO 4167)

[G-dH/custom-hot-corners-extended](https://github.com/G-dH/custom-hot-corners-extended). **It has no empty-desktop scroll or click.** It can bind wheel and button actions, including workspace switching and the Overview, to its *corner actors*. Those can be stretched along a screen edge (`hExpand` / `vExpand`). The actors are added with `Main.layoutManager.addTopChrome`, so they sit **above** windows and catch input at the edges whether or not a window is there. That is an edge strip, not the "pointer over no window" behaviour asked for here.

Points still worth taking from it:
- The event → `EVENT_STOP`/`EVENT_PROPAGATE` handling is the same pattern used here.
- Its own switching wraps `Main.wm.actionMoveWorkspace`, the same call GNOME's handler makes, which confirms that is the right primitive.
- It touches private Shell state (`Main.wm._workspaceSwitcherPopup`, swipe-tracker internals). That is avoided here.

### 4.3 GNOME Shell already implements the actions

**Workspace scroll.** `Main.wm.handleWorkspaceScroll(event)` exists in [49.0](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/49.0/js/ui/windowManager.js#L1851), [50.0](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/50.0/js/ui/windowManager.js#L1846) and [51.1](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/windowManager.js#L1907). It:
- ignores SMOOTH events, and acts on UP/DOWN/LEFT/RIGHT discrete events,
- follows vertical layouts and right-to-left text,
- stops at the first and last workspace, and reaches the trailing empty workspace when workspaces are dynamic,
- rate-limits to one switch per `SCROLL_TIMEOUT_TIME` = 150 ms, in state shared by every caller.

Callers today: the Overview, the Activities button since GNOME 50 ([`panel.js#L262`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/panel.js#L262)), and a stage-level `Super`+scroll handler ([`windowManager.js#L869`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/windowManager.js#L869)).

**Overview toggle.** The Activities button and the hot corner both do `if (Main.overview.shouldToggleByCornerOrButton()) Main.overview.toggle()` ([`panel.js#L240`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/panel.js#L240), present in 49.0 and 50.0). The guard refuses while the Overview is animating or a drag is in progress, and for a short time after it was activated ([`overview.js#L440`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/overview.js#L440)).

**Every feature calls one of these two.** Behaviour then matches GNOME exactly, and none of it is re-implemented (R8, R9, R13).

### 4.4 How mutter delivers one scroll, and the top-bar clash

Verified in mutter 51.1 [`meta-seat-impl.c`](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/backends/native/meta-seat-impl.c#L1245): every physical scroll reaches Clutter as a smooth event plus a discrete event with **the same `time_us`**, smooth first. One of the two is real, the other carries `CLUTTER_EVENT_FLAG_POINTER_EMULATED`:

| Device | Smooth | Discrete |
|---|---|---|
| Mouse wheel | emulated | **real** |
| Touchpad | **real** | emulated, one per 10 units of finger travel |

A **high-resolution wheel** sends *several* emulated smooth events per real discrete one. The discrete event shares its `time_us` with the **last** of them, so the pairing still holds.

Scroll-aware top-bar items consume the **real** half and let the emulated half bubble up. On GNOME 51, volume uses a `Clutter.ScrollController`, which [skips emulated events](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/clutter/clutter/clutter-scroll-controller.c#L122). GNOME 49 and 50 do the same in `_handleScrollEvent`. On a touchpad the emulated half is the *discrete* one, so a handler that acts on every discrete event reaching the panel switches workspace on top of the volume change.

**Pair gate:** act on a discrete event only if a smooth event with the same `time_us` also reached the handler. If a child consumed the real half, only one half arrives and nothing happens. The gate is a few lines of pure logic, unit-testable without Shell, and fails closed.

### 4.5 Bare desktop is already reactive

- Each monitor's wallpaper is a `Meta.BackgroundActor`. All of them sit in one `Meta.BackgroundGroup` at the bottom of `global.window_group` ([`layout.js#L320`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/layout.js#L320)), the same in 49.0 and 50.0.
- `addBackgroundMenu()` sets `actor.reactive = true` on every background actor ([`backgroundMenu.js#L29`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/backgroundMenu.js#L29)), in all three versions. Input over bare desktop therefore reaches Clutter with a background actor as its target. *Corrected by the probe:* it does **not** bubble through `global.window_group`, which is not reactive, and Clutter skips non-reactive ancestors. It reaches the background actor, then the stage (design §10).
- Input over a window goes to the window's client and never reaches a background actor. **"No window under the pointer" needs no window hit-testing.**
- Background actors are **replaced** when the wallpaper changes (`BackgroundManager` emits `changed`) and when monitors change. Anything attached to an individual background actor must be re-attached each time. A handler on a stable ancestor that checks the target type need not be.
- Each background actor already carries two Clutter gestures, in all three versions: a `LongPressGesture` on the **primary** button and a `ClickGesture` on the **secondary** button. Both open the background menu. Desktop Click adds a primary *click* alongside the primary *long-press*. A press that becomes a long-press must not also count as a click (R10, §5.3).

### 4.6 The top bar already uses empty-space presses: drag-to-unmaximize

GNOME arms a window drag when the empty bar is pressed:

- **49.0:** `button-press-event` (primary) and `touch-event` (`TOUCH_BEGIN`) handlers on `Main.panel`. When the event's target is the panel itself, they look for a draggable window and call `begin_grab_op(MOVING)`, returning `EVENT_STOP` if it starts.
- **50.0 / 51.1:** the same logic in a `Clutter.ClickGesture` with `recognize_on_press: true`, added in the panel's **target** phase ([`panel.js#L481`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/panel.js#L481)).
- A window is draggable if it is on the primary monitor, showing, not a desktop window, **vertically maximized** (which includes left/right snaps), and spans the pressed x position ([`panel.js#L771`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/panel.js#L771)). The drag is skipped while `Main.modalCount > 0`, which includes the Overview.

Consequences:
- **"Empty part of the top bar" has a GNOME definition:** the event's target actor is `Main.panel` itself. The `_leftBox`, `_centerBox` and `_rightBox` containers are not reactive, so empty space inside them targets the panel too. Top Bar Click uses the same definition.
- With a draggable window below, the press starts a mutter grab, and the release goes to that grab, not to Clutter. A Clutter click handler alone never fires in that case.
- mutter only unmaximizes or unsnaps the window after the pointer moves past the *shake threshold*, which is the drag threshold × 6 ([`meta-window-drag.c#L1378`](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/compositor/meta-window-drag.c#L1378)). A press and release without travel leaves the window exactly as it was.
- `global.display` emits `grab-op-begin (window, op)` and `grab-op-end (window, op)` ([`display.c#L380`](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/core/display.c#L380)), public API in all three versions. **A MOVING grab that begins while the pointer is on the empty bar, and ends with the window's frame and maximize/tile state unchanged and the pointer still on the empty bar, was a click** (R11).

### 4.7 Gestures in GNOME 50+

GNOME 50 moved panel and background input to Clutter's gesture framework (`ClickGesture`, `LongPressGesture`). When one gesture recognizes, Clutter may cancel competing gestures on the same press sequence. How a click handler added by the extension interacts with GNOME's window-drag `ClickGesture` and background `LongPressGesture` cannot be settled from source reading alone. It is settled by the probe in §5.3 before the design doc fixes the mechanism.

### 4.8 What changed from the previous spec

| Previous spec | Now |
|---|---|
| Reference: timbertson/gnome-shell-scroll-workspaces | Reference: Taygun86/panel-scroll (EGO 6523), which the user named. Same behaviour and same flaws. |
| One feature, toggle `top-scroll-toggle`, page *Top Scroll* | Four features, four toggles, page *Top Bar & Desktop* |
| Pair gate + `handleWorkspaceScroll` | **Kept.** Re-verified against mutter 51.1, with the high-resolution-wheel detail added (§4.4). |
| Module subscribes to its own toggle; three marked lines in `extension.js` | **Kept.** This is what keeps the code isolated (R12). |
| — | New: Desktop Scroll, Top Bar Click, Desktop Click (§4.5–4.7) |

---

## 5. Approach

### 5.1 Options considered

| | Approach | Verdict |
|---|---|---|
| **A** | **One module, `extension/bardesktop.js`, built around a small shared "toggle-driven hook": it watches one settings key and, while that key is on, connects its handlers and disconnects them when it goes off. Each feature is one hook instance with its own key, target and action.** Pure logic (pair gate, click-vs-drag decision) goes in `extension/bardesktop-pure.js`. | **Recommended.** One lifecycle for all four features, so they behave alike and cannot leak handlers. Removing one feature means deleting one instance, one schema key and one Preferences row. Removing all means deleting the new files and the marked lines. |
| B | One module per feature, or one per action (scroll, click). | Rejected. Repeats the toggle wiring and lifecycle four or two times (R13). The only gain is deleting a file instead of a few lines when removing a single feature. |
| C | One stage-level handler that sorts every scroll and click by target. | Rejected. It sees every event in the session and must re-derive "was this consumed below me". It shares the stage with GNOME's own handlers, so ordering issues are possible. Harder to reason about than narrow hooks. |

### 5.2 Hook points

| Feature | Where | Target filter | Action |
|---|---|---|---|
| Top Bar Scroll | `Main.panel` `scroll-event` | none: everything reaching the panel came from it | pair gate → `handleWorkspaceScroll` |
| Desktop Scroll | `global.stage` `scroll-event` (corrected by the probe) | event target `instanceof Meta.BackgroundActor`, inside `global.window_group` | pair gate → `handleWorkspaceScroll` |
| Top Bar Click | `Main.panel` click (§5.3) **plus** `global.display` `grab-op-begin` / `grab-op-end` | event target is `Main.panel` itself (§4.6) | guarded Overview toggle |
| Desktop Click | background click on `global.stage` (§5.3) | event target `instanceof Meta.BackgroundActor`, inside `global.window_group` | guarded Overview toggle |

The desktop hooks use only public Shell globals and need no re-attaching when background actors are replaced. The Overview, lock screen and unlock dialog have their own background actors outside `global.window_group`, so the `contains` check excludes them.

Rules for every hook:
- Return `EVENT_PROPAGATE` for anything not acted on, so GNOME's own handlers still see it.
- Never change Shell state. Only connect and disconnect handlers and gestures, by stored reference.
- Connecting and disconnecting are idempotent, so repeated toggles and lock/unlock cycles never stack handlers.
- No `Main.modalCount` guard on click: the Overview counts as modal, and a click on the bar must still close it. Other modal UI holds the pointer grab, so its clicks never reach these hooks.

### 5.3 Click mechanism: decided by a live probe

Two mechanisms are possible for recognising a click:

| | Mechanism | For | Against |
|---|---|---|---|
| **P1** | A `Clutter.ClickGesture` (primary button, touch allowed), owned by the extension. On the panel it is added to `Main.panel`. On the desktop it is added to `global.stage` (the probe ruled out `global.window_group`). | Same tool GNOME uses; handles mouse and touch, press-drag-release rejection and long-press rivalry for free. | On 50+, it may be cancelled by GNOME's window-drag gesture (panel) or may fight the background `LongPressGesture`. Not available as a gesture on 49's panel path. |
| **P2** | Raw `button-press-event`/`button-release-event` + `touch-event` signals, with a small pure "was this a click" check: same target, primary button, little travel, released before GNOME's long-press would fire. | Works the same on 49, 50 and 51. Not subject to gesture cancellation. | More code. Must rely on gestures not swallowing the raw events. |

Top Bar Click needs the `grab-op` path (§4.6) either way, for the case where a draggable window is below.

**Probe (first design-phase task).** A throwaway logging-only extension, run in the real GNOME 51 session, records for each case whether P1's `recognize` fires, whether P2's press/release reach the hook, and the `grab-op-*` signals: empty bar with no window below; with a maximized window below; with a snapped window below; bare desktop click; desktop long-press; desktop right-click; touch taps where hardware allows. The design doc picks P1 or P2 per surface from the results, and records them.

---

## 6. Scope of change

| File | Change |
|---|---|
| `extension/bardesktop.js` | **New.** Shared toggle-driven hook + the four feature instances. |
| `extension/bardesktop-pure.js` | **New.** Pair gate and click-vs-drag decision, no Shell imports. |
| `tests/test-bardesktop.js` | **New.** Unit tests for the pure logic, using `tests/harness.js`. |
| `extension.js` | Marked `barDesktop:` lines: import, construct in `enable()`, destroy in `disable()`. No other change. |
| `schemas/…gschema.xml` | Four keys (§3). |
| `prefs.js` | One marked page block, using the existing `makePage` / `makeGroup` / `addSwitchRow` helpers. Icon `input-mouse-symbolic`, present in the host's Adwaita theme. |
| `metadata.json` | `version` / `version-name` → 512; one clause added to `description`. |
| `README.md`, `CHANGELOG.md` | Feature section, CLI keys, note on panel-scroll@taygun86, test-list entry; 512 entry. |

`bin/packager.sh` already ships every top-level `extension/*.js` and needs no change. New files must stay directly in `extension/`, because the packager does not recurse into subfolders.

**Removal:** delete the three new files, the four schema keys, the README section, and every line marked `barDesktop:`. `grep -rn "barDesktop:\|bardesktop\|panel-scroll-toggle\|desktop-scroll-toggle\|panel-click-toggle\|desktop-click-toggle" .` must then return nothing.

---

## 7. Acceptance criteria and testing

### 7.1 Automated

- `gjs -m tests/test-bardesktop.js`
  - Pair gate: admits a wheel pair and a touchpad pair; admits the discrete of a high-resolution wheel after several smooths; rejects a lone discrete (volume-over-touchpad); rejects a discrete whose smooth had a different `time_us`; a fresh gate rejects everything.
  - Click-vs-drag decision: a grab that ends with frame and state unchanged and the pointer still on the empty bar is a click; any frame or state change, a pointer that ended elsewhere, a grab that began elsewhere, or a different window is not.
- Existing tests still pass: `test-migration.js`, `test-snaprestore.js`, `test-focus.js`.
- `glib-compile-schemas --strict --dry-run newworkspaceshortcut@barnix.io/schemas`
- `bin/packager.sh <scratch dir>` succeeds and the archive contains both new `extension/` files.

### 7.2 Manual, real GNOME 51 Wayland session

Prerequisites: disable `panel-scroll@taygun86`. **Log out and back in** after code changes: Wayland does not re-import changed modules on disable/enable. A wheel mouse and a touchpad; a touchscreen if available.

| # | Check | Expect |
|---|---|---|
| 1 | Fresh settings | All four keys `false`; no new behaviour anywhere |
| 2 | Turn each toggle on/off in Preferences, and via `gsettings` | Takes effect immediately; the other three are unaffected |
| 3 | Top Bar Scroll: wheel over empty bar, clock, app indicators | One switch per detent |
| 4 | Top Bar Scroll: touchpad over empty bar | Switches, at most one per 150 ms |
| 5 | Top Bar Scroll: **wheel and touchpad over volume** | Volume only |
| 6 | Top Bar Scroll: Activities, toggle on vs off | One switch per step in both cases |
| 7 | Desktop Scroll: wheel and touchpad over bare desktop, primary and secondary monitor | Switches |
| 8 | Desktop Scroll/Click: over a window, a maximized window, a window's shadow edge | No switch, no Overview (shadow edge: record the result) |
| 9 | Desktop features after changing wallpaper, and after plugging or unplugging a monitor | Still work |
| 10 | Top Bar Click: empty bar, no window below | Overview opens; click again closes it |
| 11 | Top Bar Click: empty bar above a **maximized** window, and above a **snapped** window: click | Overview opens; window unchanged |
| 12 | Same, press and drag down | Window unmaximizes/unsnaps and follows the pointer; no Overview |
| 13 | Top Bar Click: Activities, clock, indicators, app menu | Their own action only |
| 14 | Desktop Click: click bare desktop, primary and secondary monitor | Overview opens |
| 15 | Desktop Click: **right-click** and **long-press** bare desktop | Background menu only |
| 16 | Desktop Click: press, drag, release on bare desktop | Nothing |
| 17 | Either click feature: fast double-click | Overview opens and stays open |
| 18 | `Super` + scroll over desktop and over a window | One switch per step, as stock |
| 19 | Lock and unlock, then repeat 3, 7, 10, 14 | Each fires once (no doubled handler) |
| 20 | Both scroll toggles on, sweep scroll from bar to desktop | Never faster than one per 150 ms |
| 21 | `journalctl -f -o cat /usr/bin/gnome-shell` throughout | No errors from the extension |

---

## 8. Risks and limitations

| Item | Handling |
|---|---|
| Gesture interplay on GNOME 50+ (§4.7) | Settled by the §5.3 probe before the mechanism is fixed. |
| A future mutter stops pairing scroll events | The gate fails closed: no switching, no clash. Caught by manual checks 3–4 and 7 on each GNOME bump. |
| A future Shell renames `handleWorkspaceScroll`, `shouldToggleByCornerOrButton`, or changes the panel drag | `shell-version` is pinned to 49–51, so any version bump means re-testing anyway. |
| Third-party top-bar indicators that act on input but still pass it on | Would double-act. A bug in that indicator; GNOME's Activities button would double-act with it too. |
| Another extension that also acts on panel scroll or click, e.g. panel-scroll@taygun86 | Documented in the README: run one or the other. |
| Desktop-icons extensions (DING and similar) draw the desktop as a window | Scrolling or clicking over them is input to a window, so no action. Documented. Supporting them is out of scope. |
| Pointer over a window's shadow or another region that lets input through | May count as bare desktop. Recorded in manual check 8. Acceptable. |
| Desktop Click makes stray clicks between windows open the Overview | Intended behaviour; off by default. |
| Top Bar Click above a maximized or snapped window counts any press-release that leaves the window untouched, including a long hold or a short move along the bar | Matches R11 ("without moving the window"). mutter moves the window only past its shake threshold. |
| GNOME 49 / 50 not on the dev machine | API presence verified in source (§4.3, §4.5, §4.6). No live test. |

## 9. Out of scope

- Wrap-around, direction inversion, modifier keys, a switcher popup, speed settings (R8).
- Actions other than workspace switch and Overview toggle; buttons other than primary; double-click actions.
- Smooth, finger-following touchpad animation. GNOME offers that only with `Super` held, and it is unchanged.
- Panels other than `Main.panel`: secondary-monitor bars, or panels replaced by other extensions.
- Edge or corner strips in the style of CHC-E.
- Any change to Activities, Overview, hot corner, background menu or `Super`+scroll behaviour.
- Detecting or disabling conflicting extensions.
