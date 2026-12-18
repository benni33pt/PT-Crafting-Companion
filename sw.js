/* PlayTogether Companion — Minimal Pass-Through Service Worker
 * Enables native 1-tap PWA install (beforeinstallprompt) on Android/Chromium
 * without intercepting or stale-caching HTML/CSS/JS updates from GitHub Pages.
 */
self.addEventListener("install", () => {
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
    // Pass-through to browser network stack (always fresh)
});
