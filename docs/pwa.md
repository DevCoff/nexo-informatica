# Experiência mobile e PWA — Nexo Informática

A loja pode ser instalada como Progressive Web App (PWA) com modo `standalone`, ícones próprios gerados a partir do símbolo geométrico da Nexo (`ferramentas/icones_pwa.mjs`) e política de cache estritamente segura.

## Instalação

### Android (Chrome / Edge)

1. Acesse a URL publicada em HTTPS.
2. Abra o menu lateral (`☰`) e toque na opção discreta **Instalar aplicativo** (ou use o menu do navegador → *Instalar aplicativo*).
3. Após instalado, a opção de instalação é ocultada automaticamente no modo `standalone`.

### iOS / iPadOS (Safari)

1. Acesse a URL publicada no Safari.
2. Abra o menu lateral (`☰`) e toque em **Instalar aplicativo** para ver a orientação rápida, ou toque diretamente no botão **Compartilhar** do Safari e escolha **Adicionar à Tela de Início**.

### Desktop (Chrome / Edge)

1. Clique no ícone de instalação na barra de endereços ou abra o menu lateral (`☰`) → **Instalar aplicativo**.

## Política de cache e segurança do Service Worker (`public/sw.js`)

O Service Worker utiliza cache versionado (`nexo-static-v1`), removendo automaticamente apenas caches antigos com o prefixo `nexo-static-`.

- **O que entra em Cache Storage (allowlist estrita):** somente ativos públicos estáticos (`estilo.css`, scripts em `loja.js` e `js/*.js`, `manifest.webmanifest`, `offline.html`, ícones em `icons/*.png` e as 16 ilustrações em `img/*.svg`).
- **Estratégia:** `network-first` para CSS, JS e manifesto (garantindo atualização imediata em novos deploys no Render); `cache` com revalidação em segundo plano para ícones/SVGs; `network-only` com fallback para `offline.html` em navegações HTML.
- **Cabeçalhos HTTP:** `sw.js` e `manifest.webmanifest` são servidos com `Cache-Control: no-cache, must-revalidate` no Apache (`Dockerfile`).
- **O que NUNCA entra em Cache Storage:** endpoints `.php` (`catalogo.php`, `conta.php`, `favoritos.php`, `enderecos.php`, `pedidos.php`, `contato.php`, `admin.php`, `index.php`), `produtos.json`, respostas autenticadas, sessões, tokens CSRF, dados pessoais ou requisições de escrita (`POST`).
- **Versão portátil (`dist/Nexo.html`):** o Service Worker não é registrado em `file://` nem no modo `data-modo="portatil"`.

## Comportamento e limitações offline

- Se a conexão cair durante a navegação, uma barra discreta informa a perda de rede e oferece o botão **Tentar novamente** (que testa conectividade real ignorando o cache).
- O carrinho local continua preservado no navegador.
- Preços, estoque, autenticação, favoritos remotos, endereços, checkout online e painel administrativo **exigem conexão ativa** — o sistema bloqueia falsas confirmações offline e **não reenvia pedidos automaticamente** ao reconectar.
- Sem notificações push, rastreamento ou publicidade.

## Validação emulada vs. aparelhos físicos

Os testes automatizados (`testes/pwa.mjs`, `testes/e2e.mjs` e `testes/loja.py`) validam manifesto, ícones, Service Worker, Cache Storage, simulação offline, responsividade nas seis resoluções (`320×568` a `1920×1080` + paisagem) e WebKit em ambiente emulado. A instalação real na tela inicial de aparelhos físicos Android e iOS depende de validação manual em dispositivo após o deploy em HTTPS.
