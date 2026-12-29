'use strict';
(function (root) {
  const { escapar, formatarData } = root.NexoFormato;
  const { dados: estadoAdmin, geracaoAtual, ehGeracaoAtual, renderPaginacao, vincularPaginacao, vincularBuscaDebounced } = root.NexoAdminInterno.estado;
  const { apiPost } = root.NexoAdminInterno.api;

  const ROTULO_CONTATO = {
    recebido: 'Recebido',
    em_atendimento: 'Em atendimento',
    respondido: 'Respondido',
    arquivado: 'Arquivado'
  };
  const BADGE_CONTATO = {
    recebido: 'badge-aviso',
    em_atendimento: 'badge-info',
    respondido: 'badge-ok',
    arquivado: 'badge-neutro'
  };

  function renderAtendimento() {
    const f = estadoAdmin.filtrosContatos;
    const { itens, total, pagina, total_paginas } = estadoAdmin.listaContatos;
    const linhas = itens.length ? itens.map(c => {
      const aberto = estadoAdmin.contatoAberto === c.id;
      const confirmando = estadoAdmin.confirmarArquivar === c.id;
      const opcoes = Object.entries(ROTULO_CONTATO).map(([val, label]) =>
        `<option value="${val}" ${(confirmando ? 'arquivado' : c.situacao) === val ? 'selected' : ''}>${escapar(label)}</option>`
      ).join('');
      return `<article class="admin-card ${c.situacao === 'arquivado' ? 'admin-inativo' : ''}">
        <div class="admin-card-topo">
          <div class="admin-item-info">
            <div class="admin-item-cabecalho">
              <strong>${escapar(c.protocolo)}</strong>
              <span class="badge ${BADGE_CONTATO[c.situacao] || 'badge-neutro'}">${escapar(ROTULO_CONTATO[c.situacao] || c.situacao)}</span>
            </div>
            <p><strong>${escapar(c.assunto)}</strong> — ${escapar(c.nome)} (${escapar(c.email)}) · ${escapar(formatarData(c.criado_em))}</p>
          </div>
          <div class="admin-item-acoes">
            <button type="button" class="botao-secundario" data-contato-abrir="${c.id}" aria-expanded="${aberto ? 'true' : 'false'}">${aberto ? 'Ocultar mensagem' : 'Ver mensagem'}</button>
          </div>
        </div>
        ${aberto ? `<div class="admin-detalhe-caixa">
          <p class="admin-mensagem-corpo">${escapar(c.mensagem)}</p>
          <div class="admin-status-linha">
            <label for="con-sit-${c.id}">Situação</label>
            <select id="con-sit-${c.id}" data-contato-select="${c.id}">${opcoes}</select>
            <button type="button" class="principal" data-contato-salvar="${c.id}">Salvar situação</button>
          </div>
          ${confirmando ? `<div class="status-contato status-aviso admin-confirmacao" role="alert">
            <span>Confirma o arquivamento da mensagem <strong>${escapar(c.protocolo)}</strong>?</span>
            <div class="admin-item-acoes">
              <button type="button" class="principal" data-contato-confirmar-arq="${c.id}">Confirmar arquivamento</button>
              <button type="button" class="botao-secundario" data-contato-cancelar-arq>Cancelar</button>
            </div>
          </div>` : ''}
        </div>` : ''}
      </article>`;
    }).join('') : '<p class="lead">Nenhuma mensagem encontrada para os filtros informados.</p>';

    return `<div class="admin-topo">
        <div><small>Central interna</small><h1>Atendimento (${total})</h1></div>
      </div>
      <p class="dica-campo">A alteração de situação atualiza apenas o registro interno de atendimento. Nenhum e-mail é enviado automaticamente.</p>
      <div class="admin-filtros admin-filtros-2">
        <input id="admin-con-busca" type="search" aria-label="Pesquisar mensagens de atendimento" placeholder="Pesquisar por protocolo, nome ou assunto" value="${escapar(f.q)}">
        <select id="admin-con-situacao" aria-label="Filtrar mensagens por situação">
          <option value="todos" ${f.situacao === 'todos' ? 'selected' : ''}>Todas as situações</option>
          <option value="recebido" ${f.situacao === 'recebido' ? 'selected' : ''}>Recebido</option>
          <option value="em_atendimento" ${f.situacao === 'em_atendimento' ? 'selected' : ''}>Em atendimento</option>
          <option value="respondido" ${f.situacao === 'respondido' ? 'selected' : ''}>Respondido</option>
          <option value="arquivado" ${f.situacao === 'arquivado' ? 'selected' : ''}>Arquivado</option>
        </select>
      </div>
      <div class="admin-lista">${linhas}</div>
      ${renderPaginacao('data-con-pag', pagina, total_paginas)}`;
  }

  async function salvarSituacaoContato(id, situacao, ctx) {
    if (estadoAdmin.ocupado) return;
    const g = geracaoAtual();
    estadoAdmin.ocupado = true;
    try {
      const res = await apiPost({ acao: 'atualizar_contato', id, situacao });
      if (!ehGeracaoAtual(g)) return;
      estadoAdmin.confirmarArquivar = null;
      if (res.status === 200 && res.dados?.ok) {
        if (res.dados.metricas) estadoAdmin.metricas = res.dados.metricas;
        estadoAdmin.aviso = { tipo: 'sucesso', texto: res.dados.mensagem };
      } else {
        estadoAdmin.aviso = { tipo: 'erro', texto: res.dados?.mensagem || 'Não foi possível atualizar a situação.' };
      }
      await ctx.recarregar();
    } finally {
      estadoAdmin.ocupado = false;
    }
  }

  function vincularAtendimento(container, ctx) {
    container.querySelectorAll('[data-contato-abrir]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.contatoAbrir);
        estadoAdmin.contatoAberto = estadoAdmin.contatoAberto === id ? null : id;
        estadoAdmin.confirmarArquivar = null;
        ctx.desenhar();
      });
    });

    container.querySelectorAll('[data-contato-salvar]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.contatoSalvar);
        const sel = container.querySelector(`[data-contato-select="${id}"]`);
        const item = estadoAdmin.listaContatos.itens.find(c => c.id === id);
        if (!sel || !item) return;
        const novaSituacao = sel.value;
        if (novaSituacao === 'arquivado' && item.situacao !== 'arquivado') {
          estadoAdmin.confirmarArquivar = id;
          ctx.desenhar();
          return;
        }
        salvarSituacaoContato(id, novaSituacao, ctx);
      });
    });

    container.querySelectorAll('[data-contato-confirmar-arq]').forEach(btn => {
      btn.addEventListener('click', () => salvarSituacaoContato(Number(btn.dataset.contatoConfirmarArq), 'arquivado', ctx));
    });

    container.querySelectorAll('[data-contato-cancelar-arq]').forEach(btn => {
      btn.addEventListener('click', () => {
        estadoAdmin.confirmarArquivar = null;
        ctx.desenhar();
      });
    });

    vincularPaginacao(container, 'data-con-pag', pag => {
      estadoAdmin.filtrosContatos.pagina = pag;
      estadoAdmin.contatoAberto = null;
      estadoAdmin.confirmarArquivar = null;
      ctx.recarregar();
    });

    vincularBuscaDebounced(container, '#admin-con-busca', val => {
      estadoAdmin.filtrosContatos.q = val;
      estadoAdmin.filtrosContatos.pagina = 1;
      estadoAdmin.contatoAberto = null;
      estadoAdmin.confirmarArquivar = null;
    }, ctx.recarregar);

    const conSit = container.querySelector('#admin-con-situacao');
    if (conSit) {
      conSit.addEventListener('change', () => {
        estadoAdmin.filtrosContatos.situacao = conSit.value;
        estadoAdmin.filtrosContatos.pagina = 1;
        estadoAdmin.contatoAberto = null;
        estadoAdmin.confirmarArquivar = null;
        ctx.recarregar();
      });
    }
  }

  root.NexoAdminInterno.atendimento = { renderAtendimento, vincularAtendimento };
})(typeof window !== 'undefined' ? window : globalThis);
