# Arquitetura — Nexo Informática

Este documento descreve a organização interna da aplicação, o fluxo de dados entre camadas, os contratos públicos entre módulos, os pontos de manutenção e o funcionamento da versão portátil.

Para execução local e deploy, consulte o [README](../README.md). Para regras operacionais de manutenção e comandos rápidos de teste, consulte o [AGENTS.md](../AGENTS.md).

## Visão geral das camadas

A aplicação segue uma arquitetura direta em quatro camadas, sem frameworks ou bundlers:

```text
Navegador (SPA em HTML/CSS/JS puro, módulos IIFE window.Nexo*)
    │  HTTP + JSON (Cookie de sessão + X-CSRF-Token)
    ▼
Endpoints PHP (public/*.php) — entrada HTTP, sessão, autorização e códigos de status
    │
    ▼
Serviços (src/servicos/*Servico.php) — validação, regras de negócio, transações e idempotência
    │
    ▼
Repositórios (src/repositorios/*Repositorio.php) — consultas SQL parametrizadas via PDO
    │
    ▼
Banco relacional (MySQL 8.4 LTS / TiDB Cloud) — schema em banco/schema.sql + banco/migrations/
```

Quando `DB_HOST` não está configurado, `public/index.php` aponta o atributo `data-catalogo` para `produtos.json`, mantendo a vitrine navegável sem banco. Quando `DB_HOST` está configurado e o banco falha, os endpoints respondem com HTTP `503` em vez de servir dados locais obsoletos silenciosamente.

## Responsabilidades dos módulos

### Frontend (`public/`)

A ordem de carregamento é centralizada em `public/js/manifesto-scripts.json` e validada em CI contra `public/index.html` e `public/sw.js` por `ferramentas/verificar-scripts.mjs`.

| Caminho | Responsabilidade | Contrato exposto |
| --- | --- | --- |
| `public/index.php` e `public/index.html` | Casca da SPA, cabeçalho, menu lateral, barra inferior, rodapé e cabeçalhos HTTP de segurança (CSP estrita, `X-Frame-Options`, `Referrer-Policy`). | Elementos raiz `#conteudo`, `#menu`, `#detalhe`, `#aviso` |
| `public/estilo.css` | Design system minimalista (paleta azul-marinho/verde-menta), layout mobile-first, microinterações e `prefers-reduced-motion`. | Classes CSS da aplicação |
| `public/js/comum/` | Utilitários compartilhados: `formato.js` (escape HTML, moeda em centavos, datas), `http.js` (`fetch` JSON com credenciais, erro uniforme e retry/CSRF), `formulario.js` (validação inline e prevenção de envio duplo). | `window.NexoFormato`, `window.NexoHttp`, `window.NexoFormulario` |
| `public/js/institucional.js` | Conteúdo estático das rotas `#sobre`, `#faq` (`details`/`summary`) e `#privacidade`. | `window.NexoInstitucional` |
| `public/js/contato.js` | Formulário `#contato`, validação local e submissão para `contato.php`. | `window.NexoContato` |
| `public/js/conta/` | Sessão (`sessao.js`), login/cadastro (`autenticacao.js`), perfil e senha (`perfil.js`), logout pendente/sincronização entre abas/exclusão de conta (`seguranca.js`) e fachada (`index.js`). | `window.NexoConta` |
| `public/js/pedidos/` | Comunicação e guarda de sessão/idempotência (`api.js`), endereços (`enderecos.js`), checkout simulado (`checkout.js`), histórico (`historico.js`) e fachada (`index.js`). | `window.NexoPedidos` |
| `public/js/admin/` | Estado e guarda de geração (`estado.js`), API e reautenticação (`api.js`), dashboard (`painel.js`), CRUD de produtos (`produtos.js`), gestão de pedidos (`pedidos.js`), clientes (`clientes.js`), atendimento (`atendimento.js`) e fachada (`index.js`). | `window.NexoAdmin` |
| `public/js/pwa.js` e `public/sw.js` | Registro do Service Worker (somente ativos estáticos públicos), barra de conectividade, detecção de instalação e página `public/offline.html`. | `window.NexoPwa` |
| `public/js/catalogo/vitrine.js` | Ícones SVG próprios, cards, grade, banner de destaque, normalização, busca, filtros e atalhos de categorias. | `window.NexoVitrine` |
| `public/js/catalogo/detalhe.js` | Modal de detalhes do produto, controle de quantidade frente ao estoque e restauração de foco. | `window.NexoDetalhe` |
| `public/js/catalogo/carrinho.js` | Persistência local (`nexo-v1`), totais, sincronização de estoque, consumo parcial de itens confirmados (`consumirItens`) e fluxo offline. | `window.NexoCarrinho` |
| `public/loja.js` | Orquestrador da SPA: roteamento por hash (`#inicio`, `#catalogo`, `#carrinho`, `#revisao`, `#pedidos`, `#salvos`, `#conta`, `#admin`, institucionais), eventos globais, integração por hooks e inicialização (`carregar`). | `window.NexoAvisar`, `window.NexoRecarregarCatalogo` |

### Backend (`public/*.php`, `src/` e `banco/`)

| Camada | Arquivos | Responsabilidade |
| --- | --- | --- |
| Sessão e segurança | `src/sessao.php` e `src/sessao/` (`rede.php`, `ciclo.php`, `csrf.php`, `autorizacao.php`, `limite_login.php`) | Sessão PHP com cookies `HttpOnly`/`SameSite=Lax`/`Secure` em produção, token CSRF, expiração por inatividade (15 min admin / 60 min cliente), validação de `sessao_versao`, reautenticação admin, identificação de IP via `TRUSTED_PROXIES`, limite de login por IP e backoff por conta. |
| Endpoints públicos/privados | `public/catalogo.php`, `contato.php`, `conta.php`, `favoritos.php`, `enderecos.php`, `pedidos.php`, `admin.php` | Leitura do método/payload JSON, envio de `Cache-Control: no-store` nas rotas privadas, validação de sessão/CSRF/papel no servidor e serialização da resposta HTTP. |
| Serviços | `src/servicos/ProdutoServico.php`, `ContatoServico.php`, `AutenticacaoServico.php`, `EnderecoServico.php`, `PedidoServico.php`, `AdminServico.php` | Regras de negócio, cálculo monetário em centavos no servidor, validação de transições de status, transações atômicas de estoque, idempotência de pedidos e rehash de senhas. |
| Repositórios | `src/repositorios/ProdutoRepositorio.php`, `ContatoRepositorio.php`, `UsuarioRepositorio.php`, `FavoritoRepositorio.php`, `EnderecoRepositorio.php`, `PedidoRepositorio.php`, `AdminRepositorio.php` (fachada para `src/repositorios/admin/*`) | Acesso PDO com `ATTR_EMULATE_PREPARES => false`, `SELECT ... FOR UPDATE` para concorrência de estoque e projeções sem campos sensíveis (`senha_hash` nunca é exposto). |
| Banco e operação | `banco/conexao.php`, `schema.sql`, `migrations/`, `importar.php`, `admin.php`, `backup.php`, `restaurar.php`, `banco/docker/` | Conexão PDO/TLS, criação de schema e migrations idempotentes, importação do catálogo inicial, provisionamento CLI de administradores, backup transacional com SHA-256 e restauração validada. |

## Fluxo detalhado de uma operação

Exemplo do fluxo de confirmação de pedido simulado (`POST /pedidos.php`):

1. **Frontend (`public/js/pedidos/checkout.js` + `api.js`):** o usuário revisa o carrinho, escolhe endereço e método simulado (`pix` ou `cartao`). O módulo gera uma `chave_idempotencia` por assinatura de checkout e envia `POST pedidos.php` via `window.NexoHttp.enviarJson` com `X-CSRF-Token`.
2. **Endpoint (`public/pedidos.php`):** aplica cabeçalhos `no-store`, exige usuário autenticado e ativo, valida o token CSRF e repassa o payload ao serviço.
3. **Serviço (`src/servicos/PedidoServico.php`):** valida endereço pertencente ao usuário, verifica idempotência (mesma chave + mesmo conteúdo devolve o pedido já criado; mesma chave + conteúdo diferente devolve HTTP `409`), recalcula preços unitários e total exclusivamente a partir do banco em centavos e abre transação PDO.
4. **Repositório (`src/repositorios/PedidoRepositorio.php`):** bloqueia linhas de estoque (`FOR UPDATE`), verifica disponibilidade real, grava `pedidos` + `itens_pedido` com snapshot do endereço e preço unitário e debita o estoque somente quando a simulação é aprovada. Em qualquer falha executa `rollBack()`.
5. **Retorno ao navegador:** ao receber `201` (ou replay idempotente `200`/`201` com `aprovado: true`), o frontend libera a chave apenas se ainda corresponder ao checkout em curso, deduplica confirmações já processadas por `chave_idempotencia`/`pedido.codigo` (evitando descontar duas vezes em respostas repetidas), consome da sacola apenas as quantidades efetivamente confirmadas via `NexoCarrinho.consumirItens` (preservando novos produtos ou aumentos de quantidade feitos enquanto a resposta estava atrasada) e recarrega o catálogo para refletir o estoque real — sempre respeitando o isolamento de sessão em caso de logout.

## Dependências entre módulos e prevenção de ciclos

As dependências no frontend são estritamente unidirecionais, seguindo a ordem declarada em `public/js/manifesto-scripts.json`:

```text
js/comum/*  ──►  institucional.js, contato.js, conta/*, pedidos/*, admin/*, pwa.js, js/catalogo/*  ──►  loja.js
```

Dentro de `public/js/catalogo/`, `detalhe.js` e `carrinho.js` dependem apenas de `js/comum/formato.js` e `js/catalogo/vitrine.js`, mantendo o grafo acíclico.

- Módulos de domínio (`conta/`, `pedidos/`, `admin/`) **não** importam nem chamam `loja.js` diretamente.
- A integração de volta para a loja ocorre por **callbacks explícitos (hooks)** passados por `loja.js` ao montar cada tela (ex.: `limparSacola`, `recarregarCatalogo`, `aoEntrar`, `aoSair`, `registrarLimpezaAoSair`).
- Limpeza de estado privado no logout é centralizada pelo callback `registrarLimpezaAoSair` em `conta/sessao.js`, acionando `NexoPedidos.limparCache()` e `NexoAdmin.limparEstado()` sem dependência circular entre domínios.
- Operações assíncronas em telas privadas (`admin/estado.js` e `pedidos/api.js`) utilizam contadores de geração para descartar respostas atrasadas após troca de aba, navegação ou logout.

## Onde alterar cada funcionalidade

| O que precisa mudar | Onde alterar |
| --- | --- |
| Cores, tipografia, espaçamento, responsividade ou animações | `public/estilo.css` |
| Catálogo inicial de exemplo (50 itens) ou ilustrações SVG | `public/produtos.json`, `public/img/*.svg` e `ferramentas/ilustracoes.py` |
| Busca, filtros, cards, modal de produto ou carrinho local | `public/js/catalogo/vitrine.js`, `detalhe.js`, `carrinho.js` e orquestração em `public/loja.js` |
| Páginas Sobre, FAQ, Privacidade ou formulário de contato | `public/js/institucional.js`, `public/js/contato.js`, `public/contato.php`, `src/servicos/ContatoServico.php` |
| Cadastro, login, sessão, CSRF, perfil, troca de senha ou exclusão de conta | `public/js/conta/`, `public/conta.php`, `src/sessao/` (via `src/sessao.php`), `src/servicos/AutenticacaoServico.php` |
| Endereços, checkout simulado, idempotência ou histórico de pedidos | `public/js/pedidos/`, `public/enderecos.php`, `public/pedidos.php`, `src/servicos/PedidoServico.php` |
| Dashboard e gestão administrativa (produtos, pedidos, clientes, atendimento) | `public/js/admin/`, `public/admin.php`, `src/servicos/AdminServico.php`, `src/repositorios/admin/*` (via `AdminRepositorio.php`) |
| Manifesto PWA, cache estático e experiência offline | `public/manifest.webmanifest`, `public/sw.js`, `public/offline.html`, `public/js/pwa.js` |
| Estrutura relacional, índices, migrations ou privilégios de banco | `banco/schema.sql`, `banco/migrations/`, `banco/docker/02-init-app-user.sh` |
| Adição, remoção ou renomeação de arquivos JavaScript | `public/js/manifesto-scripts.json`, `public/index.html`, `public/sw.js` (validar com `ferramentas/verificar-scripts.mjs`) |

## Testes relacionados por camada

| Suíte | O que valida | Quando executar |
| --- | --- | --- |
| `node ferramentas/verificar-scripts.mjs` | Sincronia exata da ordem de scripts entre manifesto, `index.html` e `sw.js`. | Sempre que alterar arquivos em `public/js/`. |
| `node montar.mjs && node testes/logica.mjs` | Catálogo JSON, busca sem acento, filtros, modal, estoque, carrinho e build portátil `dist/Nexo.html` em VM Node. | Após qualquer mudança em catálogo, carrinho, institucional ou `montar.mjs`. |
| `php testes/sessao.php` | Testes de caracterização (sem banco) de HTTPS, timeouts, cookies, ciclo de sessão, CSRF, reautenticação, proxies/CIDR e rate limiting. | Após alterações em `src/sessao.php` ou `src/sessao/*`. |
| `APP_ENV=test DB_NAME=nexo_test php testes/banco.php` | Schema, migrations, importação idempotente, CRUD, contatos, autenticação, pedidos e privilégios no banco de teste. | Após alterações em `banco/`, `src/repositorios/` ou `src/servicos/`. |
| `APP_ENV=test DB_NAME=nexo_test php testes/concorrencia.php` | Pedidos simultâneos sobre o mesmo estoque, idempotência concorrente e restituição única em cancelamento. | Após alterações em `PedidoServico.php`, `PedidoRepositorio.php` ou `AdminServico.php`. |
| `python testes/loja.py` | Responsividade, ausência de overflow e fluxos de interface nas 6 resoluções (`320` a `1920px`). | Após alterações de layout/CSS ou navegação. |
| `node testes/e2e.mjs` | Fluxos completos em navegador (mobile `390×844` e desktop `1366×768`): conta, favoritos, endereços, checkout, pedidos e admin. | Após alterações em fluxos online ou endpoints PHP. |
| `node testes/pwa.mjs` | Manifesto, Service Worker, atualização entre versões de cache, página offline, WebKit e bloqueio de cache de rotas privadas. | Após alterações em `sw.js`, `pwa.js`, `manifest.webmanifest` ou `manifesto-scripts.json`. |
| `node testes/seguranca.mjs` | Cabeçalhos HTTP/CSP, isolamento entre contas, `sessao_versao`, logout offline/entre abas, respostas atrasadas, idempotência no checkout e exclusão de conta. | Após alterações em sessão, autenticação, checkout, admin ou cabeçalhos. |
| `node testes/monitor.mjs` | Regras de segurança e sanitização do monitoramento automático de PRs do Dependabot. | Após alterações em `.github/workflows/monitor-dependabot.yml`. |

## Funcionamento da versão portátil (`dist/Nexo.html`)

O script `montar.mjs` gera um único arquivo autocontido (`dist/Nexo.html`) para visualização sem servidor PHP ou banco de dados:

1. Lê `public/produtos.json` e converte os 16 SVGs de `public/img/` em data URIs (`data:image/svg+xml;base64,...`).
2. Concatena todos os scripts listados em `public/js/manifesto-scripts.json` na ordem oficial.
3. Embute `public/estilo.css` em `<style>`, remove referências externas de manifesto/scripts e marca `<body data-modo="portatil">`.
4. Substitui o `fetch` inicial do catálogo em `public/loja.js` pelos dados JSON embutidos e troca as referências `img/*.svg` em `public/js/catalogo/vitrine.js` pelas strings base64 correspondentes.

No modo portátil (`data-modo="portatil"`):
- O Service Worker não é registrado (`pwa.js` ignora `file://` e modo portátil).
- A navegação, busca, filtros, favoritos locais e carrinho funcionam integralmente via `localStorage` (`nexo-v1`).
- Checkout e histórico de pedidos operam explicitamente como **demonstração local** no navegador, sem simular autenticação administrativa nem persistência em servidor.

## Documentação complementar

- [banco/README.md](../banco/README.md) — modelagem relacional, tabelas, índices e privilégios mínimos.
- [docs/seguranca.md](seguranca.md) — sessões, CSRF, proxies confiáveis, privacidade e proposta futura de 2FA.
- [docs/pwa.md](pwa.md) — critérios de cache seguro, instalação e offline.
- [docs/migracao.md](migracao.md) e [docs/backup.md](backup.md) — Docker Compose, migração entre provedores MySQL/TiDB e backup/restauração.
- [docs/manutencao.md](manutencao.md) — Dependabot, CI e rotina de revisão de atualizações.
- [docs/auditoria.md](auditoria.md) — auditoria técnica pré-entrega (segurança, desempenho local, recuperação de falhas e UX).
- [docs/distribuicao-windows.md](distribuicao-windows.md) — inicializador compilado Windows x64 (`NexoInformatica.exe`), PHP 8.3 portátil e empacotamento acadêmico.
