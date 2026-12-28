// Install and offline support: registers the service worker, holds
// the browser's install prompt until the wearer asks for it, and
// surfaces updates instead of letting a long-lived installed copy
// drift. Dismissing the install offer snoozes it for a month; an
// update is never forced — applying it reloads only on request.
export const installDismissedKey = 'sillage-install-dismissed-v1';
const SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;
const UPDATE_CHECK_MS = 60 * 60 * 1000;

export const isStandalone = (win = globalThis) => {
  try {
    return (
      win.matchMedia?.('(display-mode: standalone)').matches === true ||
      win.navigator?.standalone === true
    );
  } catch {
    return win?.navigator?.standalone === true;
  }
};

export function installSnoozed(storage, now = Date.now()) {
  try {
    const dismissedAt = Number(storage?.getItem(installDismissedKey));
    return Number.isFinite(dismissedAt) && dismissedAt > 0 && now - dismissedAt < SNOOZE_MS;
  } catch { return false; }
}
export function snoozeInstall(storage, now = Date.now()) {
  try { storage?.setItem(installDismissedKey, String(now)); } catch { /* visit-only */ }
}

export class OfflineSupport {
  constructor(onStatus = () => {}, env = {}) {
    this.onStatus = onStatus;
    this.window = env.window ?? globalThis.window;
    this.navigator = env.navigator ?? globalThis.navigator;
    this.location = env.location ?? globalThis.location;
    this.storage = env.storage ?? globalThis.localStorage;
    this.isSecureContext = env.isSecureContext ?? globalThis.isSecureContext;
    this.now = env.now ?? Date.now;
    this.setTimeout = env.setTimeout ?? globalThis.setTimeout;
    this.prompt = null;
    this.registration = null;
    this.updating = false;
    this.ready = false;
    this.lastUpdateCheck = 0;
    this.status = {
      message: 'Preparing offline access…',
      installable: false,
      installed: isStandalone({ matchMedia: this.window?.matchMedia?.bind(this.window), navigator: this.navigator }),
      update: false,
    };
  }
  update(values) { Object.assign(this.status, values); this.onStatus({ ...this.status }); }
  watchWaiting() {
    // A waiting worker beside a controlling one is an update ready
    // to apply; on first install there is no controller yet.
    if (this.registration?.waiting && this.navigator.serviceWorker.controller) {
      this.update({ update: true });
    }
  }
  async checkForUpdate() {
    if (!this.registration || this.now() - this.lastUpdateCheck < UPDATE_CHECK_MS) return;
    this.lastUpdateCheck = this.now();
    try { await this.registration.update(); } catch { /* offline: next check retries */ }
    this.watchWaiting();
  }
  async start() {
    if (!this.isSecureContext || !this.navigator?.serviceWorker) {
      this.update({ message: 'Offline installation is available when you open Sillage over HTTPS.' });
      return;
    }
    this.window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      this.prompt = event;
      if (!this.status.installed && !installSnoozed(this.storage, this.now())) {
        this.update({ installable: true });
      }
    });
    this.window.addEventListener('appinstalled', () => {
      this.prompt = null;
      try { this.storage?.removeItem(installDismissedKey); } catch { /* already clear */ }
      this.update({ installable: false, installed: true, message: 'Sillage is installed. Your offline copy stays on this device.' });
    });
    // Installed copies stay open for weeks: look for a new version
    // when the app comes back to the foreground or reconnects.
    this.window.addEventListener('online', () => this.checkForUpdate());
    this.window.document?.addEventListener?.('visibilitychange', () => {
      if (this.window.document.visibilityState === 'visible') this.checkForUpdate();
    });
    this.navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (this.updating) this.location.reload();
    });
    try {
      this.registration = await this.navigator.serviceWorker.register('./sw.js', { type: 'module', updateViaCache: 'none' });
      this.lastUpdateCheck = this.now();
      this.watchWaiting();
      const watchWorker = worker => worker?.addEventListener('statechange', () => {
        this.watchWaiting();
        if (worker.state === 'redundant') {
          this.update({ message: this.ready
            ? 'An update could not be prepared. Sillage keeps working as it is; try again later.'
            : 'The offline copy could not be prepared. Keep using Sillage online and try again later.' });
        }
      });
      watchWorker(this.registration.installing);
      this.registration.addEventListener('updatefound', () => watchWorker(this.registration.installing));
      let timer;
      try {
        await Promise.race([
          this.navigator.serviceWorker.ready,
          new Promise((resolve, reject) => {
            timer = this.setTimeout(() => reject(Error('Offline preparation timed out')), 30000);
          }),
        ]);
      } finally { clearTimeout(timer); }
      this.ready = true;
      this.update({ message: this.status.installed
        ? 'Installed and ready for offline use. Viewed bottle images are saved as you browse.'
        : 'Ready for offline use. Viewed bottle images are saved as you browse.' });
    } catch {
      this.update({ message: 'The offline copy could not be prepared. Keep using Sillage online and try again later.' });
    }
  }
  async install() {
    if (!this.prompt) return 'unavailable';
    const prompt = this.prompt;
    this.prompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice?.outcome === 'accepted') {
      this.update({ installable: false, message: 'Installing Sillage…' });
      return 'accepted';
    }
    snoozeInstall(this.storage, this.now());
    this.update({ installable: false });
    return 'dismissed';
  }
  dismissInstall() {
    snoozeInstall(this.storage, this.now());
    this.update({ installable: false });
  }
  applyUpdate() {
    if (!this.registration?.waiting || this.updating) return;
    this.updating = true;
    this.registration.waiting.postMessage({ type: 'APPLY_UPDATE' });
    // controllerchange normally reloads; if it never arrives the
    // wearer still lands on the new version rather than a dead button.
    this.setTimeout(() => { if (this.updating) this.location.reload(); }, 4000);
  }
}
