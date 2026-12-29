'use strict';

(() => {
  const { dinheiro, escapar: texto } = window.NexoFormato;

  const caminhos = {
    menu: 'M3 5H21M3 12H21M3 19H16',
    fechar: 'M5 5L19 19M19 5L5 19',
    pedidos: 'M3 7L12 2L21 7V17L12 22L3 17ZM3 7L12 12L21 7M12 12V22M7.5 4.5L16.5 9.5',
    sobre: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 11V17M12 7V7.3',
    faq: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M9.5 9.2A2.6 2.6 0 0 1 14.6 10C14.6 11.7 12 12.1 12 14M12 17.3V17.6',
    contato: 'M4 5H20A2 2 0 0 1 22 7V17A2 2 0 0 1 20 19H4A2 2 0 0 1 2 17V7A2 2 0 0 1 4 5ZM2 7L12 13L22 7',
    privacidade: 'M12 3L19 6V11C19 16 15.8 19.8 12 21C8.2 19.8 5 16 5 11V6L12 3ZM12 9V13M12 16V16.3',
    conta: 'M12 12A4 4 0 1 0 12 4A4 4 0 1 0 12 12M4 20C4 16.5 7.5 14.5 12 14.5C16.5 14.5 20 16.5 20 20',
    admin: 'M12 3L20 7V12C20 16.5 16.8 20.4 12 21.5C7.2 20.4 4 16.5 4 12V7L12 3ZM9.5 12L11.2 13.7L14.8 10.2',
    instalar: 'M12 3V15M12 15L7 10M12 15L17 10M4 19H20',
    inicio: 'M3 11L12 3L21 11V21H15V14H9V21H3Z',
    catalogo: 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
    buscar: 'M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10M16 16L22 22',
    salvos: 'M12 21L3 12C-2 4 7 0 12 6C17 0 26 4 21 12Z',
    carrinho: 'M2 3H5L8 16H19L22 7H6M10 20A1 1 0 1 1 8 20A1 1 0 1 1 10 20M19 20A1 1 0 1 1 17 20A1 1 0 1 1 19 20',
    Periféricos: 'M5 10A7 7 0 0 1 19 10V15A7 7 0 0 1 5 15ZM12 4V10',
    Componentes: 'M5 5H19V19H5ZM9 9H15V15H9ZM9 2V5M15 2V5M9 19V22M15 19V22M2 9H5M2 15H5M19 9H22M19 15H22',
    Equipamentos: 'M2 4H22V17H2ZM12 17V21M7 21H17',
    Acessórios: 'M6 2V6M12 2V6M3 6H15V9A6 6 0 0 1 3 9ZM9 15V17Q9 22 15 22Q21 22 21 15',
  };

  function icone(nome) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${caminhos[nome]}"/></svg>`;
  }

  function aplicarIcones(raiz = document) {
    raiz.querySelectorAll('[data-icon]').forEach(el => {
      el.insertAdjacentHTML('afterbegin', icone(el.dataset.icon));
    });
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

  function cartao(p, favoritos) {
    return `<article class="card">
      <button class="fav" data-fav="${p.id}" aria-label="Favoritar ${texto(p.nome)}" aria-pressed="${favoritos.includes(p.id)}">${icone('salvos')}</button>
      <button class="foto" data-ver="${p.id}" aria-label="Detalhes de ${texto(p.nome)}">${foto(p)}</button>
      <small>${texto(p.categoria)}</small><h3><button data-ver="${p.id}">${texto(p.nome)}</button></h3>
      <p>${texto(p.descricao)}</p>
      <div class="flex"><span class="preco">${dinheiro(p.centavos)}</span>
      <button class="add" aria-label="Adicionar ${texto(p.nome)}" data-add="${p.id}">${icone('carrinho')}</button></div></article>`;
  }

  function grade(itens, favoritos) {
    return '<div class="grade">' + itens.map(p => cartao(p, favoritos)).join('') + '</div>';
  }

  function normalizar(s) {
    return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function filtrarProdutos(produtos, { termo = '', categoria = '', ordem = '' }) {
    const buscaNorm = normalizar(termo);
    const itens = produtos.filter(p =>
      (!categoria || p.categoria === categoria) &&
      normalizar([p.nome, p.descricao, p.categoria].join(' ')).includes(buscaNorm)
    );
    if (ordem) itens.sort((a, b) => (a.centavos - b.centavos) * (ordem === 'asc' ? 1 : -1));
    return itens;
  }

  function renderInicio(produtos, categorias, favoritos) {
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
      ? `<div class="categorias">${categorias.map(c => `<button data-cat="${texto(c)}">${icone(c)}${texto(c)}</button>`).join('')}</div>
        <div class="flex titulo"><h2>Em destaque</h2><a href="#catalogo">Ver todos →</a></div>${grade(produtos.slice(0, 8), favoritos)}`
      : '<p class="titulo">Nenhum produto disponível no catálogo no momento.</p>';
    return banner + vitrine;
  }

  function renderCatalogo(produtos, categorias, favoritos, filtros) {
    const itens = filtrarProdutos(produtos, filtros);
    return `<div class="flex titulo"><h1>Produtos</h1><span aria-live="polite">${itens.length} de ${produtos.length}</span></div>
      <div class="filtros"><select id="categoria" aria-label="Categoria"><option value="">Todas as categorias</option>
      ${categorias.map(c => `<option>${texto(c)}</option>`).join('')}</select>
      <select id="ordem" aria-label="Ordenar por preço"><option value="">Destaques</option><option value="asc">Menor preço</option><option value="desc">Maior preço</option></select>
      <button data-limpar>Limpar filtros</button></div>
      ${itens.length ? grade(itens, favoritos) : '<p>Nenhum produto encontrado. Tente outro termo ou limpe os filtros.</p>'}`;
  }

  function renderAtalhos(produtos, categorias) {
    return categorias.map(c =>
      `<button data-cat="${texto(c)}">${icone(c)}${texto(c)}<span>${produtos.filter(p => p.categoria === c).length}</span></button>`
    ).join('');
  }

  window.NexoVitrine = {
    icone,
    aplicarIcones,
    foto,
    skeletonCatalogo,
    cartao,
    grade,
    normalizar,
    filtrarProdutos,
    renderInicio,
    renderCatalogo,
    renderAtalhos,
  };
})();
