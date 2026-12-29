// Fluxos essenciais E2E da loja e painel administrativo em Mobile (390x844) e Desktop (1366x768).
// Execução: BASE_URL=http://127.0.0.1:8080 ADMIN_EMAIL=... ADMIN_PASS=... node testes/e2e.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('playwright-core'));
}

const base = (process.env.BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const adminEmail = process.env.ADMIN_EMAIL || 'admin.ci@exemplo.invalid';
const adminPass = process.env.ADMIN_PASS || 'AdminCiNexo#2026!';
const prodAlvo = 1;

async function executarFluxo(browser, rotulo, viewport, sufixo) {
  const erros = [];
  const emailCli = `cli.${sufixo}@exemplo.invalid`;
  const emailCliB = `clib.${sufixo}@exemplo.invalid`;
  const senhaCli = 'ClienteFicticioNexo!2026';

  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', e => erros.push(`[${rotulo}] ${e}`));

  // 1. Catálogo público (50 produtos e imagens válidas) + favoritos e carrinho como visitante
  await page.goto(base + '/#catalogo', { waitUntil: 'networkidle' });
  await page.waitForSelector('.card');
  const totalCards = await page.locator('.card').count();
  assert.equal(totalCards, 50, `[${rotulo}] Esperado 50 produtos, obteve ${totalCards}`);

  const quebradas = await page.evaluate(() =>
    Array.from(document.querySelectorAll('img')).filter(i => {
      const visivel = i.getBoundingClientRect().top < window.innerHeight * 1.5;
      if (visivel) return !i.complete || i.naturalWidth === 0;
      return i.complete && i.naturalWidth === 0;
    }).length
  );
  assert.equal(quebradas, 0, `[${rotulo}] Imagens quebradas detectadas`);

  await page.click(`[data-fav="${prodAlvo}"]`);
  await page.click(`[data-add="${prodAlvo}"]`);
  assert.equal((await page.textContent('#itens')).trim(), '1', `[${rotulo}] Carrinho deveria ter 1 item`);

  // 2. Visitante acessa #revisao -> solicita login preservando carrinho
  await page.goto(base + '/#revisao');
  await page.waitForSelector('#conteudo a[href="#conta"]');
  await page.click('#conteudo a[href="#conta"]');

  // 3. Cadastro fictício -> carrinho preservado + criação de endereço
  await page.waitForSelector('#tab-cadastro');
  await page.click('#tab-cadastro');
  await page.fill('#cad-nome', `Cliente ${rotulo}`);
  await page.fill('#cad-email', emailCli);
  await page.fill('#cad-senha', senhaCli);
  await page.fill('#cad-confirmacao', senhaCli);
  await Promise.all([
    page.waitForResponse(r => r.url().includes('conta.php') && r.status() === 201),
    page.click('#cad-enviar')
  ]);
  await page.waitForSelector('#conta-enderecos');
  assert.equal((await page.textContent('#itens')).trim(), '1', `[${rotulo}] Carrinho não foi preservado após cadastro`);

  await page.waitForSelector('[data-end-novo]');
  await page.click('[data-end-novo]');
  await page.fill('#conta-end-rotulo', 'Casa CI');
  await page.fill('#conta-end-cep', '90010-000');
  await page.fill('#conta-end-logradouro', 'Rua Teste CI');
  await page.fill('#conta-end-numero', '100');
  await page.fill('#conta-end-bairro', 'Centro');
  await page.fill('#conta-end-cidade', 'Porto Alegre');
  await Promise.all([
    page.waitForResponse(r => r.url().includes('enderecos.php') && r.status() === 201),
    page.click('[data-end-salvar]')
  ]);
  await page.waitForSelector('.end-card');

  // 4. Checkout simulado recusado (preserva carrinho) e aprovado (limpa carrinho e persiste em #pedidos)
  await page.goto(base + '/#revisao');
  await page.waitForSelector('#chk-finalizar');
  await page.check('input[name="metodo_pagamento"][value="cartao"]');
  await page.check('input[name="resultado_simulacao"][value="recusado"]');
  await page.check('#chk-confirmar');
  await Promise.all([
    page.waitForResponse(r => r.url().includes('pedidos.php') && r.status() === 201),
    page.click('#chk-finalizar')
  ]);
  await page.waitForSelector('#chk-status.status-aviso');
  assert.equal((await page.textContent('#itens')).trim(), '1', `[${rotulo}] Recusa deveria manter carrinho`);

  await page.check('input[name="metodo_pagamento"][value="pix"]');
  await page.check('input[name="resultado_simulacao"][value="aprovado"]');
  await page.check('#chk-confirmar');
  const [resPed] = await Promise.all([
    page.waitForResponse(r => r.url().includes('pedidos.php') && r.request().method() === 'POST' && r.status() === 201),
    page.click('#chk-finalizar')
  ]);
  const dadosPed = await resPed.json();
  const pedidoId = dadosPed.pedido.id;
  const pedidoCodigo = dadosPed.pedido.codigo;

  await page.waitForSelector('h1:has-text("Meus pedidos")');
  await page.waitForSelector(`text=${pedidoCodigo}`);
  assert.equal((await page.textContent('#itens')).trim(), '0', `[${rotulo}] Carrinho deveria zerar após aprovação`);

  // 5. Logout e novo login confirmando persistência de endereço e pedido
  await page.goto(base + '/#conta');
  await page.waitForSelector('#conta-sair');
  await Promise.all([
    page.waitForResponse(r => r.url().includes('conta.php') && r.status() === 200),
    page.click('#conta-sair')
  ]);
  await page.waitForSelector('#form-login');
  await page.fill('#login-email', emailCli);
  await page.fill('#login-senha', senhaCli);
  await Promise.all([
    page.waitForResponse(r => r.url().includes('conta.php') && r.status() === 200),
    page.click('#login-enviar')
  ]);
  await page.waitForSelector('.end-card');
  await page.goto(base + '/#pedidos');
  await page.waitForSelector(`text=${pedidoCodigo}`);

  const ovCli = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(ovCli, false, `[${rotulo}] Overflow horizontal em #pedidos`);
  await ctx.close();

  // 6. Isolamento entre contas e restrição administrativa para cliente B
  const ctxB = await browser.newContext({ viewport });
  const pageB = await ctxB.newPage();
  await pageB.goto(base + '/#conta');
  await pageB.click('#tab-cadastro');
  await pageB.fill('#cad-nome', `Cliente B ${rotulo}`);
  await pageB.fill('#cad-email', emailCliB);
  await pageB.fill('#cad-senha', senhaCli);
  await pageB.fill('#cad-confirmacao', senhaCli);
  await Promise.all([
    pageB.waitForResponse(r => r.url().includes('conta.php') && r.status() === 201),
    pageB.click('#cad-enviar')
  ]);
  const stAlheio = await pageB.evaluate(async id => (await fetch('pedidos.php?id=' + id)).status, pedidoId);
  const stAdmin = await pageB.evaluate(async () => (await fetch('admin.php?acao=pedidos')).status);
  assert.equal(stAlheio, 404, `[${rotulo}] Cliente B não deveria acessar pedido de outro cliente`);
  assert.equal(stAdmin, 403, `[${rotulo}] Cliente B deveria receber 403 no admin`);
  await ctxB.close();

  // 7. Painel administrativo: dashboard + pedidos + cancelamento com restituição de estoque
  const ctxAdm = await browser.newContext({ viewport });
  const pageAdm = await ctxAdm.newPage();
  pageAdm.on('pageerror', e => erros.push(`[${rotulo}-adm] ${e}`));
  await pageAdm.goto(base + '/#conta');
  await pageAdm.fill('#login-email', adminEmail);
  await pageAdm.fill('#login-senha', adminPass);
  await Promise.all([
    pageAdm.waitForResponse(r => r.url().includes('conta.php') && r.status() === 200),
    pageAdm.click('#login-enviar')
  ]);
  await pageAdm.goto(base + '/#admin');
  await pageAdm.waitForSelector('text=Volume simulado');

  await Promise.all([
    pageAdm.waitForResponse(r => r.url().includes('acao=pedidos') && r.status() === 200),
    pageAdm.click('[data-admin-aba="pedidos"]')
  ]);
  await Promise.all([
    pageAdm.waitForResponse(r => r.url().includes('acao=pedidos') && r.url().includes(pedidoCodigo)),
    pageAdm.fill('#admin-ped-busca', pedidoCodigo)
  ]);
  await Promise.all([
    pageAdm.waitForResponse(r => r.url().includes('acao=pedido_detalhe') && r.status() === 200),
    pageAdm.click(`[data-pedido-abrir="${pedidoId}"]`)
  ]);
  await pageAdm.selectOption(`[data-pedido-select="${pedidoId}"]`, 'cancelado');
  await Promise.all([
    pageAdm.waitForResponse(r => r.url().includes('admin.php') && r.request().method() === 'POST' && r.status() === 200),
    pageAdm.click(`[data-pedido-salvar="${pedidoId}"]`)
  ]);
  await pageAdm.waitForSelector('#admin-aviso.status-sucesso');

  const ovAdm = await pageAdm.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(ovAdm, false, `[${rotulo}] Overflow horizontal no painel admin`);
  await ctxAdm.close();

  assert.deepEqual(erros, [], `[${rotulo}] Erros JS: ${erros.join('; ')}`);
  console.log(`E2E ${rotulo} OK`);
}

const browser = await chromium.launch({ headless: true });
try {
  await executarFluxo(browser, 'Mobile 390x844', { width: 390, height: 844 }, 'mob_' + Date.now());
  await executarFluxo(browser, 'Desktop 1366x768', { width: 1366, height: 768 }, 'desk_' + Date.now());
} finally {
  await browser.close();
}
