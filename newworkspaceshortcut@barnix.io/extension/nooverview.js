// No Overview at start-up. No Shell imports, so tests can load it.
// Every touch point outside this file is marked "noOverview:".

// Module scope runs once per gnome-shell process, so it outlives lock-screen disable/enable.
const shellProcess = { startupHandled: false };

// Extensions may be enabled before or after 'startup-complete'; handle both.
// https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.2/js/ui/layout.js#L824
export class noOverview {
  // layoutManager, overview: Main's. state: injected by tests only.
  constructor(settings, layoutManager, overview, state = shellProcess) {
    this._settings = settings;
    this._layoutManager = layoutManager;
    this._overview = overview;
    this._state = state;
    this._startupId = 0;
    this._run(() => this._start());
  }

  destroy() {
    this._disconnect();
    this._settings = null;
    this._layoutManager = null;
    this._overview = null;
  }

  _start() {
    if (this._state.startupHandled) return;
    const startingUp = this._layoutManager._startingUp;
    if (startingUp === true) {
      this._startupId = this._layoutManager.connect('startup-complete',
        () => this._run(() => this._finish('startup-complete')));
    } else if (startingUp === false) {
      this._finish('late');
    } else {
      this._state.startupHandled = true;
      console.warn('noOverview: cannot tell whether GNOME is starting up; leaving the Overview alone');
    }
  }

  _finish(path) {
    this._disconnect();
    this._state.startupHandled = true;
    // visibleTarget, not visible: an Overview already closing counts as closed.
    if (!this._settings.get_boolean('no-overview-on-startup') || !this._overview.visibleTarget) return;
    // Set by every show(), never by the start-up animation: someone reopened it on purpose.
    // https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/51.2/js/ui/overview.js#L511
    if (this._overview._activationTime > 0) return;
    console.log(`noOverview: closed the Overview at start-up (${path})`);
    this._overview.hide();
  }

  // A failure is final: an unlock must never retry a half-run decision.
  _run(fn) {
    try {
      fn();
    } catch (e) {
      this._state.startupHandled = true;
      this._disconnect();
      console.error('noOverview: could not run', e);
    }
  }

  _disconnect() {
    if (!this._startupId) return;
    this._layoutManager.disconnect(this._startupId);
    this._startupId = 0;
  }
}
