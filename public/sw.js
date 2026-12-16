/* 莉莉兰 · 梦幻儿童乐园 — Service Worker
 * 支持 GitHub Pages 子路径部署（如 /lilyland-playground/）。
 * 策略：
 *   - 页面导航：网络优先，离线回退到缓存的 App Shell（保证在线时能拿到新版本）。
 *   - 静态资源：缓存优先 + 后台静默更新（stale-while-revalidate）。
 *   - 所有资源均为本地文件（无外部依赖），首次完整访问后即可离线游玩。
 */

const CACHE_NAME = 'lilyland-playground-v1';
const CACHE_PREFIX = 'lilyland-playground-';

// 相对 Service Worker 所在目录（即站点 base 路径）解析
const abs = (p) => new URL(p, self.location).href;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(
        ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'].map(abs)
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 不拦截 Service Worker 自身
  if (url.pathname === new URL('./sw.js', self.location).pathname) return;

  // 页面导航：网络优先，离线回退到缓存的首页
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() =>
          caches.match(abs('./')).then((cached) => cached || caches.match(req)).then((cached) => cached || Response.error())
        )
    );
    return;
  }

  // 静态资源：缓存优先 + 后台静默更新
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        fetch(req)
          .then((res) => {
            if (res.ok) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
            }
          })
          .catch(() => undefined);
        return cached;
      }
      return fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => {
          // 音频等资源网络失败时返回空响应，避免控制台报错
          if (req.destination === 'audio') {
            return new Response('', { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
          }
          return Response.error();
        });
    })
  );
});
