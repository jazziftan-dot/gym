// PWA: Service Worker, Updates, Installationsstatus

import { showToast } from './ui.js';

/** Läuft die App als installierte App (Home-Bildschirm)? */
export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

/** iPhone/iPad, aber im normalen Safari-Tab statt als installierte App */
export function isIOSBrowserTab() {
  return 'standalone' in navigator && navigator.standalone === false && navigator.maxTouchPoints > 0;
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  // Nur neu laden, wenn der Nutzer das Update bestätigt hat
  let reloadOnControllerChange = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!reloadOnControllerChange) return;
    reloadOnControllerChange = false;
    window.location.reload();
  });

  const offerUpdate = (worker) => {
    showToast('Neue Version verfügbar.', {
      actionLabel: 'Aktualisieren',
      duration: 0,
      onAction: () => {
        reloadOnControllerChange = true;
        worker.postMessage({ type: 'SKIP_WAITING' });
      },
    });
  };

  navigator.serviceWorker
    .register('sw.js')
    .then((registration) => {
      const watchInstalling = (worker) => {
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            offerUpdate(worker);
          }
        });
      };
      if (registration.waiting && navigator.serviceWorker.controller) {
        offerUpdate(registration.waiting);
      }
      // Ein Update kann schon laufen, bevor dieser Code dran ist (Safari prüft beim Start selbst)
      watchInstalling(registration.installing);
      registration.addEventListener('updatefound', () => watchInstalling(registration.installing));
      // Beim Zurückkehren in die App nach Updates suchen
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    })
    .catch((err) => console.warn('Service Worker konnte nicht registriert werden:', err));
}

/** Version aus dem aktiven Service Worker (sw.js → VERSION) */
export function getAppVersion() {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 3000);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data);
    };
    controller.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
  });
}

/** Browser bitten, die Daten nicht automatisch zu löschen (nur in der installierten App) */
export function requestPersistentStorage() {
  if (isStandalone()) navigator.storage?.persist?.().catch(() => {});
}
