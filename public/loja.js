'use strict';
const $ = seletor => document.querySelector(seletor);
const tela = $('#conteudo');
const modal = $('#detalhe');
const busca = $('#busca');
const menu = $('#menu');
const abrir = $('#abrir');
const vitrine = window.NexoVitrine;
const detalhe = window.NexoDetalhe;
const sacolaApi = window.NexoCarrinho;

vitrine.aplicarIcones(document);

let produtos = [], categorias = [], categoria = '', ordem = '', timer;
let qtdModal = 1, favoritosConta = null, rotaAnterior = '', scrollCatalogo = 0;
const estado = sacolaApi.carregarEstadoLocal();
const favoritosAtivos = () => favoritosConta ?? estado.favoritos;
const rota = () => location.hash.slice(1) || 'inicio';
const lista = () => sacolaApi.listarSacola(produtos, estado.sacola);
const total = () => sacolaApi.totalSacola(produtos, estado.sacola);

function avisar(msg) {
  $('#aviso').textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => { $('#aviso').textContent = ''; }, 2000);
}

function salvar() {
  sacolaApi.salvarEstadoLocal(estado, sacolaApi.contarItens(produtos, estado.sacola), avisar);
}

function atualizarMenuConta() {
  const el = $('#menu-conta');
  const adminLink = $('#menu-admin');
  if (!window.NexoConta) return;
  const { autenticado, usuario } = window.NexoConta.estadoSessao();
  if (el) el.textContent = autenticado && usuario ? usuario.nome.split(' ')[0] : '';
  if (adminLink) adminLink.hidden = !(autenticado && usuario?.papel === 'admin');
}

function painel(titulo, corpo) {
  tela.innerHTML = `<section class="painel"><h1>${titulo}</h1>${corpo}<a class="link" href="#catalogo">Voltar ao catálogo</a></section>`;
}

function inicio() {
  tela.innerHTML = vitrine.renderInicio(produtos, categorias, favoritosAtivos());
}

function catalogo() {
  tela.innerHTML = vitrine.renderCatalogo(produtos, categorias, favoritosAtivos(), {
    termo: busca.value,
    categoria,
    ordem,
  });
  $('#categoria').value = categoria;
  $('#ordem').value = ordem;
}

function carrinho() {
  painel('Carrinho', sacolaApi.renderCarrinho(lista(), estado.sacola, total()));
}

async function recarregarCatalogoOnline() {
  if (document.body.dataset.modo === 'portatil') return;
  const res = await fetch(document.body.dataset.catalogo || 'produtos.json');
  if (!res.ok) return;
  const novos = await res.json();
  if (favoritosConta !== null && window.NexoConta) {
    const sess = await window.NexoConta.carregarSessao();
    if (sess.autenticado) favoritosConta = sess.favoritos;
  }
  sincronizarCatalogo(novos);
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
      limparSacola: itensConfirmados => {
        if (Array.isArray(itensConfirmados) && itensConfirmados.length) {
          sacolaApi.consumirItens(estado.sacola, itensConfirmados);
        } else {
          estado.sacola = {};
        }
        salvar();
        if (rota() === 'carrinho') carrinho();
      },
      recarregarCatalogo: recarregarCatalogoOnline,
    });
    return;
  }
  painel('Revisar pedido (demonstração local)', sacolaApi.renderRevisaoOffline(lista(), estado.sacola, total()));
}

function pedidos() {
  if (modoOnlineAtivo()) {
    window.NexoPedidos.montarPedidos(tela, { obterPedidosLocais: () => estado.pedidos });
    return;
  }
  painel('Pedidos de demonstração local', sacolaApi.renderPedidosOffline(estado.pedidos));
}

function criarHooksConta() {
  return {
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
    },
  };
}

function render() {
  document.querySelectorAll('nav a, #menu a[href^="#"]').forEach(a => {
    if (a.hash === '#' + rota()) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  switch (rota()) {
    case 'catalogo': return catalogo();
    case 'carrinho': return carrinho();
    case 'revisao': return revisao();
    case 'pedidos': return pedidos();
    case 'salvos': {
      const favs = favoritosAtivos();
      tela.innerHTML = '<h1 class="titulo">Favoritos</h1>' + vitrine.grade(produtos.filter(p => favs.includes(p.id)), favs);
      if (!tela.querySelector('.card')) painel('Favoritos', '<p>Toque no coração de um produto para salvá-lo aqui.</p>');
      return;
    }
    case 'sobre': tela.innerHTML = window.NexoInstitucional ? window.NexoInstitucional.sobre() : ''; return;
    case 'faq': tela.innerHTML = window.NexoInstitucional ? window.NexoInstitucional.faq() : ''; return;
    case 'privacidade': tela.innerHTML = window.NexoInstitucional ? window.NexoInstitucional.privacidade() : ''; return;
    case 'contato':
      if (window.NexoContato) { tela.innerHTML = window.NexoContato.render(); window.NexoContato.vincular(tela); }
      return;
    case 'conta':
      if (window.NexoConta) {
        const hooks = criarHooksConta();
        tela.innerHTML = window.NexoConta.render(hooks);
        window.NexoConta.vincular(tela, hooks);
      }
      return;
    case 'admin':
      if (window.NexoAdmin) window.NexoAdmin.montar(tela, { recarregarCatalogo: recarregarCatalogoOnline });
      return;
    default: inicio();
  }
}

function sincronizarCatalogo(novosProdutos) {
  produtos = novosProdutos;
  categorias = [...new Set(produtos.map(p => p.categoria))];
  favoritosConta = sacolaApi.sincronizarEstado(produtos, estado, favoritosConta);
  $('#atalhos').innerHTML = vitrine.renderAtalhos(produtos, categorias);
  salvar();
}

function alterar(id, delta) {
  const produto = produtos.find(p => p.id === id);
  if (!produto) return;
  const qtd = (estado.sacola[id] || 0) + delta;
  if (!Number.isInteger(qtd)) return;
  if (produto.estoque <= 0 && delta > 0) return avisar('Produto sem estoque disponível');
  if (qtd > produto.estoque) return avisar('Limite em estoque: ' + produto.estoque);
  if (qtd > 0) estado.sacola[id] = qtd;
  else delete estado.sacola[id];
  salvar();
  if (rota() === 'carrinho') carrinho();
  else if (delta > 1) avisar(delta + ' unidades adicionadas ao carrinho');
  else avisar('Produto adicionado ao carrinho');
}

function alternarFavorito(id, botao) {
  if (favoritosConta !== null && window.NexoConta) {
    const anterior = [...favoritosConta];
    const ativo = !favoritosConta.includes(id);
    favoritosConta = ativo ? [...favoritosConta, id] : favoritosConta.filter(n => n !== id);
    document.querySelectorAll(`button[data-fav="${id}"]`).forEach(el => el.setAttribute('aria-pressed', ativo));
    if (rota() === 'salvos') render();
    window.NexoConta.alternarFavoritoRemoto(id).then(res => {
      if (res.ok) favoritosConta = res.favoritos;
      else { favoritosConta = anterior; avisar(res.mensagem || 'Não foi possível salvar favorito.'); }
      const estadoFinal = favoritosAtivos().includes(id);
      document.querySelectorAll(`button[data-fav="${id}"]`).forEach(el => el.setAttribute('aria-pressed', estadoFinal));
      if (rota() === 'salvos') render();
    });
    return;
  }
  const ids = estado.favoritos;
  estado.favoritos = ids.includes(id) ? ids.filter(n => n !== id) : [...ids, id];
  const ativo = estado.favoritos.includes(id);
  botao.setAttribute('aria-pressed', ativo);
  document.querySelectorAll(`button[data-fav="${id}"]`).forEach(el => el.setAttribute('aria-pressed', ativo));
  salvar();
  if (rota() === 'salvos') render();
}

function escolherCategoria(nome) {
  busca.value = ordem = '';
  categoria = nome;
  scrollCatalogo = 0;
  if (rota() !== 'catalogo') location.hash = 'catalogo';
  else { catalogo(); window.scrollTo(0, 0); }
}

abrir.onclick = () => { menu.showModal(); abrir.setAttribute('aria-expanded', 'true'); };
menu.onclose = () => { abrir.setAttribute('aria-expanded', 'false'); abrir.focus?.(); };
$('#fechar-menu').onclick = () => menu.close();
menu.onclick = e => {
  const link = e.target.closest('a');
  if (link) {
    menu.close();
    if (link.hash === '#catalogo') escolherCategoria('');
    else if (link.hash === location.hash) window.scrollTo(0, 0);
  }
  if (detalhe.clicouFora(menu, e)) menu.close();
};
detalhe.vincularModal(modal);

document.addEventListener('click', e => {
  const botao = e.target.closest('button');
  if (!botao) return;
  const d = botao.dataset;
  if ('recarregar' in d) { location.reload(); return; }
  if (!produtos.length) return;
  if (d.ver) {
    const p = produtos.find(item => item.id === Number(d.ver));
    if (!p) return;
    qtdModal = detalhe.abrir(modal, p, {
      noCarrinho: estado.sacola[p.id] || 0,
      favoritado: favoritosAtivos().includes(p.id),
      origem: botao,
    });
  }
  if (d.modalQtd && detalhe.produtoAberto()) {
    const p = detalhe.produtoAberto();
    qtdModal = detalhe.ajustarQuantidade(Number(d.modalQtd), qtdModal, estado.sacola[p.id] || 0, avisar);
    return;
  }
  const passoAdd = d.add ? (d.origem === 'modal' ? qtdModal : 1) : -1;
  if ('fechar' in d || d.add) modal.close();
  if ((d.add || d.menos) && passoAdd !== 0) alterar(Number(d.add || d.menos), passoAdd);
  if (d.fav) alternarFavorito(Number(d.fav), botao);
  if (d.cat) { menu.close(); escolherCategoria(d.cat); }
  if ('limpar' in d) { busca.value = categoria = ordem = ''; catalogo(); }
  if ('confirmar' in d && lista().length) {
    sacolaApi.registrarPedidoLocal(estado, lista(), total());
    salvar();
    location.hash = 'pedidos';
  }
});

busca.oninput = () => {
  if (!produtos.length) return;
  if (rota() !== 'catalogo') location.hash = 'catalogo';
  else { catalogo(); window.scrollTo(0, 0); }
};
busca.onkeydown = e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (produtos.length && rota() !== 'catalogo') location.hash = 'catalogo';
    busca.blur();
  }
};
tela.onchange = e => {
  if (e.target.id !== 'categoria' && e.target.id !== 'ordem') return;
  categoria = $('#categoria').value;
  ordem = $('#ordem').value;
  catalogo();
  $('#' + e.target.id).focus();
};
window.onhashchange = () => {
  if (rotaAnterior === 'catalogo') scrollCatalogo = window.scrollY || 0;
  modal.close();
  menu.close();
  const destino = rota();
  if (destino !== 'catalogo') busca.value = categoria = ordem = '';
  render();
  if (destino === 'catalogo' && scrollCatalogo > 0) window.scrollTo(0, scrollCatalogo);
  else window.scrollTo(0, 0);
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

async function carregar() {
  if (window.NexoPwa) window.NexoPwa.inicializar();
  if (window.NexoConta?.registrarLimpezaAoSair) {
    window.NexoConta.registrarLimpezaAoSair(() => {
      window.NexoPedidos?.limparCache?.();
      window.NexoAdmin?.limparEstado?.();
    });
  }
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
    tela.innerHTML = vitrine.skeletonCatalogo();
  }
  try {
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
  } catch {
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
