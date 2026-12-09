// Service worker do Mesa de Ouro: baixa o jogo inteiro na 1ª visita e deixa jogar offline.
// Página: rede primeiro (pega atualizações), cache se estiver offline.
// Arquivos do jogo (JS/CSS com hash, sons, fontes, ícones): cache primeiro.
const CACHE = 'mesa-de-ouro-v2';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  // baixa o jogo inteiro (lista gerada no build) para funcionar offline já depois da 1ª visita
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      await c.addAll(CORE);
      try {
        const list = await (await fetch('./precache.json', { cache: 'no-store' })).json();
        await c.addAll(list.files.filter((f) => !CORE.includes(f)));
      } catch { /* sem lista (modo dev): cacheia sob demanda */ }
    }).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return res; })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))),
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
