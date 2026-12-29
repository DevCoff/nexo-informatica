// Testes automatizados de PWA, Service Worker, cache seguro, offline, troca de conta,
// desempenho básico (CLS/lazy), responsividade (6 resoluções + paisagem), WebKit e versão portátil.
// Execução: BASE_URL=http://127.0.0.1:8080 node testes/pwa.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let chromium, webkit;
try {
  ({ chromium, webkit } = require('playwright'));
} catch {
  ({ chromium, webkit } = require('playwright-core'));
}

const base = (process.env.BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');

function lerDimensoesPng(buf) {
  assert.equal(buf[0], 0x89);
  assert.equal(buf[1], 0x50);
  assert.equal(buf[2], 0x4e);
  assert.equal(buf[3], 0x47);
  return { largura: buf.readUInt32BE(16), altura: buf.readUInt32BE(20) };
}

// 1. Manifesto, cabeçalhos do Service Worker e ícones PNG
const resMan = await fetch(base + '/manifest.webmanifest');
assert.equal(resMan.status, 200, 'manifest.webmanifest deveria retornar 200');
const manifesto = await resMan.json();
assert.equal(manifesto.name, 'Nexo Informática');
assert.equal(manifesto.short_name, 'Nexo');
assert.equal(manifesto.display, 'standalone');
assert.equal(manifesto.theme_color, '#102338');
assert.equal(manifesto.background_color, '#102338');
assert.ok(manifesto.start_url && manifesto.scope && manifesto.id, 'Campos obrigatórios do manifesto ausentes');

const esperadoIcones = [
  ['img/icon-192.png', 192],
  ['img/icon-512.png', 512],
  ['img/icon-512-maskable.png', 512],
  ['img/apple-touch-icon.png', 180],
];
for (const [arq, dim] of esperadoIcones) {
  const r = await fetch(base + '/' + arq);
  assert.equal(r.status, 200, `${arq} deveria retornar 200`);
  assert.ok((r.headers.get('content-type') || '').includes('image/png'), `${arq} deve ser image/png`);
  const { largura, altura } = lerDimensoesPng(Buffer.from(await r.arrayBuffer()));
  assert.equal(largura, dim, `Largura inesperada em ${arq}`);
  assert.equal(altura, dim, `Altura inesperada em ${arq}`);
}
const resSw = await fetch(base + '/sw.js');
assert.equal(resSw.status, 200, 'sw.js deveria retornar 200');
console.log('1. Manifesto, ícones PNG (192/512/maskable/180) e sw.js OK');

const launchOpts = process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL, headless: true } : { headless: true };
const browser = await chromium.launch(launchOpts);
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));

  // 2. Registro, ativação e atualização do Service Worker + CLS / lazy loading
  await page.addInitScript(() => {
    window.__cls = 0;
    try {
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          if (!e.hadRecentInput) window.__cls += e.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {}
  });

  await page.goto(base + '/#inicio', { waitUntil: 'networkidle' });
  await page.waitForSelector('.card');

  const swInfo = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
    return { ativo: Boolean(reg.active), script: reg.active?.scriptURL || '' };
  });
  assert.ok(swInfo.ativo && swInfo.script.endsWith('/sw.js'), 'Service worker não ativou corretamente');

  const perf = await page.evaluate(() => {
    const lazyCards = document.querySelectorAll('.card img[loading="lazy"][width][height]').length;
    return { cls: Number(window.__cls.toFixed(4)), lazyCards };
  });
  assert.ok(perf.lazyCards >= 8, 'Imagens dos cards devem ter loading="lazy" e dimensões explícitas');
  assert.ok(perf.cls <= 0.1, `CLS acima do esperado: ${perf.cls}`);
  console.log(`2. Service worker ativo/atualizável + desempenho (CLS=${perf.cls}, lazyCards=${perf.lazyCards}) OK`);

  // 3. Fluxo autenticado + auditoria de Cache Storage (nenhum dado privado ou endpoint PHP)
  const sufixo = Date.now();
  const emailA = `pwa.a.${sufixo}@exemplo.invalid`;
  const emailB = `pwa.b.${sufixo}@exemplo.invalid`;
  const senha = 'SenhaPwaTesteNexo!2026';

  await page.goto(base + '/#conta');
  await page.click('#tab-cadastro');
  await page.fill('#cad-nome', 'Conta PWA Alfa');
  await page.fill('#cad-email', emailA);
  await page.fill('#cad-senha', senha);
  await page.fill('#cad-confirmacao', senha);
  await Promise.all([
    page.waitForResponse(r => r.url().includes('conta.php') && r.status() === 201),
    page.click('#cad-enviar')
  ]);
  await page.waitForSelector('[data-end-novo]');
  await page.click('[data-end-novo]');
  await page.fill('#conta-end-rotulo', 'Casa Alfa Exclusiva');
  await page.fill('#conta-end-cep', '90010-000');
  await page.fill('#conta-end-logradouro', 'Rua Sigilosa Alfa');
  await page.fill('#conta-end-numero', '77');
  await page.fill('#conta-end-bairro', 'Centro');
  await page.fill('#conta-end-cidade', 'Porto Alegre');
  await Promise.all([
    page.waitForResponse(r => r.url().includes('enderecos.php') && r.status() === 201),
    page.click('[data-end-salvar]')
  ]);
  await page.waitForSelector('.end-card');

  await page.goto(base + '/#catalogo');
  await page.waitForSelector('[data-add="2"]');
  await page.click('[data-fav="2"]');
  await page.click('[data-add="2"]');

  // Navega pelas rotas autenticadas antes da auditoria de cache
  await page.goto(base + '/#pedidos');
  await page.waitForSelector('h1:has-text("Meus pedidos")');
  await page.goto(base + '/#revisao');
  await page.waitForSelector('#chk-finalizar');

  const cacheAudit = await page.evaluate(async () => {
    const nomes = await caches.keys();
    const urls = [];
    for (const nome of nomes) {
      const c = await caches.open(nome);
      for (const req of await c.keys()) urls.push(new URL(req.url).pathname);
    }
    return { nomes, urls };
  });
  assert.ok(cacheAudit.nomes.some(n => n.startsWith('nexo-static-')), 'Cache estático da Nexo não encontrado');
  for (const u of cacheAudit.urls) {
    assert.ok(!u.endsWith('.php'), `Endpoint PHP não pode existir em Cache Storage: ${u}`);
    assert.notEqual(u, '/produtos.json', 'produtos.json não deve ficar em Cache Storage');
  }
  console.log(`3. Auditoria de Cache Storage OK (${cacheAudit.urls.length} ativos estáticos públicos, 0 endpoints PHP)`);

  // 4. Checkout sem conexão: bloqueia falsa confirmação, preserva carrinho e NÃO reenvia ao reconectar
  let postOfflineTentado = 0;
  page.on('request', req => {
    if (req.url().includes('pedidos.php') && req.method() === 'POST') postOfflineTentado++;
  });
  await page.check('#chk-confirmar');
  await ctx.setOffline(true);
  await page.click('#chk-finalizar');
  await page.waitForSelector('#chk-status.status-aviso');
  assert.equal((await page.textContent('#itens')).trim(), '1', 'Carrinho deve permanecer preservado offline');
  assert.equal(postOfflineTentado, 0, 'Checkout offline não deve disparar envio falso');

  // 5. Navegação offline -> exibe offline.html com identidade Nexo e botão Tentar novamente
  await page.goto(base + '/');
  await page.waitForSelector('h1:has-text("Sem conexão com a internet")');
  await page.click('#tentar');
  await page.waitForSelector('#st:has-text("Ainda sem conexão")');

  // Reconexão -> offline.html detecta recuperação real da rede e recarrega a loja sem reenviar pedido
  await ctx.setOffline(false);
  await page.waitForSelector('.card', { timeout: 15000 });
  await page.goto(base + '/#carrinho');
  await page.waitForSelector('.total');
  assert.equal((await page.textContent('#itens')).trim(), '1', 'Carrinho deve persistir após reconexão');
  assert.equal(postOfflineTentado, 0, 'Reconexão não deve reenviar pedido automaticamente');
  console.log('4. Simulação offline (offline.html, checkout bloqueado, carrinho preservado e reconexão limpa) OK');

  // 6. Logout e troca de contas sem vazamento de dados pessoais/endereços/favoritos
  await page.goto(base + '/#conta');
  await page.waitForSelector('#conta-sair');
  await Promise.all([
    page.waitForResponse(r => r.url().includes('conta.php') && r.status() === 200),
    page.click('#conta-sair')
  ]);
  await page.waitForSelector('#tab-cadastro');
  await page.click('#tab-cadastro');
  await page.fill('#cad-nome', 'Conta PWA Beta');
  await page.fill('#cad-email', emailB);
  await page.fill('#cad-senha', senha);
  await page.fill('#cad-confirmacao', senha);
  await Promise.all([
    page.waitForResponse(r => r.url().includes('conta.php') && r.status() === 201),
    page.click('#cad-enviar')
  ]);
  await page.waitForSelector('#conta-enderecos');
  const htmlBeta = await page.innerHTML('#conteudo');
  assert.ok(!htmlBeta.includes('Conta PWA Alfa') && !htmlBeta.includes('Rua Sigilosa Alfa') && !htmlBeta.includes(emailA), 'Vazamento de dados da conta A na conta B');
  console.log('5. Logout e troca de contas sem vazamento OK');

  // 7. Preservação de rolagem ao retornar ao catálogo
  await page.goto(base + '/#catalogo', { waitUntil: 'networkidle' });
  await page.waitForSelector('.card');
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.goto(base + '/#sobre');
  await page.waitForSelector('h1:has-text("Sobre a Nexo Informática")');
  await page.goBack();
  await page.waitForSelector('#categoria');
  const scrollRetorno = await page.evaluate(() => window.scrollY);
  assert.ok(scrollRetorno >= 400, `Posição de rolagem não preservada ao voltar ao catálogo (${scrollRetorno})`);
  console.log(`6. Preservação de rolagem ao retornar ao catálogo (scrollY=${scrollRetorno}) OK`);

  // 8. Responsividade nas 6 resoluções + orientação horizontal (844x390)
  const resolucoes = [
    [320, 568], [390, 844], [412, 915], [768, 1024], [1366, 768], [1920, 1080], [844, 390]
  ];
  for (const [w, h] of resolucoes) {
    await page.setViewportSize({ width: w, height: h });
    for (const r of ['#inicio', '#catalogo', '#carrinho', '#conta']) {
      await page.goto(base + '/' + r);
      await page.waitForTimeout(150);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(ov, false, `Overflow horizontal em ${w}x${h} rota ${r}`);
    }
  }
  assert.deepEqual(erros, [], 'Erros JS no Chromium: ' + erros.join('; '));
  console.log('7. Responsividade Chromium (6 resoluções + paisagem 844x390, 0 overflow, 0 erros JS) OK');

  // 8b. Atualização real entre duas versões distintas do Service Worker (v1 -> v2) com múltiplas abas abertas
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/#catalogo', { waitUntil: 'networkidle' });
  const page2 = await ctx.newPage();
  const errosTab2 = [];
  page2.on('pageerror', e => errosTab2.push(String(e)));
  await page2.goto(base + '/#carrinho', { waitUntil: 'networkidle' });
  assert.equal((await page2.textContent('#itens')).trim(), '1', 'Segunda aba deveria refletir carrinho salvo');

  const swV2 = readFileSync('public/sw.js', 'utf8').replace('nexo-static-v1', 'nexo-static-v2');
  await ctx.route('**/sw.js', async route => {
    await route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', headers: { 'Cache-Control': 'no-cache' }, body: swV2 });
  });
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
  });
  await page.waitForFunction(async () => {
    const ks = await caches.keys();
    return ks.includes('nexo-static-v2') && !ks.includes('nexo-static-v1');
  }, { timeout: 15000 });
  const cacheV2 = await page.evaluate(async () => {
    const ks = await caches.keys();
    const c = await caches.open('nexo-static-v2');
    const urls = (await c.keys()).map(r => new URL(r.url).pathname);
    return { ks, urls };
  });
  assert.ok(cacheV2.ks.includes('nexo-static-v2') && !cacheV2.ks.includes('nexo-static-v1'), 'Cache antigo v1 deveria ser removido após ativação do v2');
  assert.ok(cacheV2.urls.every(u => !u.endsWith('.php') && u !== '/produtos.json'), 'Cache v2 não pode conter endpoints PHP');
  await page2.reload({ waitUntil: 'networkidle' });
  assert.equal((await page2.textContent('#itens')).trim(), '1', 'Carrinho deveria permanecer preservado após atualização v1->v2 com múltiplas abas');
  assert.deepEqual(errosTab2, [], 'Erros JS na segunda aba: ' + errosTab2.join('; '));
  await ctx.unroute('**/sw.js');
  await page2.close();
  console.log('7b. Atualização real do Service Worker (v1 -> v2) com múltiplas abas e preservação do carrinho OK');
  await ctx.close();

  // 9. Versão portátil file:// sem registro de Service Worker
  const ctxPort = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pPort = await ctxPort.newPage();
  const errosPort = [];
  pPort.on('pageerror', e => errosPort.push(String(e)));
  await pPort.goto(pathToFileURL(path.resolve('dist/Nexo.html')).href);
  await pPort.waitForSelector('.card');
  const temManifestoPort = await pPort.evaluate(() => Boolean(document.querySelector('link[rel="manifest"]')));
  assert.equal(temManifestoPort, false, 'dist/Nexo.html não deve referenciar manifest relativo');
  assert.deepEqual(errosPort, [], 'Erros JS na versão portátil: ' + errosPort.join('; '));
  await ctxPort.close();
  console.log('8. Versão portátil file:// independente sem SW OK');
} finally {
  await browser.close();
}

// 10. Validação adicional em WebKit (quando disponível no ambiente)
if (webkit && process.env.SKIP_WEBKIT !== '1') {
  let wkBrowser = null;
  try {
    wkBrowser = await webkit.launch({ headless: true });
  } catch (e) {
    if (process.env.REQUIRE_WEBKIT === '1') throw e;
    console.log('9. WebKit indisponível neste ambiente (ignorado):', e.message.split('\n')[0]);
  }
  if (wkBrowser) {
    try {
      const wkCtx = await wkBrowser.newContext({ viewport: { width: 390, height: 844 } });
      const wkPage = await wkCtx.newPage();
      const wkErros = [];
      wkPage.on('pageerror', e => wkErros.push(String(e)));
      await wkPage.goto(base + '/#inicio', { waitUntil: 'networkidle' });
      await wkPage.waitForSelector('.card');
      await wkPage.click('#abrir');
      await wkPage.waitForSelector('#menu[open]');
      await wkPage.click('#fechar-menu');
      await wkPage.goto(base + '/#catalogo', { waitUntil: 'networkidle' });
      const qtd = await wkPage.locator('.card').count();
      assert.equal(qtd, 50, 'WebKit deveria exibir 50 produtos');
      const ov = await wkPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(ov, false, 'Overflow horizontal no WebKit 390x844');

      // WebKit: autenticação, isolamento na troca de contas e simulação offline/reconexão
      const wkSuf = Date.now();
      const wkEmailA = `wk.a.${wkSuf}@exemplo.invalid`;
      const wkEmailB = `wk.b.${wkSuf}@exemplo.invalid`;
      const wkSenha = 'SenhaWebKitTeste!2026';

      await wkPage.goto(base + '/#conta');
      await wkPage.click('#tab-cadastro');
      await wkPage.fill('#cad-nome', 'Conta WebKit Alfa');
      await wkPage.fill('#cad-email', wkEmailA);
      await wkPage.fill('#cad-senha', wkSenha);
      await wkPage.fill('#cad-confirmacao', wkSenha);
      await Promise.all([
        wkPage.waitForResponse(r => r.url().includes('conta.php') && r.status() === 201),
        wkPage.click('#cad-enviar')
      ]);
      await wkPage.waitForSelector('#conta-sair');
      await Promise.all([
        wkPage.waitForResponse(r => r.url().includes('conta.php') && r.status() === 200),
        wkPage.click('#conta-sair')
      ]);
      await wkPage.waitForSelector('#tab-cadastro');
      await wkPage.click('#tab-cadastro');
      await wkPage.fill('#cad-nome', 'Conta WebKit Beta');
      await wkPage.fill('#cad-email', wkEmailB);
      await wkPage.fill('#cad-senha', wkSenha);
      await wkPage.fill('#cad-confirmacao', wkSenha);
      await Promise.all([
        wkPage.waitForResponse(r => r.url().includes('conta.php') && r.status() === 201),
        wkPage.click('#cad-enviar')
      ]);
      await wkPage.waitForSelector('#conta-sair');
      const wkHtmlB = await wkPage.innerHTML('#conteudo');
      assert.ok(!wkHtmlB.includes('Conta WebKit Alfa') && !wkHtmlB.includes(wkEmailA), 'WebKit não pode vazar dados da conta A na conta B');

      await wkCtx.setOffline(true);
      await wkPage.evaluate(() => window.dispatchEvent(new Event('offline')));
      await wkPage.waitForSelector('#barra-rede:not([hidden])');
      await wkCtx.setOffline(false);
      await wkPage.evaluate(() => window.dispatchEvent(new Event('online')));
      await wkPage.waitForFunction(() => document.querySelector('#barra-rede')?.hidden === true, { timeout: 10000 });

      assert.deepEqual(wkErros, [], 'Erros JS no WebKit: ' + wkErros.join('; '));
      await wkCtx.close();
      console.log('9. Validação WebKit (390x844, auth, troca de contas, offline/reconexão, 0 overflow, 0 erros JS) OK');
    } finally {
      await wkBrowser.close();
    }
  }
}
