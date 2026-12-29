from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright
import os

RESOLUCOES = [
    ('celular-pequeno', 320, 568, True),
    ('iphone', 390, 844, True),
    ('android', 412, 915, True),
    ('tablet', 768, 1024, True),
    ('notebook', 1366, 768, False),
    ('desktop', 1920, 1080, False),
]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory='public'))
Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}'

try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for nome, width, height, touch in RESOLUCOES:
            context = browser.new_context(
                viewport={'width': width, 'height': height},
                has_touch=touch,
                is_mobile=width <= 768,
            )
            page = context.new_page()
            erros = []
            page.set_default_timeout(5000)
            page.on('pageerror', lambda e: erros.append(e))
            page.goto(url)
            page.wait_for_selector('.card', timeout=3000)

            def acionar(seletor):
                if touch:
                    page.tap(seletor)
                else:
                    page.click(seletor)

            def conferir_largura():
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (nome, width)

            conferir_largura()
            if os.environ.get('PREVIEW') and width in (390, 1366):
                page.screenshot(path=f'/tmp/n{width}.png')

            # Menu hambúrguer: abrir, fechar com Escape e navegar por páginas institucionais
            acionar('#abrir')
            page.wait_for_selector('#menu[open]')
            assert page.get_attribute('#abrir', 'aria-expanded') == 'true'
            page.keyboard.press('Escape')
            page.wait_for_selector('#menu', state='hidden')
            page.wait_for_selector('#abrir[aria-expanded="false"]')

            # Sobre nós
            acionar('#abrir')
            acionar('#menu a[href="#sobre"]')
            page.wait_for_selector('h1:text-is("Sobre a Nexo Informática")')
            conferir_largura()

            # FAQ: expandir e recolher item nativo details/summary
            acionar('#abrir')
            acionar('#menu a[href="#faq"]')
            page.wait_for_selector('h1:text-is("Perguntas frequentes")')
            primeiro_faq = page.locator('.faq-item').first
            assert primeiro_faq.get_attribute('open') is None
            acionar('.faq-item summary >> nth=0')
            assert primeiro_faq.get_attribute('open') is not None
            acionar('.faq-item summary >> nth=0')
            assert primeiro_faq.get_attribute('open') is None
            conferir_largura()

            # Botão voltar do navegador (#faq -> #sobre)
            page.go_back()
            page.wait_for_selector('h1:text-is("Sobre a Nexo Informática")')

            # Página de contato: validação de campos inválidos e preservação de dados
            acionar('#abrir')
            acionar('#menu a[href="#contato"]')
            page.wait_for_selector('#form-contato')
            page.fill('#contato-nome', 'A')
            page.fill('#contato-email', 'invalido')
            page.fill('#contato-assunto', 'Oi')
            page.fill('#contato-mensagem', 'curta')
            acionar('#contato-enviar')
            assert page.locator('#erro-nome').inner_text() != ''
            assert page.locator('#erro-email').inner_text() != ''
            assert page.input_value('#contato-nome') == 'A'
            conferir_largura()

            # Navegar para categoria Componentes pelo menu
            acionar('#abrir')
            acionar('#atalhos [data-cat="Componentes"]')
            page.wait_for_selector('#menu', state='hidden')
            page.wait_for_selector('#categoria')
            assert page.locator('.card').count() == 12
            conferir_largura()

            # Filtros, ordenação e busca sem acento
            acionar('[data-limpar]')
            assert page.locator('.card').count() == 50
            page.select_option('#ordem', 'asc')
            assert '19,90' in page.inner_text('.preco')
            page.select_option('#ordem', 'desc')
            assert '4.199,90' in page.inner_text('.preco')
            page.fill('#busca', 'inexistente')
            assert page.locator('.card').count() == 0
            page.fill('#busca', 'mecanico')
            assert page.locator('.card').count() == 1
            page.keyboard.press('Enter')
            assert page.evaluate('document.activeElement !== document.querySelector("#busca")')

            # Modal de detalhes: especificações, favoritos no modal, seletor de quantidade e limite de estoque
            acionar('.foto')
            page.wait_for_selector('#detalhe[open]')
            assert page.locator('.detalhe-specs li').count() >= 3
            acionar('#detalhe [data-fav]')
            assert page.get_attribute('#detalhe [data-fav]', 'aria-pressed') == 'true'
            acionar('#detalhe [data-modal-qtd="1"]')
            assert page.inner_text('#modal-qtd') == '2'
            acionar('#detalhe [data-add]')
            page.wait_for_selector('#detalhe', state='hidden')

            # Favoritos sincronizados
            acionar('nav a[href="#salvos"]')
            page.wait_for_selector('h1.titulo')
            assert page.locator('.card').count() == 1

            # Carrinho, persistência local e controle de estoque (T68 tem estoque = 4)
            acionar('nav a[href="#carrinho"]')
            page.reload()
            page.wait_for_selector('.total')
            assert '499,80' in page.inner_text('.total')
            conferir_largura()

            acionar('[data-add]')
            acionar('[data-add]')
            acionar('[data-add]')
            assert 'Limite em estoque: 4' in page.inner_text('#aviso')
            assert page.inner_text('#itens') == '4'

            # Revisão e confirmação da simulação
            for _ in range(3):
                acionar('[data-menos]')
            acionar('[href="#revisao"]')
            acionar('[data-confirmar]')
            page.wait_for_selector('.painel h1:text-is("Pedidos de demonstração local")')
            assert '249,90' in page.inner_text('main')
            assert page.inner_text('#itens') == '0'
            assert not erros, erros
            print(f'{nome} ({width}x{height}) ok')
            context.close()

        # Preferência de movimento reduzido
        ctx_rm = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        p_rm = ctx_rm.new_page()
        p_rm.goto(url)
        p_rm.wait_for_selector('.card')
        p_rm.click('#abrir')
        assert p_rm.evaluate('getComputedStyle(document.querySelector("#menu")).animationName') == 'none'
        ctx_rm.close()

        browser.close()
finally:
    server.shutdown()
