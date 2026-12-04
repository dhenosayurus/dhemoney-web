const CACHE_NAME = "dhemoney-shell-v2";
const SHELL_ASSETS = [
  "./",
  "index.html",
  "transaksi.html",
  "dompet.html",
  "laporan.html",
  "setup.html",
  "404.html",
  "manifest.json",
  "assets/icon.svg",
  "css/style.css",
  "js/config.js",
  "js/categories.js",
  "js/store.js",
  "js/api.js",
  "js/receipt-scanner.js",
  "js/quick-entry.js",
  "js/dashboard.js",
  "js/transaksi.js",
  "js/dompet.js",
  "js/laporan.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Jangan pernah cache panggilan API Vercel maupun Google Apps Script
  if (url.pathname.startsWith("/api/") || url.hostname.includes("script.google.com") || url.hostname.includes("googleusercontent.com")) {
    return;
  }

  // Hanya handle aset origin lokal (app shell)
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
