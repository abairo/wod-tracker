import { ref } from 'vue';

export function connectPwa() {
  const offlineReady = ref(false);
  const updateReady = ref(false);
  const failed = ref(false);
  let registration: ServiceWorkerRegistration | undefined;

  function refresh() {
    offlineReady.value = Boolean(navigator.serviceWorker.controller && registration?.active);
    updateReady.value = Boolean(registration?.waiting && navigator.serviceWorker.controller);
  }

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', refresh);
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').then((worker) => {
      registration = worker;
      const watchInstallation = () => {
        worker.installing?.addEventListener('statechange', refresh);
      };
      worker.addEventListener('updatefound', watchInstallation);
      watchInstallation();
      refresh();
    }).catch(() => { failed.value = true; });
  }

  async function apply(): Promise<boolean> {
    const waiting = registration?.waiting;
    if (!waiting) return false;
    // Only the tab that requested the update reloads.
    return new Promise((resolve) => {
      const controllerChanged = () => {
        if (navigator.serviceWorker.controller !== waiting) return;
        cleanup();
        location.reload();
        resolve(true);
      };
      const deadline = window.setTimeout(() => {
        cleanup();
        resolve(false);
      }, 10_000);
      const cleanup = () => {
        window.clearTimeout(deadline);
        navigator.serviceWorker.removeEventListener('controllerchange', controllerChanged);
      };
      navigator.serviceWorker.addEventListener('controllerchange', controllerChanged);
      try {
        waiting.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        cleanup();
        resolve(false);
      }
    });
  }

  return { offlineReady, updateReady, failed, apply };
}
