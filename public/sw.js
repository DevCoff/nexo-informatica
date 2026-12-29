'use strict';

// Service Worker da Nexo Informática — cache restrito exclusivamente a ativos públicos estáticos.
// Nunca armazena endpoints PHP, dados autenticados, preços, estoques, checkout ou sessões.
const CACHE_PREFIXO = 'nexo-static-';
const CACHE_ATUAL = 'nexo-static-v6';

const PRECACHE = [
  'offline.html',
  'estilo.css',
  'js/comum/formato.js',
  'js/comum/http.js',
  'js/comum/formulario.js',
  'js/catalogo/vitrine.js',
  'js/catalogo/detalhe.js',
  'js/catalogo/carrinho.js',
  'loja.js',
  'js/institucional.js',
  'js/contato.js',
  'js/conta/sessao.js',
  'js/conta/autenticacao.js',
  'js/conta/perfil.js',
  'js/conta/seguranca.js',
  'js/conta/index.js',
  'js/pedidos/api.js',
  'js/pedidos/enderecos.js',
  'js/pedidos/checkout.js',
  'js/pedidos/historico.js',
  'js/pedidos/index.js',
  'js/admin/estado.js',
  'js/admin/api.js',
  'js/admin/painel.js',
  'js/admin/produtos.js',
  'js/admin/pedidos.js',
  'js/admin/clientes.js',
  'js/admin/atendimento.js',
  'js/admin/index.js',
  'js/pwa.js',
  'manifest.webmanifest',
  'img/icon-192.png',
  'img/icon-512.png',
  'img/icon-512-maskable.png',
  'img/apple-touch-icon.png',
  'img/cabo.svg',
  'img/case.svg',
  'img/chip.svg',
  'img/cooler.svg',
  'img/fone.svg',
  'img/hub.svg',
  'img/monitor.svg',
  'img/mouse.svg',
  'img/note.svg',
  'img/pad.svg',
  'img/pc.svg',
  'img/printer.svg',
  'img/ram.svg',
  'img/router.svg',
  'img/ssd.svg',
  'img/teclado.svg',
];

const ATIVOS_ESTATICOS = new Set(PRECACHE.map(p => '/' + p));

function ehAtivoPublicoPermitido(url) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.endsWith('.php') || url.pathname === '/produtos.json') return false;
  return ATIVOS_ESTATICOS.has(url.pathname);
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_ATUAL).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(chaves =>
      Promise.all(
        chaves
          .filter(nome => nome.startsWith(CACHE_PREFIXO) && nome !== CACHE_ATUAL)
          .map(nome => caches.delete(nome))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.tipo === 'ATUALIZAR_SW') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Bloqueio explícito: nunca interceptar endpoints PHP, catálogo JSON ou pings de conectividade
  if (url.pathname.endsWith('.php') || url.pathname === '/produtos.json' || url.searchParams.has('ping')) return;

  // Navegações HTML: sempre rede (preserva deploy atualizado e evita cache de HTML); fallback offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/offline.html'))
    );
    return;
  }

  // Somente ativos estáticos públicos da allowlist entram em Cache Storage
  if (!ehAtivoPublicoPermitido(url)) return;

  const ehMidia = url.pathname.startsWith('/img/');
  if (ehMidia) {
    // Imagens e ícones próprios: cache com revalidação em segundo plano
    event.respondWith(
      caches.open(CACHE_ATUAL).then(cache =>
        cache.match(url.pathname).then(emCache => {
          const rede = fetch(request).then(resp => {
            if (resp && resp.ok && resp.type === 'basic') {
              cache.put(url.pathname, resp.clone());
            }
            return resp;
          }).catch(() => emCache);
          return emCache || rede;
        })
      )
    );
    return;
  }

  // CSS, JS e manifesto: rede primeiro para refletir novos deploys imediatamente, fallback em cache offline
  event.respondWith(
    fetch(request).then(resp => {
      if (resp && resp.ok && resp.type === 'basic') {
        const copia = resp.clone();
        caches.open(CACHE_ATUAL).then(cache => cache.put(url.pathname, copia));
      }
      return resp;
    }).catch(() => caches.match(url.pathname))
  );
});
