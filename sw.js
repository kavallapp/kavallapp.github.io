const CACHE_NAME = "kavall-pwa-v4";
const APP_SHELL = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Kavall",
    body: "Nouvel événement dans votre partie.",
    tag: "kavall-event",
    url: "/",
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icons/icon.svg",
        badge: "/icons/icon.svg",
        vibrate: [180, 70, 180],
        tag: payload.tag || "kavall-event",
        renotify: true,
        data: { url: payload.url || "/" },
      }),
      // Réveille les fenêtres ouvertes : resynchronisation immédiate de la partie
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((clients) => {
          clients.forEach((c) => c.postMessage({ type: "kavall-refresh" }));
        }),
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Ne jamais mettre en cache les appels API temps réel ou Supabase
  if (
    url.hostname.includes("supabase.co") ||
    url.hostname.includes("data.geopf.fr") ||
    url.hostname.includes("open-meteo.com") ||
    url.hostname.includes("nominatim.openstreetmap.org")
  ) {
    return;
  }

  // Network-first strict (no-cache) pour les navigations HTML afin d'éviter toute version figée
  if (url.origin === self.location.origin) {
    const isHtmlNav =
      request.mode === "navigate" ||
      url.pathname === "/" ||
      url.pathname.endsWith(".html");

    event.respondWith(
      fetch(isHtmlNav ? new Request(request, { cache: "no-cache" }) : request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/index.html")))
    );
  }
});
