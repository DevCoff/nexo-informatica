'use strict';
const $ = seletor => document.querySelector(seletor);
const tela = $('#conteudo');
const modal = $('#detalhe');
const busca = $('#busca');
const moeda = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
const dinheiro = valor => moeda.format(valor / 100);
const menu = $('#menu');
const abrir = $('#abrir');
const caminhos = {
  menu:'M3 5H21M3 12H21M3 19H16',
  fechar:'M5 5L19 19M19 5L5 19',
  pedidos:'M3 7L12 2L21 7V17L12 22L3 17ZM3 7L12 12L21 7M12 12V22M7.5 4.5L16.5 9.5',
  sobre:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 11V17M12 7V7.3',
  faq:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M9.5 9.2A2.6 2.6 0 0 1 14.6 10C14.6 11.7 12 12.1 12 14M12 17.3V17.6',
  contato:'M4 5H20A2 2 0 0 1 22 7V17A2 2 0 0 1 20 19H4A2 2 0 0 1 2 17V7A2 2 0 0 1 4 5ZM2 7L12 13L22 7',
  privacidade:'M12 3L19 6V11C19 16 15.8 19.8 12 21C8.2 19.8 5 16 5 11V6L12 3ZM12 9V13M12 16V16.3',
  conta:'M12 12A4 4 0 1 0 12 4A4 4 0 1 0 12 12M4 20C4 16.5 7.5 14.5 12 14.5C16.5 14.5 20 16.5 20 20',
  admin:'M12 3L20 7V12C20 16.5 16.8 20.4 12 21.5C7.2 20.4 4 16.5 4 12V7L12 3ZM9.5 12L11.2 13.7L14.8 10.2',
  instalar:'M12 3V15M12 15L7 10M12 15L17 10M4 19H20',
  inicio:'M3 11L12 3L21 11V21H15V14H9V21H3Z',
  catalogo:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
  buscar:'M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10M16 16L22 22',
  salvos:'M12 21L3 12C-2 4 7 0 12 6C17 0 26 4 21 12Z',
  carrinho:'M2 3H5L8 16H19L22 7H6M10 20A1 1 0 1 1 8 20A1 1 0 1 1 10 20M19 20A1 1 0 1 1 17 20A1 1 0 1 1 19 20',
  Periféricos:'M5 10A7 7 0 0 1 19 10V15A7 7 0 0 1 5 15ZM12 4V10',
  Componentes:'M5 5H19V19H5ZM9 9H15V15H9ZM9 2V5M15 2V5M9 19V22M15 19V22M2 9H5M2 15H5M19 9H22M19 15H22',
  Equipamentos:'M2 4H22V17H2ZM12 17V21M7 21H17',
  Acessórios:'M6 2V6M12 2V6M3 6H15V9A6 6 0 0 1 3 9ZM9 15V17Q9 22 15 22Q21 22 21 15'
};
function icone(nome) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${caminhos[nome]}"/></svg>`;
}
document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin',icone(el.dataset.icon)));
let produtos = [], categorias = [], categoria = '', ordem = '', timer, focoModal = null, produtoModal = null, qtdModal = 1, favoritosConta = null, rotaAnterior = '', scrollCatalogo = 0;
const estado = {sacola:{}, favoritos:[], pedidos:[]};
const favoritosAtivos = () => favoritosConta ?? estado.favoritos;
function atualizarMenuConta() {
  const el = $('#menu-conta');
  const adminLink = $('#menu-admin');
  if (!window.NexoConta) return;
  const { autenticado, usuario } = window.NexoConta.estadoSessao();
  if (el) el.textContent = autenticado && usuario ? usuario.nome.split(' ')[0] : '';
  if (adminLink) adminLink.hidden = !(autenticado && usuario?.papel === 'admin');
}
try {
  const salvo = JSON.parse(localStorage.getItem('nexo-v1'));
  if (salvo && typeof salvo === 'object') {
    if (salvo.sacola && typeof salvo.sacola === 'object' && !Array.isArray(salvo.sacola)) estado.sacola = salvo.sacola;
    if (Array.isArray(salvo.favoritos)) estado.favoritos = salvo.favoritos.filter(Number.isInteger);
    if (Array.isArray(salvo.pedidos)) estado.pedidos = salvo.pedidos;
  }
} catch {}
const rota = () => location.hash.slice(1) || 'inicio';
const lista = () => produtos.filter(p => estado.sacola[p.id] > 0);
const total = () => lista().reduce((s,p) => s + p.centavos * estado.sacola[p.id], 0);
function avisar(msg) {
  $('#aviso').textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => $('#aviso').textContent='',2000);
}
function salvar() {
  const totalItens = lista().reduce((s,p) => s + estado.sacola[p.id], 0);
  const badge = $('#itens');
  const anterior = badge.textContent;
  badge.textContent = totalItens;
  if (anterior !== '' && anterior !== String(totalItens) && badge.classList) {
    badge.classList.remove('pulso');
    void badge.offsetWidth;
    badge.classList.add('pulso');
  }
  const menuItens = $('#menu-itens');
  if (menuItens) menuItens.textContent = totalItens;
  try { localStorage.setItem('nexo-v1',JSON.stringify(estado)); }
  catch { avisar('Os dados ficarão apenas nesta aba.'); }
}
function texto(s) {
  const el = document.createElement('span');
  el.textContent = s;
  return el.innerHTML.replaceAll('"','&quot;');
}
function foto(p, prioridade = false) {
  const carga = prioridade ? 'loading="eager" fetchpriority="high"' : 'loading="lazy" decoding="async"';
  return `<img src="img/${encodeURIComponent(p.imagem)}.svg" alt="" width="240" height="180" ${carga}>`;
}
function skeletonCatalogo() {
  return `<section class="skeleton-hero" aria-hidden="true"></section>
    <div class="categorias" aria-hidden="true">${'<div class="sk-cat"></div>'.repeat(4)}</div>
    <div class="grade skeleton-grade" aria-busy="true" aria-label="Carregando catálogo">
      ${'<div class="card skeleton-card" aria-hidden="true"><div class="sk-img"></div><div class="sk-linha sk-curta"></div><div class="sk-linha"></div><div class="sk-linha sk-media"></div></div>'.repeat(4)}
    </div>`;
}
function cartao(p) {
  return `<article class="card">
    <button class="fav" data-fav="${p.id}" aria-label="Favoritar ${texto(p.nome)}" aria-pressed="${favoritosAtivos().includes(p.id)}">${icone('salvos')}</button>
    <button class="foto" data-ver="${p.id}" aria-label="Detalhes de ${texto(p.nome)}">${foto(p)}</button>
    <small>${texto(p.categoria)}</small><h3><button data-ver="${p.id}">${texto(p.nome)}</button></h3>
    <p>${texto(p.descricao)}</p>
    <div class="flex"><span class="preco">${dinheiro(p.centavos)}</span>
    <button class="add" aria-label="Adicionar ${texto(p.nome)}" data-add="${p.id}">${icone('carrinho')}</button></div></article>`;
}
function grade(itens) {return '<div class="grade">'+itens.map(cartao).join('')+'</div>';}
function painel(titulo,corpo) {
  tela.innerHTML = `<section class="painel"><h1>${titulo}</h1>${corpo}<a class="link" href="#catalogo">Voltar ao catálogo</a></section>`;
}
function inicio() {
  const destaque = produtos.find(p => p.id === 1 && p.estoque > 0)
    || produtos.find(p => p.estoque > 0)
    || produtos[0];
  let banner;
  if (destaque && destaque.id === 1) {
    banner = `<section class="hero"><small>Headphone Orbit</small>
      <h1>Seu som,<br>sem fios.</h1><p>Até 40 h de bateria</p>
      <button class="principal" data-ver="1">Ver produto →</button><img src="img/fone.svg" alt="" width="360" height="270" loading="eager" fetchpriority="high"></section>`;
  } else if (destaque) {
    banner = `<section class="hero"><small>${texto(destaque.categoria)}</small>
      <h1>${texto(destaque.nome)}</h1><p>${texto(destaque.descricao)}</p>
      <button class="principal" data-ver="${destaque.id}">Ver produto →</button>${foto(destaque, true)}</section>`;
  } else {
    banner = `<section class="hero"><small>Nexo Informática</small>
      <h1>Tecnologia,<br>sem complicação.</h1><p>Catálogo em atualização no momento.</p>
      <a class="acao principal" href="#sobre">Sobre a Nexo →</a><img src="img/fone.svg" alt="" width="360" height="270" loading="eager" fetchpriority="high"></section>`;
  }
  const vitrine = produtos.length
    ? `<div class="categorias">${categorias.map(c=>`<button data-cat="${texto(c)}">${icone(c)}${texto(c)}</button>`).join('')}</div>
      <div class="flex titulo"><h2>Em destaque</h2><a href="#catalogo">Ver todos →</a></div>${grade(produtos.slice(0,8))}`
    : '<p class="titulo">Nenhum produto disponível no catálogo no momento.</p>';
  tela.innerHTML = banner + vitrine;
}
const normalizar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function catalogo() {
  const termo = normalizar(busca.value);
  const itens = produtos.filter(p => (!categoria || p.categoria===categoria) &&
    normalizar([p.nome,p.descricao,p.categoria].join(' ')).includes(termo));
  if (ordem) itens.sort((a,b)=> (a.centavos-b.centavos)*(ordem==='asc'?1:-1));
  tela.innerHTML = `<div class="flex titulo"><h1>Produtos</h1><span aria-live="polite">${itens.length} de ${produtos.length}</span></div>
    <div class="filtros"><select id="categoria" aria-label="Categoria"><option value="">Todas as categorias</option>
    ${categorias.map(c=>`<option>${texto(c)}</option>`).join('')}</select>
    <select id="ordem" aria-label="Ordenar por preço"><option value="">Destaques</option><option value="asc">Menor preço</option><option value="desc">Maior preço</option></select>
    <button data-limpar>Limpar filtros</button></div>
    ${itens.length?grade(itens):'<p>Nenhum produto encontrado. Tente outro termo ou limpe os filtros.</p>'}`;
  $('#categoria').value = categoria;
  $('#ordem').value = ordem;
}
function carrinho() {
  if (!lista().length) return painel('Carrinho','<p>Seu carrinho está vazio.</p>');
  const linhas = lista().map(p=>`<div class="item">${foto(p)}<div><strong>${texto(p.nome)}</strong><br>${dinheiro(p.centavos*estado.sacola[p.id])}</div>
    <div class="qtd"><button aria-label="Diminuir ${texto(p.nome)}" data-menos="${p.id}">−</button>${estado.sacola[p.id]}<button aria-label="Aumentar ${texto(p.nome)}" data-add="${p.id}">+</button></div></div>`).join('');
  painel('Carrinho',linhas+`<div class="flex total">Total <strong>${dinheiro(total())}</strong></div>
    <a class="acao principal" href="#revisao">Revisar pedido</a><p>Simulação sem cobrança ou envio.</p>`);
}
async function recarregarCatalogoOnline() {
  if (document.body.dataset.modo === 'portatil') return;
  const res = await fetch(document.body.dataset.catalogo || 'produtos.json');
  if (res.ok) {
    const novos = await res.json();
    if (favoritosConta !== null && window.NexoConta) {
      const sess = await window.NexoConta.carregarSessao();
      if (sess.autenticado) favoritosConta = sess.favoritos;
    }
    sincronizarCatalogo(novos);
  }
}
function modoOnlineAtivo() {
  return document.body.dataset.modo !== 'portatil'
    && Boolean(window.NexoConta?.estadoSessao?.().bancoDisponivel)
    && Boolean(window.NexoPedidos);
}
function revisao() {
  if (!lista().length) return carrinho();
  if (modoOnlineAtivo()) {
    window.NexoPedidos.montarCheckout(tela, {
      obterItensCarrinho: () => lista().map(p => ({ ...p, quantidade: estado.sacola[p.id] })),
      obterTotal: total,
      mostrarCarrinhoVazio: carrinho,
      limparSacola: () => { estado.sacola = {}; salvar(); },
      recarregarCatalogo: recarregarCatalogoOnline
    });
    return;
  }
  painel('Revisar pedido (demonstração local)',lista().map(p=>`<p>${estado.sacola[p.id]} × ${texto(p.nome)} · ${dinheiro(estado.sacola[p.id]*p.centavos)}</p>`).join('')+
    `<strong>Total de ${dinheiro(total())}</strong><p>Demonstração offline salva apenas neste navegador. Nenhum pagamento será feito e nenhum pedido será enviado ao servidor.</p>
    <a href="#carrinho" class="link">Editar carrinho</a><button class="principal" data-confirmar>Confirmar simulação local</button><br>`);
}
function pedidos() {
  if (modoOnlineAtivo()) {
    window.NexoPedidos.montarPedidos(tela, {
      obterPedidosLocais: () => estado.pedidos
    });
    return;
  }
  painel('Pedidos de demonstração local',
    '<p>Simulações armazenadas apenas neste navegador (modo portátil/offline, sem vínculo com banco de dados).</p>' +
    (estado.pedidos.map(p=>`<strong>${texto(p.data)} · ${dinheiro(p.total)}</strong><p>${texto(p.resumo)}</p>`).join('')||'<p>Nenhum pedido simulado neste navegador.</p>'));
}
function render() {
  document.querySelectorAll('nav a, #menu a[href^="#"]').forEach(a=>{
    if (a.hash === '#' + rota()) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  switch(rota()) {
    case 'catalogo': return catalogo();
    case 'carrinho': return carrinho();
    case 'revisao': return revisao();
    case 'pedidos': return pedidos();
    case 'salvos':
      tela.innerHTML='<h1 class="titulo">Favoritos</h1>'+grade(produtos.filter(p=>favoritosAtivos().includes(p.id)));
      if (!tela.querySelector('.card')) painel('Favoritos','<p>Toque no coração de um produto para salvá-lo aqui.</p>');
      return;
    case 'sobre':
      tela.innerHTML = window.NexoInstitucional ? window.NexoInstitucional.sobre() : '';
      return;
    case 'faq':
      tela.innerHTML = window.NexoInstitucional ? window.NexoInstitucional.faq() : '';
      return;
    case 'privacidade':
      tela.innerHTML = window.NexoInstitucional ? window.NexoInstitucional.privacidade() : '';
      return;
    case 'contato':
      if (window.NexoContato) {
        tela.innerHTML = window.NexoContato.render();
        window.NexoContato.vincular(tela);
      }
      return;
    case 'conta':
      if (window.NexoConta) {
        const hooksConta = {
          reRender: () => { atualizarMenuConta(); render(); },
          atualizarMenuConta,
          temItensCarrinho: () => lista().length > 0,
          obterFavoritosLocais: () => [...estado.favoritos],
          aoEntrar: listaFavs => {
            favoritosConta = listaFavs;
            estado.favoritos = [];
            salvar();
            atualizarMenuConta();
          },
          aoSair: (confirmado = true) => {
            favoritosConta = null;
            estado.favoritos = [];
            salvar();
            atualizarMenuConta();
            if (confirmado) avisar('Você saiu da sua conta.');
          }
        };
        tela.innerHTML = window.NexoConta.render(hooksConta);
        window.NexoConta.vincular(tela, hooksConta);
      }
      return;
    case 'admin':
      if (window.NexoAdmin) {
        window.NexoAdmin.montar(tela, {
          recarregarCatalogo: recarregarCatalogoOnline
        });
      }
      return;
    default: inicio();
  }
}
function sincronizarCatalogo(novosProdutos) {
  produtos = novosProdutos;
  categorias = [...new Set(produtos.map(p => p.categoria))];
  const porId = new Map(produtos.map(p => [p.id, p]));
  for (const id of Object.keys(estado.sacola)) {
    const p = porId.get(Number(id));
    if (!p || p.estoque <= 0 || estado.sacola[id] <= 0) delete estado.sacola[id];
    else estado.sacola[id] = Math.min(p.estoque, estado.sacola[id]);
  }
  estado.favoritos = estado.favoritos.filter(id => porId.has(id));
  if (favoritosConta !== null) {
    favoritosConta = favoritosConta.filter(id => porId.has(id));
  }
  $('#atalhos').innerHTML = categorias.map(c =>
    `<button data-cat="${texto(c)}">${icone(c)}${texto(c)}<span>${produtos.filter(p => p.categoria === c).length}</span></button>`
  ).join('');
  salvar();
}
function alterar(id,delta) {
  const produto = produtos.find(p=>p.id===id);
  if (!produto) return;
  const qtd = (estado.sacola[id]||0)+delta;
  if (!Number.isInteger(qtd)) return;
  if (produto.estoque <= 0 && delta > 0) return avisar('Produto sem estoque disponível');
  if (qtd>produto.estoque) return avisar('Limite em estoque: '+produto.estoque);
  if(qtd>0) estado.sacola[id]=qtd;
  else delete estado.sacola[id];
  salvar();
  if (rota()==='carrinho') carrinho();
  else if (delta > 1) avisar(delta + ' unidades adicionadas ao carrinho');
  else avisar('Produto adicionado ao carrinho');
}
function abrirDetalhe(p) {
  produtoModal = p;
  const noCarrinho = estado.sacola[p.id] || 0;
  const restante = Math.max(0, p.estoque - noCarrinho);
  qtdModal = restante > 0 ? 1 : 0;
  const specs = p.descricao.split(/,\s+/).map(s => s.trim()).filter(Boolean);
  const estoqueTexto = p.estoque === 0
    ? 'Produto sem estoque no momento'
    : restante === 0
      ? `${p.estoque} unidades em estoque · limite atingido no carrinho`
      : noCarrinho > 0
        ? `${p.estoque} unidades em estoque (${noCarrinho} no carrinho)`
        : `${p.estoque} unidades em estoque`;
  const favoritado = favoritosAtivos().includes(p.id);
  modal.innerHTML = `<button type="button" class="fechar" autofocus aria-label="Fechar" data-fechar>✕</button>
    <div class="detalhe-midia">${foto(p)}</div>
    <small>${texto(p.categoria)}</small>
    <h2>${texto(p.nome)}</h2>
    <strong class="preco">${dinheiro(p.centavos)}</strong>
    <p class="detalhe-desc">${texto(p.descricao)}</p>
    <div class="detalhe-specs">
      <h3>Especificações disponíveis</h3>
      <ul>
        <li>Código: NEXO-${String(p.id).padStart(3, '0')}</li>
        <li>Categoria: ${texto(p.categoria)}</li>
        ${specs.map(s => `<li>${texto(s)}</li>`).join('')}
      </ul>
    </div>
    <p class="detalhe-estoque" id="modal-estoque" aria-live="polite">${estoqueTexto}</p>
    <div class="detalhe-compra">
      <span>Quantidade</span>
      <div class="qtd" role="group" aria-label="Selecionar quantidade">
        <button type="button" aria-label="Diminuir quantidade" data-modal-qtd="-1" ${restante === 0 ? 'disabled' : ''}>−</button>
        <span id="modal-qtd" aria-live="polite">${qtdModal}</span>
        <button type="button" aria-label="Aumentar quantidade" data-modal-qtd="1" ${restante === 0 ? 'disabled' : ''}>+</button>
      </div>
    </div>
    <div class="detalhe-acoes">
      <button type="button" class="principal" data-add="${p.id}" data-origem="modal" ${restante === 0 ? 'disabled' : ''}>${restante === 0 ? 'Limite em estoque atingido' : 'Adicionar ao carrinho'}</button>
      <button type="button" class="fav fav-modal" data-fav="${p.id}" aria-label="Favoritar ${texto(p.nome)}" aria-pressed="${favoritado}">${icone('salvos')}</button>
    </div>`;
  modal.showModal();
}
function clicouFora(dialogo, e) {
  if (e.target !== dialogo || (!e.clientX && !e.clientY)) return false;
  const r = dialogo.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}
abrir.onclick = () => {
  menu.showModal();
  abrir.setAttribute('aria-expanded','true');
};
menu.onclose = () => {
  abrir.setAttribute('aria-expanded','false');
  abrir.focus?.();
};
$('#fechar-menu').onclick = () => menu.close();
menu.onclick = e => {
  const link = e.target.closest('a');
  if (link) {
    menu.close();
    if (link.hash === '#catalogo') escolherCategoria('');
    else if (link.hash === location.hash) window.scrollTo(0,0);
  }
  if (clicouFora(menu, e)) menu.close();
};
modal.onclick = e => {
  if (clicouFora(modal, e)) modal.close();
};
modal.onclose = () => {
  if (focoModal?.isConnected) focoModal.focus?.();
  focoModal = null;
  produtoModal = null;
};

function escolherCategoria(nome) {
  busca.value = ordem = '';
  categoria = nome;
  scrollCatalogo = 0;
  if (rota() !== 'catalogo') location.hash = 'catalogo';
  else { catalogo(); window.scrollTo(0,0); }
}

document.addEventListener('click', e=>{
  const botao = e.target.closest('button');
  if(!botao) return;
  const d = botao.dataset;
  if('recarregar' in d) { location.reload(); return; }
  if(!produtos.length) return;
  if(d.ver) {
    const p = produtos.find(p=>p.id===Number(d.ver));
    if (!p) return;
    focoModal = botao;
    abrirDetalhe(p);
  }
  if(d.modalQtd && produtoModal) {
    const delta = Number(d.modalQtd);
    const restante = Math.max(0, produtoModal.estoque - (estado.sacola[produtoModal.id] || 0));
    const avisoEstoque = $('#modal-estoque');
    if (restante === 0 || (delta > 0 && qtdModal >= restante)) {
      const msg = 'Limite em estoque: ' + produtoModal.estoque;
      if (avisoEstoque) {
        avisoEstoque.textContent = msg;
        avisoEstoque.classList?.add?.('detalhe-limite');
      }
      return avisar(msg);
    }
    qtdModal = Math.max(1, Math.min(restante, qtdModal + delta));
    const visor = $('#modal-qtd');
    if (visor) visor.textContent = qtdModal;
    if (avisoEstoque) {
      const noCarrinho = estado.sacola[produtoModal.id] || 0;
      avisoEstoque.textContent = noCarrinho > 0
        ? `${produtoModal.estoque} unidades em estoque (${noCarrinho} no carrinho)`
        : `${produtoModal.estoque} unidades em estoque`;
      avisoEstoque.classList?.remove?.('detalhe-limite');
    }
    return;
  }
  const passoAdd = d.add ? (d.origem === 'modal' ? qtdModal : 1) : -1;
  if('fechar' in d || d.add) modal.close();
  if(d.add || d.menos) {
    if (passoAdd !== 0) alterar(Number(d.add||d.menos), passoAdd);
  }
  if(d.fav) {
    const id = Number(d.fav);
    if (favoritosConta !== null && window.NexoConta) {
      const anterior = [...favoritosConta];
      const ativo = !favoritosConta.includes(id);
      favoritosConta = ativo ? [...favoritosConta, id] : favoritosConta.filter(n => n !== id);
      document.querySelectorAll(`button[data-fav="${id}"]`).forEach(el => el.setAttribute('aria-pressed', ativo));
      if (rota() === 'salvos') render();
      window.NexoConta.alternarFavoritoRemoto(id).then(res => {
        if (res.ok) {
          favoritosConta = res.favoritos;
        } else {
          favoritosConta = anterior;
          avisar(res.mensagem || 'Não foi possível salvar favorito.');
        }
        const estadoFinal = favoritosAtivos().includes(id);
        document.querySelectorAll(`button[data-fav="${id}"]`).forEach(el => el.setAttribute('aria-pressed', estadoFinal));
        if (rota() === 'salvos') render();
      });
    } else {
      const ids = estado.favoritos;
      estado.favoritos = ids.includes(id) ? ids.filter(n => n !== id) : [...ids, id];
      const ativo = estado.favoritos.includes(id);
      botao.setAttribute('aria-pressed', ativo);
      document.querySelectorAll(`button[data-fav="${id}"]`).forEach(el => el.setAttribute('aria-pressed', ativo));
      salvar();
      if (rota() === 'salvos') render();
    }
  }
  if(d.cat) { menu.close(); escolherCategoria(d.cat); }
  if('limpar' in d) { busca.value=categoria=ordem=''; catalogo(); }
  if('confirmar' in d && lista().length) {
    estado.pedidos.unshift({data:new Date().toLocaleString('pt-BR'),total:total(),
      resumo:lista().map(p=>estado.sacola[p.id]+' × '+p.nome).join(', ')});
    estado.sacola={}; salvar(); location.hash='pedidos';
  }
});
busca.oninput=()=>{ if(!produtos.length) return; if(rota()!=="catalogo") location.hash="catalogo"; else {catalogo();window.scrollTo(0,0);} };
busca.onkeydown=e=>{
  if(e.key==='Enter'){
    e.preventDefault();
    if(produtos.length && rota()!=='catalogo') location.hash='catalogo';
    busca.blur();
  }
};
tela.onchange=e=>{
  if(e.target.id!=='categoria' && e.target.id!=='ordem') return;
  categoria=$('#categoria').value; ordem=$('#ordem').value; catalogo();
  $('#'+e.target.id).focus();
};
window.onhashchange=()=>{
  if (rotaAnterior === 'catalogo') scrollCatalogo = window.scrollY || 0;
  modal.close(); menu.close();
  const destino = rota();
  if(destino!=='catalogo') busca.value=categoria=ordem='';
  render();
  if (destino === 'catalogo' && scrollCatalogo > 0) window.scrollTo(0, scrollCatalogo);
  else window.scrollTo(0,0);
  rotaAnterior = destino;
};
window.addEventListener?.('pageshow', e => {
  if (e.persisted && produtos.length) {
    atualizarMenuConta();
    render();
  }
});
window.NexoAvisar = avisar;
window.NexoRecarregarCatalogo = recarregarCatalogoOnline;
async function carregar(){
  if (window.NexoPwa) window.NexoPwa.inicializar();
  if (window.NexoConta?.iniciarSincronizacaoAbas) {
    window.NexoConta.iniciarSincronizacaoAbas(() => {
      favoritosConta = null;
      estado.favoritos = [];
      salvar();
      atualizarMenuConta();
      if (produtos.length) render();
    });
  }
  if (document.body?.dataset?.modo !== 'portatil' && !produtos.length) {
    tela.innerHTML = skeletonCatalogo();
  }
  try{
    const res=await fetch(document.body.dataset.catalogo || "produtos.json");
    if(!res.ok) throw Error('HTTP ' + res.status);
    produtos=await res.json();
    if (window.NexoConta) {
      const sess = await window.NexoConta.carregarSessao();
      if (sess.autenticado) favoritosConta = sess.favoritos;
      atualizarMenuConta();
    }
    sincronizarCatalogo(produtos);
    rotaAnterior = rota();
    render();
  }catch(erro){
    const semRede = Boolean(window.NexoPwa?.estaOffline?.());
    if (semRede) {
      window.NexoPwa?.atualizarBarraRede(false);
      tela.innerHTML = '<section class="painel institucional"><h1>Sem conexão com a internet</h1><p>Não foi possível carregar o catálogo atualizado. Seu carrinho local continua preservado.</p><button type="button" class="principal" data-recarregar>Tentar novamente</button></section>';
    } else {
      tela.innerHTML = '<section class="painel institucional"><h1>Serviço temporariamente indisponível</h1><p>O servidor não respondeu ao carregar o catálogo. Atualize a página para tentar novamente.</p><button type="button" class="principal" data-recarregar>Tentar novamente</button></section>';
    }
  }
}
carregar();
