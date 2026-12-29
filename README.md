# Nexo Informática

Uma loja de informática que estou desenvolvendo para o Projeto Prático IV do curso Técnico em Informática para Internet.

Versão publicada: [nexo-informatica-4lj7.onrender.com](https://nexo-informatica-4lj7.onrender.com)

Comecei pelo caminho de quem compra pelo celular. Dá para buscar um produto, abrir a ficha com especificações disponíveis e seletor de quantidade, guardar nos favoritos e revisar o carrinho antes de confirmar uma compra de teste. Para experimentar, busque por `mecanico` sem acento e adicione dois teclados T68. O total deve ser R$ 499,80.

A loja também inclui páginas institucionais (Sobre nós, Perguntas frequentes com `details`/`summary` e Fale conosco). O formulário de contato realiza validação no navegador (`public/js/contato.js`) e no servidor (`public/contato.php`), mas ainda não possui serviço de e-mail ou banco configurado para entrega real de mensagens.

Os 50 produtos são fictícios. A loja não cobra, não envia mercadorias e não pede dados de cartão. O carrinho, os favoritos e os pedidos de teste ficam no navegador. Se você trocar de aparelho ou limpar os dados do site, não verá esse histórico.

## Rodando na sua máquina

Com PHP 8.3, abra o terminal na pasta do projeto e rode:

```sh
php -S 127.0.0.1:8080 -t public
```

Abra [localhost:8080](http://localhost:8080). Sem configurar o banco, a página usa o catálogo de exemplo em `public/produtos.json`.

Se preferir Docker:

```sh
docker build -t nexo-informatica .
docker run --rm -p 127.0.0.1:8080:80 nexo-informatica
```

O contêiner também respeita a variável de ambiente `PORT` e faz bind em `0.0.0.0`, ficando pronto para publicação direta no Render com o catálogo JSON padrão (sem exigir banco de dados ou credenciais no código).

## Publicação no Render

- Tipo de serviço: **Web Service** (ambiente **Docker**).
- Branch: `main`.
- Sem variáveis de ambiente, a aplicação funciona com o catálogo em `public/produtos.json`.
- A porta é configurada automaticamente pela variável `PORT` injetada pelo Render.
- Quando houver um banco MySQL disponível, basta definir `DB_HOST`, `DB_USER`, `DB_PASSWORD` (e opcionalmente `DB_PORT` e `DB_NAME`) no painel de variáveis de ambiente do Render.

## Usando MySQL

Crie uma base vazia chamada `nexo` com UTF-8 (utf8mb4). Habilite o driver PDO MySQL e defina no ambiente do terminal as variáveis `DB_HOST`, `DB_USER` e `DB_PASSWORD`. Para mudar a porta ou o nome da base, use `DB_PORT` e `DB_NAME`.

Rode `php banco/importar.php` com uma conta autorizada a criar a tabela e inserir produtos. O script preserva os registros já cadastrados. Inicie o servidor com uma conta que tenha apenas permissão de leitura. Abra a raiz do site, que usa `index.php`, e confira se a página consulta `catalogo.php`. Acessar `index.html` diretamente abre a versão estática.

Nesta etapa o MySQL serve apenas o catálogo. A simulação de compra não altera o estoque no servidor.

## Testes

Com Node.js 20 ou superior, rode os dois comandos abaixo. O primeiro gera uma prévia em `dist/Nexo.html` que funciona sem servidor. O segundo confere os produtos, a busca, o estoque e os totais nas duas versões.

```sh
node montar.mjs
node testes/logica.mjs
```

Para testar a navegação e a responsividade nas seis resoluções de referência (`320×568`, `390×844`, `412×915`, `768×1024`, `1366×768` e `1920×1080`), use um ambiente Python com Playwright:

```sh
python -m pip install playwright
python -m playwright install chromium
python testes/loja.py
```

## Próximos passos

Quero levar os pedidos para o servidor e criar um painel para atendimento, administração e expedição. Assim a equipe poderá acompanhar o mesmo pedido em computadores diferentes.

## Ilustrações e interface

Os 50 itens usam 16 ilustrações vetoriais feitas para esta loja. Produtos da mesma família compartilham o desenho. Os SVGs ficam em `public/img`. O símbolo da Nexo é feito em CSS e os ícones da interface são caminhos SVG definidos em `public/loja.js`. Tudo funciona sem buscar imagens em outros sites.

Para recriar os desenhos, rode `python ferramentas/ilustracoes.py` na raiz. Isso sobrescreve os 16 SVGs. Se quiser mudar uma ilustração, edite o gerador primeiro. Para adicionar fotos externas, registre autoria, origem, licença e atribuição antes de incluí-las e guarde a autorização de uso quando aplicável.

O menu lateral é dividido em Navegação, Categorias e Institucional, com rolagem independente em telas menores. No celular, os atalhos principais ficam na barra inferior. Os novos ícones de FAQ, contato e seta do acordeão também são caminhos SVG próprios (definidos em `public/loja.js` e `public/js/institucional.js`), e o favicon usa o símbolo geométrico da Nexo em SVG inline. As transições acompanham a preferência de movimento reduzido do sistema.
