# Workspace Scroll — Feature Spec

**Release:** 512 · **Date:** 2026-12-10 · **Branch:** `feature/workspace-scroll` · **Status:** draft for review

Two new, independent, opt-in features that switch workspace with the mouse wheel or touchpad:

- **Panel Workspace Scroll**: scrolling over the GNOME top bar switches to the previous or next workspace.
- **Empty Desktop Scroll**: scrolling over bare desktop, where no window is under the pointer, switches to the previous or next workspace.

This spec fixes *what* is built and *why*. Code-level detail (exact classes, signatures, line placement) belongs to the design doc that follows its approval.

Supersedes [`2026-11-07-top-scroll-design.md`](2026-11-07-top-scroll-design.md), whose findings were re-checked against source (§4.6).

---

## 1. Requirements

| # | Requirement | Source |
|---|---|---|
| R1 | Two features, each with its own toggle, usable in any combination. | User |
| R2 | Both off by default. | User |
| R3 | Each toggle is a boolean key in the extension's GSettings schema, so it persists and can be set from the CLI with `gsettings`. | User |
| R4 | Both toggles are on one new Preferences page, **Workspace Scroll**, placed after *Focus Changer*. Each feature has its own group with a short description and a switch. | User decision |
| R5 | Mouse wheel **and** touchpad two-finger scroll both work. | User decision |
| R6 | Scrolling over a top-bar item that has its own scroll action, such as the volume icon, does only that item's action. It never also switches workspace. | Carried from previous spec; needed by R5 |
| R7 | Empty Desktop Scroll works on the bare desktop of **every** monitor. | User decision |
| R8 | Minimal: no wrap-around, direction inversion, modifier requirement, popup or speed setting. Direction, speed and edge handling are GNOME's own. | User decision |
| R9 | Isolated: the feature code lives in its own files. Every touch point elsewhere is marked, so either feature, or both, can be removed without changing another feature's code. | User |
| R10 | No re-implementation: reuse GNOME Shell's workspace-scroll handler and the existing Preferences helpers. Existing extension code may receive only minor edits, and only where the new features need them. | User |
| R11 | Toggling either switch applies immediately, with no logout. | Follows from R3 and the existing toggle pattern |
| R12 | Supports GNOME Shell 49, 50 and 51, the versions in `metadata.json`. | Existing |

## 2. User-visible behaviour

### 2.1 Panel Workspace Scroll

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
| Toggle off (default) | Stock GNOME behaviour |

### 2.2 Empty Desktop Scroll

| Situation | Result with the toggle on |
|---|---|
| Wheel or touchpad over bare desktop, on any monitor | Previous / next workspace, same speed and direction rules as §2.1 |
| Scroll over any window, including a maximized one | Goes to the window only, as today. No switch. |
| Scroll over shell UI on the desktop (top bar, dock, notifications) | That UI's own behaviour. Over the top bar, Panel Workspace Scroll applies if it is on. |
| Desktop-icons extensions that draw the desktop as a window (e.g. DING) | No switch: the pointer is over a window (§8) |
| Background right-click menu open | Nothing: the menu holds the grab |
| Overview open | Unchanged: the Overview already switches on scroll |
| `Super` + scroll anywhere | Unchanged: GNOME's built-in handler switches, once |
| Toggle off (default) | Stock GNOME behaviour: scrolling bare desktop does nothing |

Both features share GNOME's single 150 ms limit, so scrolling across the bar, the desktop and Activities in one motion never switches faster than GNOME itself does.

---

## 3. Settings and CLI

| Key | Type | Default | Feature |
|---|---|---|---|
| `panel-scroll-toggle` | `b` | `false` | Panel Workspace Scroll |
| `desktop-scroll-toggle` | `b` | `false` | Empty Desktop Scroll |

The `-toggle` suffix matches `highlight-toggle`, `focus-changer-toggle` and `winman-toggle`. CLI, following the README's existing pattern:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io/schemas/ \
  set org.gnome.shell.extensions.newworkspaceshortcut panel-scroll-toggle true
gsettings --schemadir ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io/schemas/ \
  set org.gnome.shell.extensions.newworkspaceshortcut desktop-scroll-toggle true
```

---

## 4. Findings

Checked against source at the GNOME Shell tags 49.0, 50.0 and 51.1 and the mutter tag 51.1. The dev machine runs GNOME Shell 51.1 on Wayland.

### 4.1 Reference: Panel Workspace Scroll (`panel-scroll@taygun86`, EGO 6523)

[Taygun86/panel-scroll](https://github.com/Taygun86/panel-scroll), about 30 lines. It connects `Main.panel`'s `scroll-event` and works out the neighbouring workspace itself.

- It acts on every discrete UP/DOWN event that reaches the panel, ignores LEFT/RIGHT and SMOOTH, and returns `EVENT_STOP` when it switches.
- It has **no rate limit**: a fast spin skips several workspaces. It has no vertical-layout or right-to-left handling.
- It has **no touchpad awareness**. It reacts to the emulated discrete events mutter creates from a touchpad scroll, so on a touchpad it **changes the volume and switches workspace together** (§4.4).
- **It is installed and enabled on the dev machine.** It and Panel Workspace Scroll would both handle the same panel scrolls. It must be disabled before testing, and the README should tell users not to run both.

Useful as a description of the behaviour. Not used as code: GNOME ships a better handler (§4.3).

### 4.2 Reference: Custom Hot Corners – Extended (EGO 4167)

[G-dH/custom-hot-corners-extended](https://github.com/G-dH/custom-hot-corners-extended). **It has no empty-desktop scroll.** It can bind wheel up/down to workspace switching on its *corner actors*, and those can be stretched along a screen edge (`hExpand` / `vExpand`). The actors are added with `Main.layoutManager.addTopChrome`, so they sit **above** windows and catch scrolls at the edges whether or not a window is there. That is an edge strip, not the "pointer over no window" behaviour asked for here.

Points still worth taking from it:
- The `scroll-event` → direction → `EVENT_STOP`/`EVENT_PROPAGATE` handling is the same pattern used here.
- Its own switching (`actions.js` `switchWorkspace`) wraps `Main.wm.actionMoveWorkspace`, the same call GNOME's handler makes, which confirms that is the right primitive.
- It touches private Shell state (`Main.wm._workspaceSwitcherPopup`, swipe-tracker internals). That is avoided here.

### 4.3 GNOME Shell already implements the switching

`Main.wm.handleWorkspaceScroll(event)` exists in [49.0](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/49.0/js/ui/windowManager.js#L1851), [50.0](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/50.0/js/ui/windowManager.js#L1846) and [51.1](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/windowManager.js#L1907). It:
- ignores SMOOTH events, and acts on UP/DOWN/LEFT/RIGHT discrete events,
- follows vertical layouts and right-to-left text,
- stops at the first and last workspace, and reaches the trailing empty workspace when workspaces are dynamic,
- rate-limits to one switch per `SCROLL_TIMEOUT_TIME` = 150 ms, in state shared by every caller.

Callers today: the Overview (`workspacesView.js`), the Activities button since GNOME 50 ([`panel.js#L262`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/panel.js#L262)), and a stage-level `Super`+scroll handler ([`windowManager.js#L869`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/windowManager.js#L869)).

**Both features call this handler.** Direction, speed, edges and the shared rate limit then match GNOME exactly, and none of it is re-implemented (R8, R10).

### 4.4 How mutter delivers one scroll, and the top-bar clash

Verified in mutter 51.1 [`meta-seat-impl.c`](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/src/backends/native/meta-seat-impl.c#L1245): every physical scroll reaches Clutter as a smooth event plus a discrete event with **the same `time_us`**, smooth first. One of the two is real, the other carries `CLUTTER_EVENT_FLAG_POINTER_EMULATED`:

| Device | Smooth | Discrete |
|---|---|---|
| Mouse wheel | emulated | **real** |
| Touchpad | **real** | emulated, one per 10 units of finger travel |

Correction to the previous spec: a **high-resolution wheel** (`value120` < 120 per detent) sends *several* emulated smooth events for each real discrete one. The discrete event shares its `time_us` with the **last** of them. The pairing still holds.

Scroll-aware top-bar items consume the **real** half and let the emulated half bubble up. On GNOME 51, volume uses a `Clutter.ScrollController`, which [skips emulated events](https://gitlab.gnome.org/GNOME/mutter/-/blob/51.1/clutter/clutter/clutter-scroll-controller.c#L122). GNOME 49 and 50 do the same in `_handleScrollEvent`. On a touchpad the emulated half is the *discrete* one, so a handler that acts on every discrete event reaching the panel switches workspace on top of the volume change. Panel-scroll@taygun86 does exactly this.

**Pair gate:** act on a discrete event only if a smooth event with the same `time_us` also reached the handler. If a child consumed the real half, only one half arrives and nothing happens. The gate is a few lines of pure logic, unit-testable without Shell. It fails closed: if the pairing ever stopped holding, the feature would stop switching, and nothing would clash.

### 4.5 Bare desktop is already reactive

- Each monitor's wallpaper is a `Meta.BackgroundActor`. All of them sit in one `Meta.BackgroundGroup` at the bottom of `global.window_group` ([`layout.js#L320`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/layout.js#L320)), the same in 49.0 and 50.0.
- `addBackgroundMenu()` sets `actor.reactive = true` on every background actor for the right-click menu ([`backgroundMenu.js#L29`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.1/js/ui/backgroundMenu.js#L29)), in all three versions. A scroll over bare desktop therefore reaches Clutter with a background actor as its target, and bubbles up through `global.window_group` to the stage.
- A scroll over a window goes to the window's client and never reaches a background actor. **"Pointer over no window" therefore needs no window hit-testing.** It falls out of where Clutter delivers the event.
- Background actors are **replaced** when the wallpaper changes (`BackgroundManager` emits `changed`) and when monitors change. A handler connected to individual background actors would have to re-attach each time. A handler on a stable ancestor that checks the target type does not.
- No background actor consumes scrolls, so both halves of every pair arrive and the pair gate (§4.4) admits them. Running the gate there is harmless, and it keeps one code path for both features.

### 4.6 What changed from the previous spec

| Previous spec | Now |
|---|---|
| Reference: timbertson/gnome-shell-scroll-workspaces | Reference: Taygun86/panel-scroll (EGO 6523), which the user named. Same behaviour and same flaws. |
| One feature, one toggle `top-scroll-toggle`, page *Top Scroll* | Two features, two toggles, page *Workspace Scroll* |
| Pair gate + `handleWorkspaceScroll` | **Kept.** Claims re-verified against mutter 51.1, with the high-resolution-wheel detail added (§4.4). |
| Module subscribes to its own toggle; three marked lines in `extension.js` | **Kept.** This is what keeps the code isolated (R9). |
| — | New: Empty Desktop Scroll (§4.5) |

---

## 5. Approaches considered

| | Approach | Verdict |
|---|---|---|
| **A** | **One module, `extension/workspacescroll.js`, holding a small shared "toggle-driven scroll hook": it watches one settings key and, while that key is on, connects one `scroll-event` handler to one actor. Each feature is an instance with its own key, actor and target filter.** The shared handler runs the target filter, then the pair gate, then calls `Main.wm.handleWorkspaceScroll`. The pair gate goes in `extension/workspacescroll-pure.js`. | **Recommended.** About 60 lines in total. One code path, so both features behave the same. Removing one feature means deleting one instance, one schema key and one Preferences group. Removing both means deleting two files and the marked lines. |
| B | Two self-contained modules, `panelscroll.js` and `desktopscroll.js`. | Rejected. Duplicates the toggle wiring, the gate use and the handler call (R10). The only gain is deleting a file instead of a few lines, when removing a single feature. |
| C | One stage-level handler that sorts every scroll by target: a panel descendant, a background actor, or neither. | Rejected. It sees every scroll in the session and must re-derive "was this consumed below me". It shares the stage with GNOME's `Super`+scroll handler, so ordering issues are possible. Harder to reason about than two narrow hooks. |

### 5.1 Hook points (approach A)

| Feature | Actor connected | Target filter |
|---|---|---|
| Panel Workspace Scroll | `Main.panel` | none: everything reaching the panel came from it |
| Empty Desktop Scroll | `global.window_group` | `global.stage.get_event_actor(event) instanceof Meta.BackgroundActor` |

The desktop hook uses only public Shell globals. It was chosen over two alternatives:
- `Main.layoutManager._backgroundGroup`: a private field.
- One handler per background actor: these must be re-attached on every wallpaper or monitor change (§4.5).

The overview, lock screen and unlock dialog have their own background actors, outside `global.window_group`, so the filter never matches them.

Handler rules, both features:
- Return `EVENT_PROPAGATE` for anything not acted on, so GNOME's stage handler and other listeners still see it.
- Never change Shell state. Only connect and disconnect handlers, by stored id.
- Connecting and disconnecting are idempotent, so repeated toggles and lock/unlock cycles never stack handlers.

---

## 6. Scope of change

| File | Change |
|---|---|
| `extension/workspacescroll.js` | **New.** Shared hook + the two feature instances. |
| `extension/workspacescroll-pure.js` | **New.** Pair gate, no Shell imports. |
| `tests/test-workspacescroll.js` | **New.** Gate unit tests, using `tests/harness.js`. |
| `extension.js` | Marked `workspaceScroll:` lines: import, construct in `enable()`, destroy in `disable()`. No other change. |
| `schemas/…gschema.xml` | Two keys (§3). |
| `prefs.js` | One marked page block, using the existing `makePage` / `makeGroup` / `addSwitchRow` helpers. Icon `input-mouse-symbolic`, which is present in the host's Adwaita theme. |
| `metadata.json` | `version` / `version-name` → 512; one clause added to `description`. |
| `README.md`, `CHANGELOG.md` | Feature section, CLI keys, note on panel-scroll@taygun86, test-list entry; 512 entry. |

`bin/packager.sh` already ships every top-level `extension/*.js` and needs no change. New files must stay directly in `extension/`, because the packager does not recurse into subfolders.

**Removal:** delete the three new files, the two schema keys, the README section, and every line marked `workspaceScroll:`. `grep -rn "workspaceScroll:\|workspacescroll\|panel-scroll-toggle\|desktop-scroll-toggle" .` must then return nothing.

---

## 7. Acceptance criteria and testing

### 7.1 Automated

- `gjs -m tests/test-workspacescroll.js`: the gate admits a wheel pair and a touchpad pair; admits the discrete of a high-resolution wheel after several smooths; rejects a lone discrete (volume-over-touchpad case); rejects a discrete whose smooth had a different `time_us`; a fresh gate rejects everything.
- Existing tests still pass: `test-migration.js`, `test-snaprestore.js`, `test-focus.js`.
- `glib-compile-schemas --strict --dry-run newworkspaceshortcut@barnix.io/schemas`
- `bin/packager.sh <scratch dir>` succeeds and the archive contains both new `extension/` files.

### 7.2 Manual, real GNOME 51 Wayland session

Prerequisites: disable `panel-scroll@taygun86`. **Log out and back in** after code changes: Wayland does not re-import changed modules on disable/enable. A wheel mouse and a touchpad.

| # | Check | Expect |
|---|---|---|
| 1 | Fresh settings | Both keys `false`; scrolling bar or desktop does nothing new |
| 2 | Turn each toggle on/off in Preferences, and via `gsettings` | Takes effect immediately; the other feature is unaffected |
| 3 | Panel: wheel over empty bar, clock, app indicators | One switch per detent |
| 4 | Panel: touchpad over empty bar | Switches, at most one per 150 ms |
| 5 | Panel: **wheel and touchpad over volume** | Volume only |
| 6 | Panel: Activities, toggle on vs off | One switch per step in both cases |
| 7 | Desktop: wheel and touchpad over bare desktop, primary and secondary monitor | Switches |
| 8 | Desktop: over a window, a maximized window, a window's shadow edge | No switch (shadow edge: record the result) |
| 9 | Desktop: after changing wallpaper, and after plugging or unplugging a monitor | Still switches |
| 10 | Desktop: right-click background menu open | Nothing |
| 11 | `Super` + scroll over desktop and over a window | One switch per step, as stock |
| 12 | Overview open | Stock behaviour |
| 13 | Lock and unlock, then scroll | One switch per step (no doubled handler) |
| 14 | Both toggles on, sweep scroll from bar to desktop | Never faster than one per 150 ms |
| 15 | `journalctl -f -o cat /usr/bin/gnome-shell` throughout | No errors from the extension |

---

## 8. Risks and limitations

| Item | Handling |
|---|---|
| A future mutter stops pairing scroll events | The gate fails closed: no switching, no clash. Caught by manual checks 3–4 and 7 on each GNOME bump. |
| A future Shell renames `handleWorkspaceScroll` | `shell-version` is pinned to 49–51, so any version bump means re-testing anyway. |
| Third-party top-bar indicators that act on a scroll but still pass it on | Would double-act. A bug in that indicator; GNOME's Activities button would double-act with it too. |
| Another extension that also switches workspaces on panel scroll, e.g. panel-scroll@taygun86 | Documented in the README: run one or the other. |
| Desktop-icons extensions (DING and similar) draw the desktop as a window | Scrolling over them is a scroll over a window, so no switch. Documented. Supporting them is out of scope. |
| Pointer over a window's shadow or another region that lets input through | May count as bare desktop. Recorded in manual check 8. Acceptable. |
| GNOME 49 / 50 not on the dev machine | API presence verified in source (§4.3, §4.5). No live test. |

## 9. Out of scope

- Wrap-around, direction inversion, modifier keys, a switcher popup, speed settings (R8).
- Smooth, finger-following touchpad animation. GNOME offers that only with `Super` held, and it is unchanged.
- Panels other than `Main.panel`: secondary-monitor bars, or panels replaced by other extensions.
- Edge or corner scroll strips in the style of CHC-E.
- Any change to Activities, Overview or `Super`+scroll behaviour.
- Detecting or disabling conflicting extensions.
