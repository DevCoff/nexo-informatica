'use strict';
(function (root) {
  const chevron = '<svg class="faq-seta" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9L12 15L18 9"/></svg>';

  const categoriasFaq = [
    {
      titulo: 'Produtos e disponibilidade',
      itens: [
        {
          pergunta: 'Como funciona o controle de estoque dos produtos?',
          resposta: 'Cada produto do catálogo possui uma quantidade disponível exibida na ficha de detalhes. O carrinho impede adicionar unidades acima desse limite. Como esta etapa é demonstrativa, confirmar um pedido de teste não altera o estoque no servidor.'
        },
        {
          pergunta: 'As especificações exibidas correspondem a produtos comerciais reais?',
          resposta: 'Não. Os 50 itens do catálogo, seus nomes, preços e características técnicas são fictícios e foram criados exclusivamente para fins acadêmicos, mantendo coerência com equipamentos e periféricos de informática.'
        },
        {
          pergunta: 'Como encontrar um produto específico mais rapidamente?',
          resposta: 'Você pode digitar qualquer termo na barra de busca no topo — inclusive sem acentos, como "mecanico" — ou filtrar por categoria e ordenar por menor ou maior preço na página de Produtos.'
        }
      ]
    },
    {
      titulo: 'Compras e pagamentos',
      itens: [
        {
          pergunta: 'Os pedidos feitos na loja geram cobrança real?',
          resposta: 'Não. Todas as compras realizadas na Nexo Informática são simulações. O site não processa pagamentos, não solicita dados bancários ou de cartão e não gera cobranças financeiras.'
        },
        {
          pergunta: 'Onde ficam salvos o carrinho, os favoritos e os pedidos de teste?',
          resposta: 'Essas informações são gravadas localmente no armazenamento do seu navegador (localStorage). Se você trocar de aparelho, usar uma aba anônima ou limpar os dados do site, o histórico anterior não aparecerá.'
        },
        {
          pergunta: 'Posso escolher a quantidade antes de colocar um item no carrinho?',
          resposta: 'Sim. Ao abrir a janela de detalhes de qualquer produto, é possível selecionar a quantidade desejada respeitando o limite disponível em estoque e também ajustá-la depois dentro do carrinho.'
        }
      ]
    },
    {
      titulo: 'Entregas',
      itens: [
        {
          pergunta: 'A Nexo Informática realiza entregas físicas?',
          resposta: 'Não. Por se tratar de uma loja fictícia desenvolvida em ambiente acadêmico, nenhum pedido simulado resulta em faturamento, postagem ou envio físico de mercadorias.'
        },
        {
          pergunta: 'Qual é a região de referência da loja?',
          resposta: 'A operação fictícia da Nexo Informática tem sede no Rio Grande do Sul, referência usada para contextualizar a identidade e o catálogo do projeto.'
        }
      ]
    },
    {
      titulo: 'Trocas e devoluções',
      itens: [
        {
          pergunta: 'Existe processo de troca ou devolução de produtos nesta versão?',
          resposta: 'Como não há vendas nem envios reais nesta etapa, não existe fluxo de troca ou devolução logística. Caso queira simular um novo pedido, basta editar o carrinho ou repetir a compra de teste.'
        },
        {
          pergunta: 'Como tirar dúvidas sobre o funcionamento da loja?',
          resposta: 'Você pode consultar esta central de perguntas frequentes ou acessar a página Fale conosco para testar o formulário de contato e suas validações.'
        }
      ]
    },
    {
      titulo: 'Conta e privacidade',
      itens: [
        {
          pergunta: 'Preciso criar uma conta ou fazer login para navegar e simular pedidos?',
          resposta: 'Não. Toda a navegação, busca, lista de favoritos, carrinho e histórico de pedidos de teste funciona sem cadastro ou senha.'
        },
        {
          pergunta: 'Quais dados ficam armazenados e como posso removê-los?',
          resposta: 'A loja guarda apenas os itens do carrinho, os IDs dos favoritos e o resumo dos pedidos simulados no próprio navegador. Você pode apagar esses dados a qualquer momento limpando os dados do site nas configurações do navegador.'
        }
      ]
    }
  ];

  function sobre() {
    return `<section class="painel institucional">
      <small>Institucional</small>
      <h1>Sobre a Nexo Informática</h1>
      <p class="lead">A Nexo Informática é uma loja fictícia do segmento de tecnologia, sediada no Rio Grande do Sul, criada para apresentar uma experiência de compra clara, leve e organizada no navegador.</p>

      <div class="bloco-texto">
        <h2>Nossa história</h2>
        <p>A marca nasceu da proposta de reunir periféricos, componentes, acessórios e equipamentos essenciais em um catálogo enxuto, onde o cliente consegue comparar especificações básicas sem excesso de anúncios ou telas confusas.</p>
        <p>Desde o início, o projeto priorizou a navegação no celular e a rapidez na busca, trazendo ilustrações próprias e informações diretas para facilitar a escolha de cada item.</p>
      </div>

      <div class="bloco-texto">
        <h2>Propósito</h2>
        <p>Tornar a consulta e a escolha de produtos de informática mais simples, direta e transparente, oferecendo dados objetivos sobre cada item do catálogo.</p>
      </div>

      <div class="pilares">
        <article class="pilar">
          <h3>Missão</h3>
          <p>Oferecer um catálogo de informática organizado, acessível e fácil de navegar em qualquer tamanho de tela.</p>
        </article>
        <article class="pilar">
          <h3>Visão</h3>
          <p>Evoluir de forma contínua para integrar catálogo dinâmico, gestão de pedidos e atendimento estruturado mantendo a simplicidade da interface.</p>
        </article>
        <article class="pilar">
          <h3>Valores</h3>
          <ul>
            <li>Clareza nas informações técnicas e nos preços.</li>
            <li>Respeito ao tempo e à privacidade de quem navega.</li>
            <li>Praticidade na busca, nos filtros e na revisão do carrinho.</li>
            <li>Transparência sobre o que está disponível em cada etapa.</li>
          </ul>
        </article>
      </div>

      <div class="bloco-texto">
        <h2>Compromisso com o atendimento</h2>
        <p>Acreditamos que um bom atendimento começa antes mesmo de uma dúvida surgir: preços legíveis, disponibilidade visível e respostas diretas. Quando precisar de apoio, nossa central de perguntas frequentes e o canal de contato estão reunidos no menu principal.</p>
      </div>

      <div class="acoes-rodape">
        <a class="acao principal" href="#catalogo">Explorar catálogo</a>
        <a class="link" href="#faq">Perguntas frequentes</a>
        <a class="link" href="#contato">Fale conosco</a>
      </div>
    </section>`;
  }

  function faq() {
    const grupos = categoriasFaq.map(grupo => `
      <section class="faq-grupo" aria-label="${grupo.titulo}">
        <h2>${grupo.titulo}</h2>
        ${grupo.itens.map(item => `
          <details class="faq-item">
            <summary><span>${item.pergunta}</span>${chevron}</summary>
            <div class="faq-resposta"><p>${item.resposta}</p></div>
          </details>
        `).join('')}
      </section>
    `).join('');

    return `<section class="painel institucional">
      <small>Central de atendimento</small>
      <h1>Perguntas frequentes</h1>
      <p class="lead">Respostas diretas sobre o catálogo, a simulação de pedidos e o funcionamento atual da loja.</p>
      ${grupos}
      <div class="acoes-rodape">
        <a class="acao principal" href="#contato">Ainda tem dúvida? Fale conosco</a>
        <a class="link" href="#catalogo">Voltar ao catálogo</a>
      </div>
    </section>`;
  }

  root.NexoInstitucional = { sobre, faq };
})(typeof window !== 'undefined' ? window : globalThis);
