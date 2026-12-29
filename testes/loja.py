from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright
import os
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory='public'))
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    for width in [320,375,390,430,768,1024,1366]:
        page=browser.new_page(viewport={'width':width,'height':844},has_touch=True)
        erros=[]
        page.set_default_timeout(5000)
        page.on('pageerror',lambda e:erros.append(e))
        page.goto('http://127.0.0.1:'+str(server.server_port))
        page.wait_for_selector('.card',timeout=3000)
        def largura():
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        largura()
        if os.environ.get('PREVIEW') and width in [390,1366]:page.screenshot(path=f'/tmp/n{width}.png')
        page.tap('#abrir')
        page.wait_for_selector('#menu[open]')
        page.keyboard.press('Escape')
        page.wait_for_selector('#menu',state='hidden')
        page.tap('#abrir')
        page.tap('#atalhos [data-cat="Componentes"]')
        page.wait_for_selector('#menu',state='hidden')
        page.wait_for_selector('#categoria')
        assert page.locator('.card').count()==12
        page.tap('[data-limpar]')
        assert page.locator('.card').count()==50
        largura()
        page.select_option('#ordem','asc')
        assert '19,90' in page.inner_text('.preco')
        page.fill('#busca','inexistente')
        assert not page.locator('.card').count()
        page.fill('#busca','mecanico')
        page.tap('.fav')
        page.tap('nav a[href="#salvos"]')
        page.wait_for_selector('h1.titulo')
        page.tap('.foto')
        page.tap('dialog [data-add]')
        page.tap('nav a[href="#carrinho"]')
        page.tap('[data-add]')
        page.reload()
        page.wait_for_selector('.total')
        assert '499,80' in page.inner_text('.total')
        largura()
        page.tap('[data-menos]')
        page.tap('[href="#revisao"]')
        page.tap('[data-confirmar]')
        page.wait_for_selector('.painel h1:text-is("Pedidos de teste")')
        assert '249,90' in page.inner_text('main')
        assert page.inner_text('#itens')=='0'
        assert not erros,erros
        print(width,'ok')
        page.close()
    browser.close()
server.shutdown()
