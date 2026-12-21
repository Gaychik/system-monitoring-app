/* Service Worker: кэширует только статику и страницу offline.
   API, заявки, загруженные медиа и HTML-страницы пользователя не кэшируются. */

const CACHE_PREFIX = "academy-support-static-";
const CACHE_NAME = `${CACHE_PREFIX}v4`;
const OFFLINE_URL = "/offline";
const PRECACHE = [
  "/offline",
  "/manifest.json",
  "/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

async function cacheUrl(cache, url) {
  try {
    const request = new Request(url, { cache: "reload" });
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return null;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(PRECACHE.map((url) => cacheUrl(cache, url)));

      // Страница offline сгенерирована Next.js и ссылается на хэшированные
      // JS/CSS-чанки. Кладём их в кэш заранее, чтобы офлайн-экран выглядел
      // корректно даже без предварительного открытия.
      const offline = await cacheUrl(cache, OFFLINE_URL);
      if (offline) {
        try {
          const html = await offline.clone().text();
          const assetUrls = new Set();
          const regex = /(?:src|href)="(\/_next\/static\/[^"]+)"/g;
          for (const match of html.matchAll(regex)) {
            assetUrls.add(match[1].replaceAll("&amp;", "&"));
          }
          await Promise.all(Array.from(assetUrls).map((url) => cacheUrl(cache, url)));
        } catch {
          // Не критично: базовая страница offline уже в кэше.
        }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.json" ||
    pathname === "/icon.svg"
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/uploads/") ||
    url.pathname === "/sw.js"
  ) {
    return;
  }

  // Навигация: всегда сеть. При отсутствии сети показываем единый offline-экран.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const offline = await cache.match(OFFLINE_URL);
          return (
            offline ||
            new Response("Нет подключения к сети", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        }
      })(),
    );
    return;
  }

  // RSC-запросы Next.js не кэшируем: они содержат персональные данные страниц.
  if (
    request.headers.get("RSC") === "1" ||
    request.headers.has("Next-Router-State-Tree")
  ) {
    return;
  }

  if (!isStaticAsset(url.pathname)) return;

  // Статика: cache-first с дозаполнением кэша.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && response.type === "basic" && response.status === 200) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return new Response("", { status: 504, statusText: "Offline" });
      }
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") {
    void self.skipWaiting();
  }
});
