// Service Worker for Shosha Enterprise Task Management (Web Push & Desktop Notifications + PWA)
const CACHE_NAME = 'shosha-tasks-enterprise-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Handle standard Web Push API events (VAPID push payloads)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'إدارة مهام شوشة',
    body: 'لديك إشعار جديد في مساحة العمل',
    url: '/',
    tag: 'shosha-push',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || parsed.message || payload.body,
        url: parsed.url || '/',
        boardId: parsed.boardId,
        cardId: parsed.cardId,
        tag: parsed.tag || `shosha-${Date.now()}`,
      };
    } catch {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      dir: 'rtl',
      lang: 'ar',
      tag: payload.tag,
      renotify: true,
      data: {
        url: payload.url,
        boardId: payload.boardId,
        cardId: payload.cardId,
      },
    })
  );
});

// Handle real-time desktop notification messages bridged from the active client or background sync
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'SHOW_SHOSHA_PUSH_NOTIFICATION') return;

  const title = data.title || 'إدارة مهام شوشة';
  const options = {
    body: data.body || '',
    dir: 'rtl',
    lang: 'ar',
    tag: data.tag || `shosha-${Date.now()}`,
    renotify: true,
    data: {
      url: data.url || '/',
      boardId: data.boardId,
      cardId: data.cardId,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Clicking the desktop notification focuses the app window and opens the exact task directly
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'SHOSHA_OPEN_TASK_FROM_NOTIFICATION',
            boardId: notifData.boardId,
            cardId: notifData.cardId,
            url: targetUrl,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
