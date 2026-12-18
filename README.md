# New Workspace Shortcut — GNOME Extension

Keyboard shortcuts for workspace management, window repositioning, directional focus navigation, and focused-window highlighting.

Available on [GNOME Extensions](https://extensions.gnome.org/extension/4597/new-workspace-shortcut/).

[![Available on extensions.gnome.org](img/gnome.svg)](https://extensions.gnome.org/extension/4597/new-workspace-shortcut/)

---

## Features

### Workspace shortcuts

| Action | Default shortcut |
|---|---|
| Move focused window to new workspace (right) | `Super + Control + Shift + Right` |
| Move focused window to new workspace (left) | `Super + Control + Shift + Left` |
| Create empty workspace (right) | `Control + Shift + Alt + Right` |
| Create empty workspace (left) | `Control + Shift + Alt + Left` |
| Reorder current workspace right | `Control + Alt + Right` |
| Reorder current workspace left | `Control + Alt + Left` |

Workspace shortcuts complement GNOME's built-in bindings: switch workspace (`Super + Alt + Left/Right`) and move window to adjacent workspace (`Shift + Super + Alt + Left/Right`).

The reorder shortcut can optionally trigger the Overview for visual feedback — configurable in the preferences panel.

The move-to-new-workspace shortcut has an optional toggle to maximize the window on arrival — disabled by default, configurable in the preferences panel.

---

### Window Manager

> **Disabled by default.** Enable via the preferences panel under *Window Manager*.

Repositions and resizes floating windows along the center axes of the display.

**Move to display half** (`Control + Super + Arrow`):

| Shortcut | Result |
|---|---|
| `Control + Super + Right` | Right half of display |
| `Control + Super + Left` | Left half of display |
| `Control + Super + Up` | Top half of display |
| `Control + Super + Down` | Bottom half of display |

**Move to display edge** (`Control + Super + Alt + Arrow`):

These work like GNOME's native `move-to-side-*` shortcuts, but respect the configurable window gap. GNOME's own shortcuts are left untouched, so don't bind them to the same keys: only one of the two would work.

| Shortcut | Result |
|---|---|
| `Control + Super + Alt + Right` | Right edge |
| `Control + Super + Alt + Left` | Left edge |
| `Control + Super + Alt + Up` | Top edge |
| `Control + Super + Alt + Down` | Bottom edge |

**Resize window** — up to four configurable size presets, each binding a shortcut to a target width/height (as a percentage of the monitor).

| Shortcut | Default size |
|---|---|
| `Super + Space` | 50% × 50% |
| `Super + Alt + 2` | 50% × 35% |
| `Super + Shift + Space` | 50% × 25% |
| `Super + Alt + 4` | 50% × 15% |

All window positions account for a configurable pixel gap (*Window gaps*, default 4 px) and respect the GNOME top bar via the *Top bar behaviour* setting (`Primary monitor only` / `Always` / `Never`).

---

### Highlight Focus

> **Disabled by default.** Enable via the preferences panel under *Focus Changer*, below the Focus Changer options.

Draws a temporary border around the focused window whenever focus changes, making it easy to locate the active window at a glance.

- Border color, width, and corner radius are configurable.
- The border auto-hides after a configurable delay (default 1000 ms). Auto-hide can be disabled to keep the border permanently visible.
- A manual keybinding (`Super + B` by default) re-triggers the highlight on demand.
- **Snapped, maximized and fullscreen windows are not highlighted.** These sit flush against the screen edges, where a border drawn outside the window frame falls off-screen and clips. Mutter reports a side snap as a vertical-only maximize and offers no public way to distinguish the two, so any window maximized on either axis is skipped. If a window is snapped, maximized or made fullscreen while a border is showing, the border is hidden rather than left at stale coordinates. It comes back once the window is restored to a smaller size and GNOME's restore animation has finished, unless auto-hide has removed it by then.

---

### Windows do not restore after keyboard snapping (GNOME 49–51)

On GNOME 49, 50 and 51, pressing `Super + Left` or `Super + Right` to snap a window and then `Super + Down` to restore it does **not** return the window to its previous size. Mutter commits the tile mode to the window before saving its pre-snap geometry, so the size is never recorded and the restore replays a stale value. This affects both X11 and Wayland windows, and is not caused by this extension.

Tracked upstream as [mutter#4481](https://gitlab.gnome.org/GNOME/mutter/-/issues/4481) and [mutter#4918](https://gitlab.gnome.org/GNOME/mutter/-/issues/4918).

**This extension works around it.** *Restore window size after un-snapping* (Preferences → Main → Snap restore, enabled by default) records each window's floating geometry and reapplies it when the window is un-snapped. The correction runs before the next redraw, so there is no visible jump.

The workaround is inert on every other GNOME version, and **disables itself on GNOME 52 and later** on the assumption that Mutter will have fixed the bug by then (the fix, [mutter!5449](https://gitlab.gnome.org/GNOME/mutter/-/merge_requests/5449), was still unmerged at GNOME 51.1). If you upgrade and find the problem is still present, re-enable it by editing `AFFECTED_MAJORS` at the top of `extension/snaprestore.js`.

To turn it off, use the Preferences switch or:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io/schemas/ \
  set org.gnome.shell.extensions.newworkspaceshortcut snap-restore-fix false
```

With the workaround disabled, the manual fallback is to press `Super + Up` then `Super + Down` while the window is still floating, *before* snapping it — that records the geometry through a code path the regression does not affect. Note that on a window larger than 80% of the work area this shrinks it slightly, which is deliberate GNOME behaviour.

---

### Focus Changer

> **Disabled by default.** Enable via the preferences panel under *Focus Changer*.

Moves keyboard focus between windows by geometric direction — without cycling through a list.

| Shortcut | Action |
|---|---|
| `Shift + Control + Alt + Up` | Focus window above |
| `Shift + Control + Alt + Down` | Focus window below |
| `Shift + Control + Alt + Left` | Focus window to the left |
| `Shift + Control + Alt + Right` | Focus window to the right |

Focus selection prefers the window closest along the direction of travel, using perpendicular distance as a tiebreaker. When no window exists on the current monitor in the given direction, focus moves to the nearest monitor on that side, preferring one that shares the edge. Desktops, docks and app windows hidden from the taskbar, such as desktop icons, are never focused; dialogs and tool windows are.

---

### Top Bar & Desktop

> **Disabled by default.** Four separate switches in the preferences panel under *Tweaks*.

| Feature | Key | What it does |
|---|---|---|
| Top bar scroll | `panel-scroll-toggle` | Scroll anywhere on the top bar to switch workspace. Items with their own scroll action, such as the volume icon, keep it. |
| Top bar click | `panel-click-toggle` | Click empty top-bar space to open or close the Overview. Dragging a maximized or snapped window down from the bar still works. |
| Desktop scroll | `desktop-scroll-toggle` | Scroll over the desktop where no window is open to switch workspace, on any monitor. |
| Desktop click | `desktop-click-toggle` | Click the desktop where no window is open to open the Overview. Right-click and long-press still open the background menu. |

Scrolling works with a mouse wheel and a touchpad, and follows GNOME's own direction, speed and edge rules: there is no wrap-around. Clicks work with a mouse, touchpad tap-to-click and a touchscreen tap.

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io/schemas/ \
  set org.gnome.shell.extensions.newworkspaceshortcut panel-click-toggle true
```

Turn off other extensions that act on top-bar scrolls or clicks, such as [Panel Workspace Scroll](https://extensions.gnome.org/extension/6523/panel-workspace-scroll/), or both will act. Desktop-icon extensions such as Desktop Icons NG draw the desktop as a window, so the desktop features do not work over them.

---

### No Overview at start-up

> **Disabled by default.** Enable via the preferences panel under *Tweaks → Start-up*.

GNOME opens the Overview every time you log in. With this switch on, the session starts on the desktop instead. The change takes effect at the next login.

GNOME enables extensions while its start-up animation is still playing, so an extension can start either before or after start-up has finished. This one works in both cases. If it starts first, it closes the Overview when start-up finishes. If it starts after, it closes the Overview straight away. Either way the start-up animation still plays, so the Overview shows for a moment before it closes.

It acts once per login. After that it never closes the Overview, including after you unlock the screen, turn the extension off and on, or flip the switch. If GNOME starts the extension late and you have already reopened the Overview yourself, it leaves it open. Each time it closes the Overview it writes one line to the journal, `noOverview: closed the Overview at start-up`, followed by `(startup-complete)` or `(late)` for the case that ran.

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io/schemas/ \
  set org.gnome.shell.extensions.newworkspaceshortcut no-overview-on-startup true
```

It is safe to run alongside other extensions that do the same, such as [No overview at start-up](https://github.com/fthx/no-overview) or Just Perfection's *Startup status* setting: whichever closes the Overview first, the other does nothing. One is enough, though.

---

## Configuration

All shortcuts and feature settings are configurable via the preferences panel (`gnome-extensions prefs newworkspaceshortcut@barnix.io`).

Click any shortcut row to open a capture dialog, then press the desired key combination. Press `Escape` or `Backspace` to cancel.

### Programmatic configuration

Settings are stored in GSettings under `org.gnome.shell.extensions.newworkspaceshortcut`. To set a value from the command line, include the schema directory:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io/schemas/ \
  set org.gnome.shell.extensions.newworkspaceshortcut top-bar-pref 'primary'
```

Available values for `top-bar-pref`: `primary` (default), `always`, `never`.

---

## Installation

### GNOME Extensions website

Install directly from [extensions.gnome.org](https://extensions.gnome.org/extension/4597/new-workspace-shortcut/).

### Manual installation

```bash
git clone git@github.com:barnscott/newworkspaceshortcut-barnix.io.git
ln -s $PWD/newworkspaceshortcut-barnix.io/newworkspaceshortcut@barnix.io \
  ~/.local/share/gnome-shell/extensions/newworkspaceshortcut@barnix.io
glib-compile-schemas newworkspaceshortcut-barnix.io/newworkspaceshortcut@barnix.io/schemas/
gnome-extensions enable newworkspaceshortcut@barnix.io
```

On Wayland, log out and back in after installation if keybindings are not registered.

---

## Contributing

Before submitting a PR:

- Update `CHANGELOG.md` with a summary of the changes.
- Update `metadata.json` to reflect the supported GNOME versions, and bump its `version` and `version-name` together (the packager refuses a mismatch).
- Recompile the schema if you changed it: `glib-compile-schemas newworkspaceshortcut@barnix.io/schemas/`. The output is gitignored and must not be committed.
- Run the tests in `tests/` with `gjs -m tests/<name>.js`: `test-migration.js`, `test-snaprestore.js`, `test-focus.js`, `test-bardesktop.js` and `test-nooverview.js`. They need no running session and never touch your real settings.
- Build the upload archive with `bin/packager.sh` (see [Packaging a release](#packaging-a-release)).

### Build and debugging

```bash
# Nested Wayland session for live testing
dbus-run-session -- gnome-shell --nested --wayland

# Tail shell logs
journalctl -f -o cat /usr/bin/gnome-shell

# Reload the extension
gnome-extensions disable newworkspaceshortcut@barnix.io
gnome-extensions enable newworkspaceshortcut@barnix.io
```

On Wayland, `disable`/`enable` reloads settings but not changed code — log out and back in to pick up edits.

### Packaging a release

`bin/packager.sh` builds the upload archive for [extensions.gnome.org](https://extensions.gnome.org) (EGO).

```bash
# Writes ~/Downloads/newworkspaceshortcut@barnix.io/newworkspaceshortcut<version>.zip
bin/packager.sh

# Or choose your own destination
bin/packager.sh /path/to/output
```

The archive is named from the `version` field in `metadata.json`, so bump that first, and keep `version-name` (shown in Preferences → About) in step with it.

**What ships:** `metadata.json` and `extension.js` at the archive root, plus `prefs.js`, `stylesheet.css` if present, every `extension/*.js`, and every `schemas/*.gschema.xml`.

**What does not ship:** `schemas/gschemas.compiled`, and repo furniture such as `README.md`, `CHANGELOG.md`, `bin/` and `img/`. EGO's review guidelines require the schema **source** (`.gschema.xml`) to be in the archive — it is the compiled artifact that must be left out, since EGO regenerates it on install and reviewers reject unnecessary build output.

Before building, the script fails on anything EGO would reject at review:

| Check | Fails when |
|---|---|
| `metadata.json` | no `version` integer, a missing or mismatched `version-name`, or an empty `shell-version` array |
| Schema | no `.gschema.xml` present, or it does not survive `glib-compile-schemas --strict` |
| JavaScript | any `.js` file has a syntax error (skipped if `node` is not installed) |
| Required files | `metadata.json` or `extension.js` is missing |

After building, it re-opens the archive and asserts that `metadata.json` and `extension.js` are at the root, a `.gschema.xml` is present, and no `gschemas.compiled`, dotfile, or editor leftover (`*.orig`, `*.bak`, `*~`, `*.swp`) crept in. The archive is built and checked in a temporary folder and only then moved into place, so a rejected or failed build never reaches the destination and an earlier archive is kept. It warns without stopping if the extension has uncommitted changes, or if it is overwriting an existing archive for the same version.

Files under `extension/` are enumerated explicitly rather than recursed, so a stray file left in that directory is never packaged.

See `CHANGELOG.md` for version history and supported GNOME versions.
