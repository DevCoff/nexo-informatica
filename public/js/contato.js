'use strict';
(function (root) {
  const limites = {
    nome: { min: 2, max: 80 },
    email: { min: 5, max: 120 },
    assunto: { min: 3, max: 100 },
    mensagem: { min: 10, max: 1000 }
  };
  const rascunho = { nome: '', email: '', assunto: '', mensagem: '' };
  const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  let enviando = false;

  function escapar(s) {
    return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  function validarCampos(dados) {
    const erros = {};
    for (const [campo, { min, max }] of Object.entries(limites)) {
      const valor = String(dados[campo] ?? '').trim();
      const controle = campo === 'mensagem' ? /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/ : /[\x00-\x1F\x7F]/;
      if (!valor) erros[campo] = 'Este campo é obrigatório.';
      else if (controle.test(valor)) erros[campo] = 'O texto contém caracteres não permitidos.';
      else if (valor.length < min) erros[campo] = `Informe pelo menos ${min} caracteres.`;
      else if (valor.length > max) erros[campo] = `Use no máximo ${max} caracteres.`;
    }
    if (!erros.email && !emailValido.test(String(dados.email ?? '').trim())) {
      erros.email = 'Informe um endereço de e-mail válido.';
    }
    return erros;
  }

  function render() {
    return `<section class="painel institucional">
      <small>Atendimento</small>
      <h1>Fale conosco</h1>
      <p class="lead">Use o formulário abaixo para enviar uma mensagem para o atendimento acadêmico da Nexo Informática (Rio Grande do Sul). Os dados informados serão usados exclusivamente para demonstração e atendimento acadêmico — utilize dados fictícios durante os testes.</p>

      <form id="form-contato" class="form-contato" novalidate>
        <div class="campo">
          <label for="contato-nome">Nome</label>
          <input id="contato-nome" name="nome" type="text" maxlength="${limites.nome.max}" autocomplete="name" required value="${escapar(rascunho.nome)}" aria-describedby="erro-nome">
          <p class="erro-campo" id="erro-nome" role="alert"></p>
        </div>

        <div class="campo">
          <label for="contato-email">E-mail</label>
          <input id="contato-email" name="email" type="email" maxlength="${limites.email.max}" autocomplete="email" required value="${escapar(rascunho.email)}" aria-describedby="erro-email">
          <p class="erro-campo" id="erro-email" role="alert"></p>
        </div>

        <div class="campo">
          <label for="contato-assunto">Assunto</label>
          <input id="contato-assunto" name="assunto" type="text" maxlength="${limites.assunto.max}" required value="${escapar(rascunho.assunto)}" aria-describedby="erro-assunto">
          <p class="erro-campo" id="erro-assunto" role="alert"></p>
        </div>

        <div class="campo">
          <div class="rotulo-linha">
            <label for="contato-mensagem">Mensagem</label>
            <span class="contador" id="contato-contador" aria-live="polite">${rascunho.mensagem.length}/${limites.mensagem.max}</span>
          </div>
          <textarea id="contato-mensagem" name="mensagem" rows="5" maxlength="${limites.mensagem.max}" required aria-describedby="erro-mensagem">${escapar(rascunho.mensagem)}</textarea>
          <p class="erro-campo" id="erro-mensagem" role="alert"></p>
        </div>

        <div id="contato-status" class="status-contato" role="status" aria-live="polite"></div>

        <div class="acoes-rodape">
          <button type="submit" id="contato-enviar" class="principal">Enviar mensagem</button>
          <a class="link" href="#faq">Ver perguntas frequentes</a>
        </div>
      </form>
    </section>`;
  }

  function mostrarErros(form, erros) {
    let primeiroInvalido = null;
    for (const campo of Object.keys(limites)) {
      const input = form.querySelector(`[name="${campo}"]`);
      const saida = form.querySelector(`#erro-${campo}`);
      const msg = erros[campo] || '';
      if (saida) saida.textContent = msg;
      if (input) {
        if (msg) {
          input.setAttribute('aria-invalid', 'true');
          if (!primeiroInvalido) primeiroInvalido = input;
        } else {
          input.removeAttribute('aria-invalid');
        }
      }
    }
    return primeiroInvalido;
  }

  function mostrarStatus(form, tipo, texto) {
    const box = form.querySelector('#contato-status');
    if (!box) return;
    box.className = 'status-contato' + (tipo ? ` status-${tipo}` : '');
    box.textContent = texto;
  }

  function vincular(container) {
    const form = container.querySelector('#form-contato');
    if (!form) return;

    const botao = form.querySelector('#contato-enviar');
    const contador = form.querySelector('#contato-contador');

    form.addEventListener('input', e => {
      const el = e.target;
      if (!el?.name || !(el.name in rascunho)) return;
      rascunho[el.name] = el.value;
      if (el.name === 'mensagem' && contador) {
        contador.textContent = `${el.value.length}/${limites.mensagem.max}`;
      }
      if (el.getAttribute('aria-invalid') === 'true') {
        const erros = validarCampos(rascunho);
        const saida = form.querySelector(`#erro-${el.name}`);
        if (saida) saida.textContent = erros[el.name] || '';
        if (!erros[el.name]) el.removeAttribute('aria-invalid');
      }
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (enviando) return;

      for (const campo of Object.keys(limites)) {
        const el = form.querySelector(`[name="${campo}"]`);
        rascunho[campo] = el ? el.value : '';
      }

      const errosLocais = validarCampos(rascunho);
      const primeiro = mostrarErros(form, errosLocais);
      if (primeiro) {
        mostrarStatus(form, 'erro', 'Revise os campos destacados antes de tentar novamente.');
        primeiro.focus?.();
        return;
      }

      if (document.body.dataset.modo === 'portatil') {
        mostrarStatus(form, 'aviso', 'Os dados passaram na validação do navegador, mas o envio real não está disponível na versão portátil offline nem possui serviço de entrega configurado nesta etapa.');
        return;
      }

      enviando = true;
      botao.disabled = true;
      botao.setAttribute('aria-busy', 'true');
      botao.textContent = 'Validando e enviando...';
      mostrarStatus(form, '', '');

      try {
        const res = await fetch('contato.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rascunho)
        });
        let dados = null;
        try { dados = await res.json(); } catch {}

        if (res.status === 201 && dados?.ok === true) {
          for (const campo of Object.keys(limites)) {
            rascunho[campo] = '';
            const el = form.querySelector(`[name="${campo}"]`);
            if (el) el.value = '';
          }
          if (contador) contador.textContent = `0/${limites.mensagem.max}`;
          mostrarErros(form, {});
          mostrarStatus(form, 'sucesso', dados.mensagem || `Mensagem registrada com sucesso. Protocolo: ${dados.protocolo || ''}.`);
        } else if (res.status === 422 && dados?.erros) {
          const foco = mostrarErros(form, dados.erros);
          mostrarStatus(form, 'erro', dados.mensagem || 'Revise os campos destacados.');
          foco?.focus?.();
        } else if (res.status === 409 || res.status === 429) {
          mostrarStatus(form, 'aviso', dados?.mensagem || 'Aguarde antes de enviar novamente.');
        } else if (res.status === 503 && dados?.indisponivel) {
          mostrarStatus(form, 'aviso', dados.mensagem);
        } else {
          mostrarStatus(form, 'erro', dados?.mensagem || 'Não foi possível processar o contato agora. O serviço de envio real ainda está indisponível.');
        }
      } catch {
        mostrarStatus(form, 'aviso', 'Os dados passaram na validação local, mas não foi possível consultar o servidor. O envio real ainda está indisponível nesta etapa.');
      } finally {
        enviando = false;
        botao.disabled = false;
        botao.removeAttribute('aria-busy');
        botao.textContent = 'Enviar mensagem';
      }
    });
  }

  root.NexoContato = { render, vincular, validarCampos, limites };
})(typeof window !== 'undefined' ? window : globalThis);
