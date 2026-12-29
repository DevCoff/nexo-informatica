// Testes defensivos automatizados de segurança e privacidade (Playwright Node).
// Execução:
//   BASE_URL=http://127.0.0.1:8080 node testes/seguranca.mjs
// Nunca executar contra ambiente de produção com dados reais.

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require('playwright-core');
}
const { chromium } = playwright;

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const CHANNEL = process.env.PW_CHANNEL || undefined;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const ADMIN_PASS = process.env.ADMIN_PASS || '';

if (/onrender\.com/i.test(BASE) && process.env.ALLOW_REMOTE !== '1') {
  console.error('Segurança: testes/seguranca.mjs não deve ser executado contra produção.');
  process.exit(1);
}

function exigir(cond, msg) {
  if (!cond) throw new Error('Falha de segurança/privacidade: ' + msg);
}

function semCamposSensiveis(obj, contexto) {
  const texto = JSON.stringify(obj || {});
  for (const proibido of ['senha_hash', '"ip_hash"', '"hash_envio"']) {
    exigir(!texto.includes(proibido), `Campo sensível ${proibido} exposto em ${contexto}`);
  }
}

async function abrir(ctx, hash = '') {
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', e => erros.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') {
      const txt = m.text();
      if (/Content Security Policy|CSP/i.test(txt)) erros.push('CSP: ' + txt);
    }
  });
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1', { timeout: 10000 });
  return { page, erros };
}

async function cadastrar(page, nome, email, senha) {
  await page.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#tab-cadastro', { timeout: 10000 });
  await page.click('#tab-cadastro');
  await page.fill('#cad-nome', nome);
  await page.fill('#cad-email', email);
  await page.fill('#cad-senha', senha);
  await page.fill('#cad-confirmacao', senha);
  await page.click('#cad-enviar');
  await page.waitForSelector('#conta-sair', { timeout: 10000 });
}

async function entrar(page, email, senha) {
  await page.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#form-login', { timeout: 10000 });
  await page.fill('#login-email', email);
  await page.fill('#login-senha', senha);
  await page.click('#login-enviar');
  await page.waitForSelector('#conta-sair', { timeout: 10000 });
}

const sufixo = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
const emailA = `sec.a.${sufixo}@exemplo.invalid`;
const emailB = `sec.b.${sufixo}@exemplo.invalid`;
const senhaInicial = 'seguranca nexo 2026 teste';
const senhaNova = 'nova senha segura nexo 2026!';

const browser = await chromium.launch({ channel: CHANNEL, headless: true });

try {
  // 1. Cabeçalhos HTTP de segurança, Cache-Control: no-store e página #privacidade
  {
    const resHome = await fetch(`${BASE}/`);
    exigir(resHome.status === 200, 'Home != 200');
    const ccHome = (resHome.headers.get('cache-control') || '').toLowerCase();
    exigir(ccHome.includes('no-store'), `Home sem Cache-Control no-store: ${ccHome}`);

    const servidor = (resHome.headers.get('server') || '').toLowerCase();
    // Cabeçalhos Apache só obrigatórios quando rodando atrás do Apache/Docker (não no php -S local)
    if (servidor.includes('apache') || process.env.REQUIRE_SECURITY_HEADERS === '1') {
      exigir(resHome.headers.get('x-content-type-options') === 'nosniff', 'Falta X-Content-Type-Options: nosniff');
      exigir((resHome.headers.get('x-frame-options') || '').toUpperCase() === 'DENY', 'Falta X-Frame-Options: DENY');
      exigir(Boolean(resHome.headers.get('referrer-policy')), 'Falta Referrer-Policy');
      exigir(Boolean(resHome.headers.get('permissions-policy')), 'Falta Permissions-Policy');
      const csp = resHome.headers.get('content-security-policy') || '';
      exigir(csp.includes("script-src 'self'") && csp.includes("frame-ancestors 'none'"), `CSP incompleta: ${csp}`);
    }

    for (const ep of ['catalogo.php', 'contato.php', 'conta.php', 'favoritos.php', 'enderecos.php', 'pedidos.php', 'admin.php?acao=dashboard']) {
      const r = await fetch(`${BASE}/${ep}`);
      const cc = (r.headers.get('cache-control') || '').toLowerCase();
      exigir(cc.includes('no-store'), `${ep} sem Cache-Control: no-store (${cc})`);
      const body = await r.json().catch(() => ({}));
      semCamposSensiveis(body, ep);
    }

    const resCatPost = await fetch(`${BASE}/catalogo.php`, { method: 'POST' });
    exigir(resCatPost.status === 405, `POST catalogo.php deveria retornar 405, obteve ${resCatPost.status}`);
    exigir((resCatPost.headers.get('allow') || '').includes('GET'), 'POST catalogo.php deveria informar cabeçalho Allow');

    // Página #privacidade acessível em Mobile (390x844) e Desktop (1366x768) sem overflow ou erros CSP
    for (const vp of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
      const ctx = await browser.newContext({ viewport: vp });
      const { page, erros } = await abrir(ctx, '#privacidade');
      const h1 = await page.locator('h1').textContent();
      exigir(h1 && h1.includes('Aviso de privacidade'), `Título inesperado em #privacidade: ${h1}`);
      const texto = await page.locator('main').textContent();
      exigir(texto.includes('dados fictícios') && texto.includes('simulados'), 'Texto obrigatório ausente em #privacidade');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      exigir(!overflow, `Overflow horizontal em #privacidade (${vp.width}x${vp.height})`);
      exigir(erros.length === 0, `Erros/CSP em #privacidade (${vp.width}): ${erros.join('; ')}`);
      await ctx.close();
    }
    console.log('1. Cabeçalhos de segurança, no-store e #privacidade (mobile/desktop) OK');
  }

  // 2. Isolamento entre contas A e B, restrição administrativa e ausência de campos sensíveis
  const ctxA1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ctxA2 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });

  try {
    const { page: pageA1, erros: errosA1 } = await abrir(ctxA1, '#conta');
    await cadastrar(pageA1, 'Cliente Sec A', emailA, senhaInicial);

    // Salva um endereço em A
    await pageA1.waitForSelector('[data-end-novo]', { timeout: 10000 });
    await pageA1.click('[data-end-novo]');
    await pageA1.fill('#conta-end-rotulo', 'Casa Sec A');
    await pageA1.fill('#conta-end-cep', '90010-150');
    await pageA1.fill('#conta-end-logradouro', 'Rua Privada A');
    await pageA1.fill('#conta-end-numero', '101');
    await pageA1.fill('#conta-end-bairro', 'Centro');
    await pageA1.fill('#conta-end-cidade', 'Porto Alegre');
    await pageA1.selectOption('#conta-end-uf', 'RS');
    await pageA1.click('[data-end-salvar]');
    await pageA1.waitForFunction(() => document.body.textContent.includes('Rua Privada A'), null, { timeout: 10000 });

    // Verifica que cliente A não acessa painel administrativo nem expõe senha_hash
    const chkAdminA = await pageA1.evaluate(async () => {
      const r1 = await fetch('admin.php?acao=dashboard', { credentials: 'same-origin' });
      const r2 = await fetch('conta.php', { credentials: 'same-origin' });
      const r3 = await fetch('enderecos.php', { credentials: 'same-origin' });
      return {
        adminStatus: r1.status,
        conta: await r2.json(),
        enderecos: await r3.json()
      };
    });
    exigir(chkAdminA.adminStatus === 403, `Cliente comum obteve status ${chkAdminA.adminStatus} no admin`);
    semCamposSensiveis(chkAdminA.conta, 'conta.php (A)');
    semCamposSensiveis(chkAdminA.enderecos, 'enderecos.php (A)');

    // Cadastra cliente B e verifica isolamento completo de endereços, pedidos e favoritos
    const { page: pageB } = await abrir(ctxB, '#conta');
    await cadastrar(pageB, 'Cliente Sec B', emailB, senhaInicial);
    const dadosB = await pageB.evaluate(async () => {
      const end = await (await fetch('enderecos.php', { credentials: 'same-origin' })).json();
      const ped = await (await fetch('pedidos.php', { credentials: 'same-origin' })).json();
      const fav = await (await fetch('favoritos.php', { credentials: 'same-origin' })).json();
      return { end, ped, fav };
    });
    exigir((dadosB.end.enderecos || []).length === 0, 'Cliente B visualizou endereços de A');
    exigir((dadosB.ped.pedidos || []).length === 0, 'Cliente B visualizou pedidos de A');
    exigir((dadosB.fav.favoritos || []).length === 0, 'Cliente B visualizou favoritos de A');
    exigir(errosA1.length === 0, `Erros em A1: ${errosA1.join('; ')}`);
    console.log('2. Isolamento entre contas A/B, bloqueio admin (403) e zero campos sensíveis OK');

    // 3. Troca de senha em A1 invalida segunda sessão ativa em A2 (sessao_versao)
    const { page: pageA2 } = await abrir(ctxA2, '#conta');
    await entrar(pageA2, emailA, senhaInicial);

    await pageA1.fill('#senha-atual', senhaInicial);
    await pageA1.fill('#nova-senha', senhaNova);
    await pageA1.fill('#nova-confirmacao', senhaNova);
    await pageA1.click('#senha-salvar');
    await pageA1.waitForFunction(() => document.querySelector('#senha-status')?.textContent?.includes('sucesso'), null, { timeout: 10000 });

    const statusA2 = await pageA2.evaluate(async () => {
      const rConta = await fetch('conta.php', { credentials: 'same-origin' });
      const rFav = await fetch('favoritos.php', { credentials: 'same-origin' });
      return { conta: await rConta.json(), favStatus: rFav.status };
    });
    exigir(statusA2.conta.autenticado === false, 'Sessão antiga em A2 deveria ter sido invalidada após troca de senha em A1');
    exigir(statusA2.favStatus === 401, `favoritos.php em A2 deveria retornar 401 após troca de senha, retornou ${statusA2.favStatus}`);
    console.log('3. Invalidação de sessões anteriores após troca de senha (sessao_versao) OK');

    // 4. Logout entre abas (mesmo contexto A1) + botão Voltar após logout
    const pageA1Tab2 = await ctxA1.newPage();
    await pageA1Tab2.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
    await pageA1Tab2.waitForSelector('#conta-sair', { timeout: 10000 });

    // Navega para #inicio em A1 antes de voltar para #conta e sair
    await pageA1.goto(`${BASE}/#inicio`, { waitUntil: 'networkidle' });
    await pageA1.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
    await pageA1.waitForSelector('#conta-sair', { timeout: 10000 });
    await pageA1.click('#conta-sair');
    await pageA1.waitForSelector('#form-login', { timeout: 10000 });

    // Aba 2 deve sincronizar logout imediatamente sem recarregar
    await pageA1Tab2.waitForSelector('#form-login', { timeout: 8000 });
    const textoTab2 = await pageA1Tab2.locator('main').textContent();
    exigir(!textoTab2.includes('Rua Privada A') && !textoTab2.includes(emailA), 'Dados privados permaneceram na aba 2 após logout');

    // Botão Voltar não deve revelar dados privados
    await pageA1.goto(`${BASE}/#inicio`, { waitUntil: 'networkidle' });
    await pageA1.goBack({ waitUntil: 'networkidle' });
    await pageA1.waitForSelector('#form-login', { timeout: 8000 });
    const textoVoltar = await pageA1.locator('main').textContent();
    exigir(!textoVoltar.includes('Rua Privada A') && !textoVoltar.includes('Cliente Sec A'), 'Botão Voltar revelou dados privados após logout');

    // Verifica que localStorage não contém senhas, emails ou endereços pessoais
    const storageDump = await pageA1.evaluate(() => JSON.stringify(localStorage));
    exigir(!storageDump.includes(emailA) && !storageDump.includes(senhaNova) && !storageDump.includes('Rua Privada A'), `Dados sensíveis no localStorage: ${storageDump}`);
    await pageA1Tab2.close();
    console.log('4. Sincronização de logout entre abas, proteção do botão Voltar e localStorage limpo OK');

    // 4b. Resposta atrasada de pedidos.php após logout não deve sobrescrever a interface ou vazar pedidos
    await entrar(pageA1, emailA, senhaNova);
    let liberarPedAtrasado;
    let avisarPedInterceptado;
    const pedLiberado = new Promise(resolve => { liberarPedAtrasado = resolve; });
    const pedInterceptado = new Promise(resolve => { avisarPedInterceptado = resolve; });
    await pageA1.route('**/pedidos.php', async route => {
      if (route.request().method() === 'GET') {
        avisarPedInterceptado();
        await pedLiberado;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            pedidos: [{
              id: 888, codigo: 'PED-VAZADO-ATRASO', status: 'confirmado', pagamento_status: 'aprovado',
              metodo_pagamento: 'pix', total_centavos: 19900, criado_em: '2026-01-01 00:00:00',
              endereco_resumo: 'Rua Vazada Atrasada', itens: []
            }]
          })
        });
        return;
      }
      await route.continue();
    });
    await pageA1.goto(`${BASE}/#pedidos`, { waitUntil: 'domcontentloaded' });
    await pedInterceptado;
    await pageA1.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
    await pageA1.waitForSelector('#conta-sair', { timeout: 10000 });
    await pageA1.click('#conta-sair');
    await pageA1.waitForSelector('#form-login', { timeout: 10000 });
    const respPedAtrasado = pageA1.waitForResponse(r => r.url().includes('pedidos.php'));
    liberarPedAtrasado();
    await respPedAtrasado;
    await pageA1.unroute('**/pedidos.php');
    const txtPosPedAtrasado = await pageA1.locator('main').textContent();
    exigir(!txtPosPedAtrasado.includes('PED-VAZADO-ATRASO') && !txtPosPedAtrasado.includes('Rua Vazada Atrasada'), 'Resposta atrasada de pedidos.php vazou dados após logout');
    await pageA1.waitForSelector('#form-login', { timeout: 5000 });
    console.log('4b. Proteção determinística contra resposta atrasada em pedidos.php após logout OK');

    // 4c. Checkout com resposta atrasada + navegação de ida e volta + reenvio: mesma chave de idempotência, 1 pedido e carrinho consistente
    await entrar(pageA1, emailA, senhaNova);
    const catC = await pageA1.evaluate(async () => (await fetch('catalogo.php')).json());
    const prodC = catC.find(p => Number(p.estoque) >= 1);
    exigir(Boolean(prodC), 'Catálogo de teste precisa de ao menos 1 produto com estoque >= 1 para 4c');
    await pageA1.goto(`${BASE}/#catalogo`, { waitUntil: 'networkidle' });
    await pageA1.waitForSelector(`[data-add="${prodC.id}"]`, { timeout: 10000 });
    await pageA1.click(`[data-add="${prodC.id}"]`);
    await pageA1.goto(`${BASE}/#revisao`, { waitUntil: 'networkidle' });
    await pageA1.waitForSelector('#chk-confirmar', { timeout: 10000 });

    const chavesPost = [];
    let liberarCheckout1;
    let avisarCheckout1;
    let marcarCheckout1Entregue;
    const checkout1Liberado = new Promise(resolve => { liberarCheckout1 = resolve; });
    const checkout1AprovadoNoServidor = new Promise(resolve => { avisarCheckout1 = resolve; });
    const checkout1Entregue = new Promise(resolve => { marcarCheckout1Entregue = resolve; });
    let primeiroPostInterceptado = false;
    await pageA1.route('**/pedidos.php', async route => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON();
        if (body?.chave_idempotencia) chavesPost.push(body.chave_idempotencia);
        if (!primeiroPostInterceptado) {
          primeiroPostInterceptado = true;
          // Encaminha ao servidor de verdade (pedido aprovado no banco) mas segura a entrega da resposta ao navegador
          const realResp = await route.fetch();
          const realBody = await realResp.body();
          exigir(realResp.status() === 201, `1º POST pedidos.php deveria aprovar com 201, obteve ${realResp.status()}`);
          avisarCheckout1();
          await checkout1Liberado;
          await route.fulfill({ response: realResp, body: realBody });
          marcarCheckout1Entregue();
          return;
        }
      }
      await route.continue();
    });

    await pageA1.check('#chk-confirmar');
    await pageA1.click('#chk-finalizar');
    await checkout1AprovadoNoServidor;

    // Cliente navega para #catalogo antes da resposta chegar, depois retorna a #revisao e tenta confirmar novamente
    await pageA1.evaluate(() => { location.hash = '#catalogo'; });
    await pageA1.waitForSelector(`[data-add="${prodC.id}"]`, { timeout: 10000 });
    await pageA1.evaluate(() => { location.hash = '#revisao'; });
    await pageA1.waitForSelector('#chk-confirmar', { timeout: 10000 });
    await pageA1.check('#chk-confirmar');
    await pageA1.click('#chk-finalizar');
    await pageA1.waitForFunction(() => location.hash === '#pedidos', null, { timeout: 10000 });

    // Libera a 1ª resposta atrasada e aguarda entrega completa antes de remover o route
    liberarCheckout1();
    await checkout1Entregue;
    await pageA1.unroute('**/pedidos.php');

    exigir(chavesPost.length === 2 && chavesPost[0] === chavesPost[1], `Chave de idempotência deveria ser reutilizada ao retornar ao checkout (${chavesPost.join(' vs ')})`);
    const pedidosPosReenvio = await pageA1.evaluate(async () => (await fetch('pedidos.php', { credentials: 'same-origin' })).json());
    exigir((pedidosPosReenvio.pedidos || []).length === 1, `Esperado exatamente 1 pedido (sem duplicação), encontrou ${(pedidosPosReenvio.pedidos || []).length}`);
    const itensCarrinhoPos = await pageA1.textContent('#itens');
    exigir(itensCarrinhoPos.trim() === '0', `Carrinho deveria estar zerado após confirmação, obteve ${itensCarrinhoPos}`);
    console.log('4c. Checkout com resposta atrasada, retorno e reenvio idempotente (1 pedido, mesma chave, carrinho 0) OK');

    // 4d. Resposta atrasada preserva outro produto adicionado, aumento de quantidade do mesmo produto e ignora resposta repetida
    const catD = await pageA1.evaluate(async () => (await fetch('catalogo.php')).json());
    const aptosD = catD.filter(p => Number(p.estoque) >= 4);
    exigir(aptosD.length >= 2, 'Catálogo de teste precisa de ao menos 2 produtos com estoque >= 4 para 4d');
    const idD1 = aptosD[0].id;
    const idD2 = aptosD[1].id;

    await pageA1.evaluate(() => { location.hash = '#catalogo'; });
    await pageA1.waitForSelector(`[data-add="${idD1}"]`, { timeout: 10000 });
    await pageA1.click(`[data-add="${idD1}"]`);
    await pageA1.evaluate(() => { location.hash = '#revisao'; });
    await pageA1.waitForSelector('#chk-confirmar', { timeout: 10000 });

    let liberarAtrasoD1, avisarAtrasoD1, marcarD1Entregue;
    const atrasoD1Liberado = new Promise(resolve => { liberarAtrasoD1 = resolve; });
    const atrasoD1Aprovado = new Promise(resolve => { avisarAtrasoD1 = resolve; });
    const atrasoD1Entregue = new Promise(resolve => { marcarD1Entregue = resolve; });
    let interceptouD1 = false;
    await pageA1.route('**/pedidos.php', async route => {
      if (route.request().method() === 'POST' && !interceptouD1) {
        interceptouD1 = true;
        const realResp = await route.fetch();
        const realBody = await realResp.body();
        exigir(realResp.status() === 201, `POST 4d-1 deveria retornar 201, obteve ${realResp.status()}`);
        avisarAtrasoD1();
        await atrasoD1Liberado;
        await route.fulfill({ response: realResp, body: realBody });
        marcarD1Entregue();
        return;
      }
      await route.continue();
    });

    await pageA1.check('#chk-confirmar');
    await pageA1.click('#chk-finalizar');
    await atrasoD1Aprovado;

    // Antes da resposta chegar: volta ao catálogo, adiciona outro produto (idD2) e aumenta quantidade do mesmo produto (idD1 -> 2)
    await pageA1.evaluate(() => { location.hash = '#catalogo'; });
    await pageA1.waitForSelector(`[data-add="${idD2}"]`, { timeout: 10000 });
    await pageA1.click(`[data-add="${idD2}"]`);
    await pageA1.click(`[data-add="${idD1}"]`);
    const itensAntesD1 = (await pageA1.textContent('#itens')).trim();
    exigir(itensAntesD1 === '3', `Sacola deveria ter 3 itens antes da resposta atrasada, obteve ${itensAntesD1}`);

    liberarAtrasoD1();
    await atrasoD1Entregue;
    await pageA1.unroute('**/pedidos.php');
    await pageA1.waitForFunction(() => document.querySelector('#itens')?.textContent?.trim() === '2', null, { timeout: 10000 });
    const sacolaPosD1 = await pageA1.evaluate(() => JSON.parse(localStorage.getItem('nexo-v1') || '{}').sacola || {});
    exigir(sacolaPosD1[idD1] === 1 && sacolaPosD1[idD2] === 1, `Resposta atrasada deveria consumir apenas 1 un. de ${idD1}, preservando {${idD1}:1,${idD2}:1}; obteve ${JSON.stringify(sacolaPosD1)}`);

    // Parte 2 de 4d: resposta repetida da mesma confirmação não deve descontar novamente item adicionado depois
    await pageA1.evaluate(() => { location.hash = '#revisao'; });
    await pageA1.waitForSelector('#chk-confirmar', { timeout: 10000 });
    let liberarAtrasoD2, avisarAtrasoD2, marcarD2Entregue;
    const atrasoD2Liberado = new Promise(resolve => { liberarAtrasoD2 = resolve; });
    const atrasoD2Aprovado = new Promise(resolve => { avisarAtrasoD2 = resolve; });
    const atrasoD2Entregue = new Promise(resolve => { marcarD2Entregue = resolve; });
    let interceptouD2 = false;
    await pageA1.route('**/pedidos.php', async route => {
      if (route.request().method() === 'POST' && !interceptouD2) {
        interceptouD2 = true;
        const realResp = await route.fetch();
        const realBody = await realResp.body();
        exigir(realResp.status() === 201, `POST 4d-2 deveria retornar 201, obteve ${realResp.status()}`);
        avisarAtrasoD2();
        await atrasoD2Liberado;
        await route.fulfill({ response: realResp, body: realBody });
        marcarD2Entregue();
        return;
      }
      await route.continue();
    });

    await pageA1.check('#chk-confirmar');
    await pageA1.click('#chk-finalizar');
    await atrasoD2Aprovado;

    // Reenvio idempotente conclui e consome {idD1:1, idD2:1}; cliente então adiciona idD2 novamente antes da 1ª resposta chegar
    await pageA1.evaluate(() => { location.hash = '#catalogo'; });
    await pageA1.waitForSelector(`[data-add="${idD2}"]`, { timeout: 10000 });
    await pageA1.evaluate(() => { location.hash = '#revisao'; });
    await pageA1.waitForSelector('#chk-confirmar', { timeout: 10000 });
    await pageA1.check('#chk-confirmar');
    await pageA1.click('#chk-finalizar');
    await pageA1.waitForFunction(() => location.hash === '#pedidos', null, { timeout: 10000 });

    await pageA1.evaluate(() => { location.hash = '#catalogo'; });
    await pageA1.waitForSelector(`[data-add="${idD2}"]`, { timeout: 10000 });
    await pageA1.click(`[data-add="${idD2}"]`);
    exigir((await pageA1.textContent('#itens')).trim() === '1', `Item ${idD2} deveria estar na sacola antes da resposta repetida`);

    liberarAtrasoD2();
    await atrasoD2Entregue;
    await pageA1.unroute('**/pedidos.php');
    // Garante via round-trip que microtasks/handlers da resposta repetida já finalizaram sem remover o item idD2
    await pageA1.evaluate(() => new Promise(r => setTimeout(r, 150)));
    const sacolaPosD2 = await pageA1.evaluate(() => JSON.parse(localStorage.getItem('nexo-v1') || '{}').sacola || {});
    exigir(sacolaPosD2[idD2] === 1 && !sacolaPosD2[idD1], `Resposta repetida não deveria descontar item ${idD2} novamente; obteve ${JSON.stringify(sacolaPosD2)}`);

    // Limpa item idD2 da sacola antes de seguir para o teste de logout
    await pageA1.evaluate(() => { location.hash = '#carrinho'; });
    await pageA1.waitForSelector(`[data-menos="${idD2}"]`, { timeout: 10000 });
    await pageA1.click(`[data-menos="${idD2}"]`);

    await pageA1.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
    await pageA1.click('#conta-sair');
    await pageA1.waitForSelector('#form-login', { timeout: 10000 });
    console.log('4d. Checkout atrasado preserva novo produto, aumento de quantidade e ignora confirmação repetida OK');

    // 5. Logout sem conexão: bloqueia área privada localmente, mantém bloqueio após reload/reabertura e conclui ao reconectar
    await entrar(pageA1, emailA, senhaNova);
    await ctxA1.setOffline(true);
    await pageA1.click('#conta-sair');
    await pageA1.waitForSelector('#conta-logout-pendente', { timeout: 10000 });
    const avisoOffline = await pageA1.locator('#conta-logout-pendente').textContent();
    exigir(avisoOffline && (avisoOffline.includes('pendente') || avisoOffline.includes('conexão')), `Aviso de logout pendente ausente: ${avisoOffline}`);
    const bodyOffline = await pageA1.locator('main').textContent();
    exigir(!bodyOffline.includes('Rua Privada A'), 'Endereço privado ainda visível após logout offline');

    // Garante que a flag local de logout pendente não armazena tokens nem dados pessoais
    const flagDump = await pageA1.evaluate(() => ({
      flag: localStorage.getItem('nexo-logout-pendente'),
      tudo: JSON.stringify(localStorage)
    }));
    exigir(flagDump.flag === '1', `Flag de logout pendente deveria ser '1', obteve: ${flagDump.flag}`);
    exigir(!flagDump.tudo.includes(emailA) && !flagDump.tudo.includes(senhaNova) && !flagDump.tudo.includes('Rua Privada A'), 'Dados pessoais vazados durante logout pendente');

    // Simula fechamento de aba e abertura de nova aba enquanto logout ainda está pendente (com rede bloqueada para conta.php)
    await ctxA1.setOffline(false);
    await ctxA1.route('**/conta.php', route => route.abort('failed'));
    const pageReaberta = await ctxA1.newPage();
    await pageReaberta.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
    await pageReaberta.waitForSelector('#conta-logout-pendente', { timeout: 10000 });
    const textoReaberta = await pageReaberta.locator('main').textContent();
    exigir(!textoReaberta.includes('Rua Privada A') && !textoReaberta.includes('Cliente Sec A'), 'Área privada vazou ao recarregar/reabrir com logout pendente');
    await ctxA1.unroute('**/conta.php');

    // Ao recarregar com rede restabelecida (ou clicar em retentar), conclui o encerramento no servidor e remove a flag
    await pageReaberta.reload({ waitUntil: 'networkidle' });
    await pageReaberta.waitForSelector('#form-login', { timeout: 10000 });
    await pageReaberta.waitForFunction(() => localStorage.getItem('nexo-logout-pendente') === null, null, { timeout: 10000 });
    const posRetry = await pageReaberta.evaluate(async () => (await fetch('conta.php', { credentials: 'same-origin' })).json());
    exigir(posRetry.autenticado === false, 'Logout pendente não foi confirmado no servidor após reconexão');
    await pageReaberta.close();
    console.log('5. Logout offline com bloqueio persistente em reload/reabertura, flag sem dados pessoais e conclusão ao reconectar OK');

    // 6. Exclusão segura da própria conta pelo cliente A via UI (reautenticação + EXCLUIR)
    await entrar(pageA1, emailA, senhaNova);
    await pageA1.waitForSelector('#form-excluir-conta', { timeout: 10000 });
    await pageA1.fill('#excluir-confirmacao', 'EXCLUIR');
    await pageA1.fill('#excluir-senha', senhaNova);
    await pageA1.click('#excluir-enviar');
    await pageA1.waitForSelector('#form-login', { timeout: 10000 });

    // Re-login com conta excluída deve falhar (401)
    await pageA1.fill('#login-email', emailA);
    await pageA1.fill('#login-senha', senhaNova);
    await pageA1.click('#login-enviar');
    await pageA1.waitForFunction(() => document.querySelector('#login-status')?.textContent?.includes('inválidos'), null, { timeout: 10000 });

    // Conta B continua ativa e acessível; depois limpa conta B também
    const statusB = await pageB.evaluate(async () => (await fetch('conta.php', { credentials: 'same-origin' })).json());
    exigir(statusB.autenticado === true && statusB.usuario?.email === emailB, 'Exclusão de A afetou conta B');
    await pageB.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
    await pageB.fill('#excluir-confirmacao', 'EXCLUIR');
    await pageB.fill('#excluir-senha', senhaInicial);
    await pageB.click('#excluir-enviar');
    await pageB.waitForSelector('#form-login', { timeout: 10000 });
    console.log('6. Exclusão de conta do cliente (EXCLUIR + senha) e isolamento da conta B OK');

    // 7. Bloqueio de exclusão administrativa e proteção de Cache Storage
    if (ADMIN_EMAIL && ADMIN_PASS) {
      const ctxAdm = await browser.newContext({ viewport: { width: 1366, height: 768 } });
      const { page: pageAdm } = await abrir(ctxAdm, '#conta');
      await entrar(pageAdm, ADMIN_EMAIL, ADMIN_PASS);
      const temFormExcluir = await pageAdm.locator('#form-excluir-conta').count();
      exigir(temFormExcluir === 0, 'Formulário de exclusão não deve ser exibido para administrador');

      // Tentativa direta de API para excluir admin deve retornar 403
      const resExclAdm = await pageAdm.evaluate(async (senha) => {
        const st = await (await fetch('conta.php', { credentials: 'same-origin' })).json();
        const r = await fetch('conta.php', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': st.csrf || '' },
          body: JSON.stringify({ acao: 'excluir_conta', confirmacao_texto: 'EXCLUIR', senha_atual: senha })
        });
        return r.status;
      }, ADMIN_PASS);
      exigir(resExclAdm === 403, `API permitiu ou respondeu ${resExclAdm} em exclusão de admin (esperado 403)`);

      // Valida troca repetida de abas no painel admin sem duplicação de requisições
      await pageAdm.goto(`${BASE}/#admin`, { waitUntil: 'networkidle' });
      await pageAdm.waitForSelector('[data-admin-aba="produtos"]', { timeout: 10000 });
      for (const aba of ['produtos', 'pedidos', 'clientes', 'atendimento', 'dashboard', 'produtos']) {
        await pageAdm.click(`.admin-nav [data-admin-aba="${aba}"]`);
        await pageAdm.waitForSelector(`.admin-nav [data-admin-aba="${aba}"][aria-current="page"]`, { timeout: 10000 });
      }
      let reqsPag = 0;
      const contarReq = req => { if (req.url().includes('admin.php?acao=produtos')) reqsPag++; };
      pageAdm.on('request', contarReq);
      await Promise.all([
        pageAdm.waitForResponse(r => r.url().includes('admin.php?acao=produtos') && r.status() === 200),
        pageAdm.selectOption('#admin-status', 'ativos')
      ]);
      pageAdm.off('request', contarReq);
      exigir(reqsPag === 1, `Esperava 1 requisição de filtro após troca repetida de abas, recebeu ${reqsPag}`);

      // Teste determinístico de resposta assíncrona atrasada durante logout administrativo
      let liberarAtrasada;
      let avisarInterceptada;
      const respostaLiberada = new Promise(resolve => { liberarAtrasada = resolve; });
      const requisicaoInterceptada = new Promise(resolve => { avisarInterceptada = resolve; });
      await pageAdm.route('**/admin.php?acao=pedidos*', async route => {
        avisarInterceptada();
        await respostaLiberada;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            itens: [{ id: 999, codigo: 'PED-OBSOLETO', status: 'confirmado', pagamento_status: 'aprovado', cliente_nome: 'Vazamento Simulado', total_itens: 1, total_centavos: 1000, criado_em: '2026-01-01 00:00:00' }],
            total: 1,
            pagina: 1,
            total_paginas: 1,
            transicoes: {}
          })
        });
      });

      await pageAdm.click('.admin-nav [data-admin-aba="pedidos"]');
      await requisicaoInterceptada;

      // Enquanto admin.php?acao=pedidos está em andamento, navega para #conta e encerra sessão
      await pageAdm.goto(`${BASE}/#conta`, { waitUntil: 'networkidle' });
      await pageAdm.click('#conta-sair');
      await pageAdm.waitForSelector('#form-login', { timeout: 10000 });

      // Libera a resposta atrasada e confirma que ela NÃO restaura estado privado nem sobrescreve a tela atual
      const respAtrasada = pageAdm.waitForResponse(r => r.url().includes('admin.php?acao=pedidos'));
      liberarAtrasada();
      await respAtrasada;
      await pageAdm.unroute('**/admin.php?acao=pedidos*');

      await pageAdm.waitForSelector('#form-login', { timeout: 5000 });
      const estadoAdminPosAtraso = await pageAdm.evaluate(() => ({
        itensPedidos: window.NexoAdminInterno?.estado?.dados?.listaPedidos?.itens?.length ?? -1,
        metricas: window.NexoAdminInterno?.estado?.dados?.metricas ?? null,
        htmlMain: document.querySelector('main')?.textContent || ''
      }));
      exigir(estadoAdminPosAtraso.itensPedidos === 0 && estadoAdminPosAtraso.metricas === null, 'Resposta atrasada restaurou dados administrativos após logout');
      exigir(!estadoAdminPosAtraso.htmlMain.includes('Operação simulada'), 'Resposta atrasada sobrescreveu interface atual após logout');

      await pageAdm.goto(`${BASE}/#admin`, { waitUntil: 'networkidle' });
      await pageAdm.waitForSelector('h1:has-text("Acesso restrito")', { timeout: 10000 });
      const textoPosLogoutAdm = await pageAdm.locator('main').textContent();
      exigir(!textoPosLogoutAdm.includes('Volume simulado') && !textoPosLogoutAdm.includes('Gerenciar produtos'), 'Dados administrativos permaneceram após logout');

      // Verifica Cache Storage sem dados privados/admin
      const urlsCache = await pageAdm.evaluate(async () => {
        if (!('caches' in window)) return [];
        const nomes = await caches.keys();
        const todas = [];
        for (const n of nomes) {
          const c = await caches.open(n);
          for (const req of await c.keys()) todas.push(req.url);
        }
        return todas;
      });
      const vazou = urlsCache.filter(u => /\.php(\?|$)/i.test(u));
      exigir(vazou.length === 0, `Endpoints PHP encontrados em Cache Storage: ${vazou.join(', ')}`);
      await ctxAdm.close();
      console.log('7. Bloqueio de exclusão administrativa (UI + 403) e Cache Storage limpo OK');
    }
  } finally {
    await ctxA1.close();
    await ctxA2.close();
    await ctxB.close();
  }
} finally {
  await browser.close();
}

console.log('Todos os testes defensivos de segurança e privacidade passaram.');
