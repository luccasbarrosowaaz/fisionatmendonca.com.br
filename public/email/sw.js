/* Nat Mail: service worker (notificações e abertura rápida) */
const CACHE = 'nat-mail-v1';
const ESSENCIAIS = ['/email/offline.html', '/email/icon-192.png', '/email/marca-branca.png', '/img/simbolo.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ESSENCIAIS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  // Páginas: rede primeiro, com página offline de reserva.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/email/offline.html')));
    return;
  }
  // Arquivos do webmail (o endereço muda a cada versão): cache primeiro.
  if (url.pathname.startsWith('/email/')) {
    e.respondWith(
      caches.match(req).then(
        (r) =>
          r ||
          fetch(req).then((resp) => {
            if (resp.ok) {
              const copia = resp.clone();
              caches.open(CACHE).then((c) => c.put(req, copia));
            }
            return resp;
          }),
      ),
    );
  }
});

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch (_) {
    d = { titulo: 'Nat Mail', corpo: e.data ? e.data.text() : '' };
  }
  const tarefas = [
    self.registration.showNotification(d.titulo || 'Novo e-mail', {
      body: d.corpo || '',
      icon: '/email/icon-192.png',
      badge: '/email/badge-96.png',
      tag: d.tag || undefined,
      data: { url: d.url || '/email' },
    }),
    self.clients.matchAll({ type: 'window' }).then((cs) => cs.forEach((c) => c.postMessage({ tipo: 'novo' }))),
  ];
  if (typeof d.badge === 'number' && self.navigator && 'setAppBadge' in self.navigator) {
    tarefas.push(d.badge > 0 ? self.navigator.setAppBadge(d.badge).catch(() => {}) : self.navigator.clearAppBadge().catch(() => {}));
  }
  e.waitUntil(Promise.all(tarefas));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/email';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      const aberto = cs.find((c) => new URL(c.url).pathname.startsWith('/email'));
      if (aberto) {
        aberto.postMessage({ tipo: 'abrir', url });
        return aberto.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
