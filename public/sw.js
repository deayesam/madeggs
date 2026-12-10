/* MAD EGGS service worker: only here so phones offer "Install app". It never caches game files,
   so every update you upload to GitHub reaches players straight away. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* network only */ });
