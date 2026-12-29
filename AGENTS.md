# AGENTS.md — Guia de Manutenção (Nexo Informática)

Guia objetivo para desenvolvedores humanos e assistentes de IA trabalharem no projeto com segurança, consistência e baixo consumo de contexto.

## 1. Arquitetura

- **Backend:** PHP 8.3 + Apache (`Dockerfile`), PDO com `prepared statements` nativos (`ATTR_EMULATE_PREPARES => false`), compatível com MySQL 8.4 LTS (Docker Compose) e TiDB Cloud Starter (produção).
- **Frontend:** HTML semântico, CSS puro (`public/estilo.css`) e JavaScript puro em módulos IIFE (`window.Nexo*`), sem frameworks, bundlers ou npm no frontend.
- **Modos de execução:**
  - **Online com banco (`DB_HOST` configurado):** catálogo via `catalogo.php`, sessões PHP, favoritos, endereços, pedidos simulados, contatos e painel admin.
  - **Online sem banco:** catálogo via `public/produtos.json` (fallback somente quando `DB_HOST` não está definido).
  - **Portátil offline (`dist/Nexo.html`):** gerado por `node montar.mjs` com catálogo e SVGs embutidos; sem PHP, sem Service Worker e sem simulação administrativa.
- **PWA:** `public/manifest.webmanifest`, ícones próprios em `public/img/` e Service Worker (`public/sw.js`) restrito exclusivamente a ativos estáticos públicos.

## 2. Mapa de arquivos e responsabilidades

- `public/index.php` / `public/index.html`: entrada da SPA, estrutura base, menu lateral e rodapé.
- `public/estilo.css`: identidade visual (azul-marinho `#102338`, verde `#006955`, menta `#82efca`), responsividade e acessibilidade.
- `public/js/manifesto-scripts.json`: **fonte única de verdade** da ordem de carregamento dos scripts (sincronizada com `public/index.html`, `montar.mjs`, `public/sw.js` e `testes/logica.mjs` via `ferramentas/verificar-scripts.mjs`).
- `public/js/comum/`: utilitários compartilhados (`formato.js`, `http.js`, `formulario.js`).
- `public/js/institucional.js`: páginas `#sobre`, `#faq` e `#privacidade`.
- `public/js/contato.js`: formulário `#contato` com validação local e envio para `public/contato.php`.
- `public/js/conta/`: área de conta modularizada (`sessao.js`, `autenticacao.js`, `perfil.js`, `seguranca.js`, `index.js`) expondo `window.NexoConta`.
- `public/js/pedidos/`: endereços, checkout simulado e histórico modularizados (`api.js`, `enderecos.js`, `checkout.js`, `historico.js`, `index.js`) expondo `window.NexoPedidos`.
- `public/js/admin/`: painel administrativo modularizado (`estado.js`, `api.js`, `painel.js`, `produtos.js`, `pedidos.js`, `clientes.js`, `atendimento.js`, `index.js`) expondo `window.NexoAdmin`.
- `public/js/pwa.js`: barra de rede, instalação progressiva e registro do Service Worker.
- `public/js/catalogo/`: módulos do catálogo, modal de produto e carrinho local (`vitrine.js`, `detalhe.js`, `carrinho.js`) expondo `window.NexoVitrine`, `window.NexoDetalhe` e `window.NexoCarrinho`.
- `public/loja.js`: inicialização, roteador por hash, eventos da interface e integração entre catálogo, conta, pedidos e admin.
- `public/*.php`: endpoints JSON (`catalogo.php`, `contato.php`, `conta.php`, `favoritos.php`, `enderecos.php`, `pedidos.php`, `admin.php`).
- `src/sessao.php` e `src/sessao/`: ponto de entrada e módulos especializados de rede/proxies (`rede.php`), ciclo de sessão (`ciclo.php`), CSRF (`csrf.php`), reautenticação admin (`autorizacao.php`) e limitação de login (`limite_login.php`).
- `src/repositorios/` e `src/servicos/`: acesso PDO e regras de negócio separadas por domínio (`src/repositorios/admin/` divide o domínio administrativo em indicadores, produtos, clientes, atendimento, pedidos e paginação sob a fachada `AdminRepositorio.php`).
- `banco/`: `schema.sql`, `migrations/`, `conexao.php`, `importar.php`, `admin.php`, `backup.php`, `restaurar.php`, `docker/`.
- `windows/`: inicializador nativo compilável Windows x64 (`NexoInformatica.cs`, `compilar.ps1`, `empacotar.ps1`, `php.ini`); binários não são versionados.
- `docs/`: documentação técnica (`arquitetura.md`, `auditoria.md`, `backup.md`, `distribuicao-windows.md`, `manutencao.md`, `migracao.md`, `pwa.md`, `seguranca.md`).

## 3. Regras de manutenção e contratos

- **Princípios:** KISS, DRY, YAGNI, responsabilidade única, baixo acoplamento, nomes descritivos e legibilidade sem fragmentação artificial; comentários apenas quando agregarem contexto.
- **Integridade dos testes:** nunca enfraquecer, remover ou ignorar testes apenas para obter aprovação no CI. Investigue a causa raiz antes de corrigir; alterações legítimas em testes devem ser tecnicamente justificadas.
- **Preservar contratos:** não quebrar assinaturas públicas (`window.NexoFormato`, `window.NexoHttp`, `window.NexoFormulario`, `window.NexoVitrine`, `window.NexoDetalhe`, `window.NexoCarrinho`, `window.NexoInstitucional`, `window.NexoContato`, `window.NexoConta`, `window.NexoPedidos`, `window.NexoAdmin`, `window.NexoPwa`) nem contratos JSON dos endpoints PHP.
- **Compatibilidade com CSP estrita (`script-src 'self'; style-src 'self'`):** nunca adicionar handlers inline (`onclick=`, `onload=`) ou `style="..."` nos templates HTML/JS.
- **Compatibilidade com `testes/logica.mjs`:** o mock de VM em Node implementa `document.querySelector` (não `getElementById`) — prefira sempre `querySelector('#id')` em código executado na carga inicial.
- **Não compactar/minificar** código-fonte para reduzir contagem de linhas; não adicionar frameworks, bundlers ou dependências desnecessárias.
- **Ordem de scripts:** ao criar, renomear ou remover qualquer arquivo JS em `public/js/`, atualizar `public/js/manifesto-scripts.json`, `public/index.html` e `public/sw.js` e validar com `node ferramentas/verificar-scripts.mjs`.

## 4. Leitura seletiva e economia de contexto

- Leia primeiro este `AGENTS.md` e depois **somente** os arquivos diretamente relacionados à tarefa.
- Evite reler todo o repositório ou reexecutar testes não relacionados à mudança em andamento.
- Consulte `docs/seguranca.md`, `docs/pwa.md`, `docs/backup.md` ou `banco/README.md` apenas quando a tarefa envolver aquele domínio.

## 5. Comandos de validação

```sh
node ferramentas/verificar-scripts.mjs
node montar.mjs
node testes/logica.mjs
node testes/monitor.mjs
find banco src public testes -name '*.php' -print0 | xargs -0 -n1 php -l
php testes/sessao.php
APP_ENV=test DB_NAME=nexo_test php testes/banco.php
APP_ENV=test DB_NAME=nexo_test php testes/concorrencia.php
python testes/loja.py
BASE_URL=http://127.0.0.1:8080 node testes/e2e.mjs
BASE_URL=http://127.0.0.1:8080 node testes/pwa.mjs
BASE_URL=http://127.0.0.1:8080 node testes/seguranca.mjs
```

## 6. Segurança, escopo e custo zero

- **Nunca** executar `testes/banco.php`, `testes/concorrencia.php` ou `testes/seguranca.mjs` contra produção (`nexo` / Render).
- **Nunca** versionar `.env`, credenciais, backups `.sql` ou dados pessoais reais; usar exclusivamente dados fictícios (`@exemplo.invalid`).
- **Nunca** alterar outros projetos locais ou contratar serviços pagos (custo adicional obrigatório: **R$ 0,00**).
- **Nunca** realizar `git push --force` ou publicar em produção sem validação no CI e autorização explícita.
