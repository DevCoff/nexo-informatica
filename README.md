# Nexo Informática

[![CI](https://github.com/DevCoff/nexo-informatica/actions/workflows/ci.yml/badge.svg)](https://github.com/DevCoff/nexo-informatica/actions/workflows/ci.yml)

Uma loja de informática que estou desenvolvendo para o Projeto Prático IV do curso Técnico em Informática para Internet.

Versão publicada: [nexo-informatica-4lj7.onrender.com](https://nexo-informatica-4lj7.onrender.com)

Comecei pelo caminho de quem compra pelo celular. Dá para buscar um produto, abrir a ficha com especificações disponíveis e seletor de quantidade, guardar nos favoritos e revisar o carrinho antes de confirmar uma compra de teste. Para experimentar, busque por `mecanico` sem acento e adicione dois teclados T68. O total deve ser R$ 499,80.

A loja também inclui páginas institucionais (Sobre nós, Perguntas frequentes com `details`/`summary`, Fale conosco e aviso de Privacidade em `#privacidade`), a área **Minha conta** (`public/conta.php`, `public/favoritos.php`, `public/enderecos.php`, `public/js/conta/`) com cadastro de cliente, login/logout seguro via sessão PHP com expiração por inatividade e proteção CSRF, edição de perfil, alteração de senha com invalidação de sessões anteriores, exclusão da própria conta pelo cliente, endereços de entrega e favoritos sincronizados, além do fluxo de checkout com pagamento exclusivamente simulado e histórico persistente em **Meus pedidos** (`public/pedidos.php`, `public/js/pedidos/`). A navegação e a montagem do carrinho continuam funcionando como visitante.

Os 50 produtos são fictícios. A loja não cobra, não envia mercadorias e não coleta dados reais de cartão, CVV ou CPF. Na versão portátil/offline (`dist/Nexo.html`), os pedidos ficam salvos apenas no navegador como demonstração local; no ambiente conectado ao banco, os pedidos simulados são persistidos por conta com controle transacional de estoque e idempotência.

## Rodando na sua máquina

Com PHP 8.3, abra o terminal na pasta do projeto e rode:

```sh
php -S 127.0.0.1:8080 -t public
```

Abra [localhost:8080](http://localhost:8080). Sem configurar o banco, a página usa o catálogo de exemplo em `public/produtos.json`.

Se preferir Docker (somente aplicação com catálogo JSON):

```sh
docker build -t nexo-informatica .
docker run --rm -p 127.0.0.1:8080:80 nexo-informatica
```

Para subir a aplicação junto com um banco MySQL 8.4 LTS local via Docker Compose:

```sh
cp .env.example .env
docker compose up --build -d
```

Consulte [docs/arquitetura.md](docs/arquitetura.md) para visão geral das camadas, contratos e pontos de manutenção, [docs/migracao.md](docs/migracao.md) para detalhes de inicialização, importação do catálogo, troca de provedor e rollback, e [docs/backup.md](docs/backup.md) para procedimentos de backup e restauração.

O contêiner respeita a variável de ambiente `PORT` e faz bind em `0.0.0.0`, funcionando tanto localmente quanto em plataformas PaaS (como o Render) sem exigir credenciais na imagem.

## Publicação no Render

- Tipo de serviço: **Web Service** (ambiente **Docker**).
- Branch: `main`.
- Sem variáveis de ambiente, a aplicação funciona com o catálogo em `public/produtos.json`.
- A porta é configurada automaticamente pela variável `PORT` injetada pelo Render.
- Quando houver um banco MySQL disponível, basta definir `DB_HOST`, `DB_USER`, `DB_PASSWORD` (e opcionalmente `DB_PORT` e `DB_NAME`) no painel de variáveis de ambiente do Render.

## Usando MySQL

A estrutura relacional completa fica em `banco/` (documentada em `banco/README.md`) e o acesso aos dados é separado em `src/repositorios/` e `src/servicos/`.

Crie uma base vazia chamada `nexo` com UTF-8 (`utf8mb4`), habilite o driver `pdo_mysql` e configure as variáveis indicadas em `.env.example` (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` e, em conexões externas, `DB_SSL`, `DB_SSL_CA` e `DB_SSL_VERIFY`).

Rode `php banco/importar.php` com uma conta autorizada a criar as tabelas e inserir o catálogo inicial. O script aplica `banco/schema.sql` e preserva os registros já cadastrados em execuções futuras. Para validar o banco localmente:

```sh
php banco/importar.php
APP_ENV=test DB_NAME=nexo_test php testes/banco.php
APP_ENV=test DB_NAME=nexo_test php testes/concorrencia.php
```

Com o banco configurado, `index.php` passa a consultar `catalogo.php` e o formulário de contato (`contato.php`) grava as mensagens na tabela `contatos` com protocolo único, bloqueio de duplicidade e limite de envios. Se o banco configurado estiver indisponível, o servidor responde com HTTP `503` sem expor detalhes internos nem substituir silenciosamente o catálogo por dados antigos.

Sem configurar `DB_HOST`, a aplicação continua funcionando normalmente com o catálogo de exemplo em `public/produtos.json` e o contato informa que o armazenamento está indisponível.

## Testes

Com Node.js 20 ou superior, rode os dois comandos abaixo. O primeiro gera uma prévia em `dist/Nexo.html` que funciona sem servidor. O segundo confere os produtos, a busca, o estoque e os totais nas duas versões.

```sh
node montar.mjs
node testes/logica.mjs
```

A validação de interface em navegador inclui a suíte Python nas seis resoluções de referência (`python testes/loja.py`, com versão fixa em `requirements.txt`), os fluxos E2E em Node (`BASE_URL=http://127.0.0.1:8080 node testes/e2e.mjs` em `390×844` e `1366×768`), os testes de PWA/offline/WebKit (`BASE_URL=http://127.0.0.1:8080 node testes/pwa.mjs`) e os testes defensivos de segurança e privacidade (`BASE_URL=http://127.0.0.1:8080 node testes/seguranca.mjs`). Nos pull requests e pushes na `main`, o workflow `.github/workflows/ci.yml` executa automaticamente todas essas verificações junto ao Docker Compose com MySQL 8.4, testes de banco/concorrência, backup/restauração e persistência após reinício dos contêineres.

A loja também conta com manifesto PWA (`public/manifest.webmanifest`), ícones próprios (`public/img/icon-*.png`), Service Worker restrito a ativos públicos estáticos (`public/sw.js`) e página offline (`public/offline.html`), documentados em [docs/pwa.md](docs/pwa.md). As práticas de segurança de sessão, cabeçalhos HTTP, privacidade e proposta técnica futura de 2FA estão descritas em [docs/seguranca.md](docs/seguranca.md). As atualizações preventivas de dependências são acompanhadas semanalmente pelo Dependabot (`.github/dependabot.yml`), com monitoramento de falhas em `.github/workflows/monitor-dependabot.yml` e orientações de revisão e rollback em [docs/manutencao.md](docs/manutencao.md).

## Próximos passos

O planejamento por etapas está organizado nas [Milestones do repositório](https://github.com/DevCoff/nexo-informatica/milestones). O painel administrativo (`public/admin.php`, `public/js/admin/` e provisionamento via `banco/admin.php`) cobre dashboard, produtos/estoque, pedidos simulados, clientes e atendimento. Para gerar a distribuição Windows x64 com inicializador compilado (`NexoInformatica.exe`) e PHP portátil, consulte [docs/distribuicao-windows.md](docs/distribuicao-windows.md).

## Ilustrações e interface

Os 50 itens usam 16 ilustrações vetoriais feitas para esta loja. Produtos da mesma família compartilham o desenho. Os SVGs ficam em `public/img`. O símbolo da Nexo é feito em CSS e os ícones da interface são caminhos SVG definidos em `public/js/catalogo/vitrine.js`. Tudo funciona sem buscar imagens em outros sites.

Para recriar os desenhos, rode `python ferramentas/ilustracoes.py` na raiz. Isso sobrescreve os 16 SVGs. Se quiser mudar uma ilustração, edite o gerador primeiro. Para adicionar fotos externas, registre autoria, origem, licença e atribuição antes de incluí-las e guarde a autorização de uso quando aplicável.

O menu lateral é dividido em Navegação, Categorias e Institucional, com rolagem independente em telas menores. No celular, os atalhos principais ficam na barra inferior. Os novos ícones de FAQ, contato e seta do acordeão também são caminhos SVG próprios (definidos em `public/js/catalogo/vitrine.js` e `public/js/institucional.js`), e o favicon usa o símbolo geométrico da Nexo em SVG inline. As transições acompanham a preferência de movimento reduzido do sistema.
