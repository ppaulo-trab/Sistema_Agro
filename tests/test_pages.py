"""Verificações de integração do HTML com o servidor HTTP local.

Não precisa de bibliotecas adicionais. Estes testes não simulam o layout do
navegador; verificam recursos, navegação, labels e acessibilidade estrutural.
"""
from html.parser import HTMLParser
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.request import urlopen, Request
from urllib.parse import urljoin

from server import make_server
from backend.auth import register,new_session,COOKIE_NAME

PAGES = ('home', 'cadastro', 'producao', 'cronograma', 'pragas',
         'fertilizantes', 'custos', 'ganho', 'maquinario', 'fornecedores')


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.labels = []
        self.active_links = []
        self.resources = []
        self.links = []
        self.main_count = 0
        self.html_lang = None

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if 'id' in attrs:
            self.ids.append(attrs['id'])
        if tag == 'html':
            self.html_lang = attrs.get('lang', '')
        if tag == 'main':
            self.main_count += 1
        if tag == 'label' and 'for' in attrs:
            self.labels.append(attrs['for'])
        if tag == 'a' and 'href' in attrs:
            self.links.append(attrs['href'])
            if attrs.get('aria-current') == 'page':
                self.active_links.append(attrs['href'])
        if tag == 'script' and 'src' in attrs:
            self.resources.append(attrs['src'])
        if tag == 'link' and attrs.get('rel') == 'stylesheet':
            self.resources.append(attrs['href'])


class PagesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.server = make_server(0, Path(cls.tmp.name) / 'pages.sqlite3')
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f'http://127.0.0.1:{cls.server.server_port}/'
        user=register(cls.server.db_path,{'nome':'Teste','email':'paginas@example.com','senha':'SenhaTeste123'})
        cls.cookie=COOKIE_NAME+'='+new_session(cls.server.db_path,user['id'])

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.tmp.cleanup()

    def test_todas_paginas_e_recursos(self):
        for name in PAGES:
            with self.subTest(page=name):
                url = self.base + 'html/' + name + '.html'
                with urlopen(Request(url,headers={"Cookie":self.cookie})) as response:
                    self.assertEqual(response.status, 200)
                    parser = PageParser()
                    parser.feed(response.read().decode('utf-8'))
                self.assertIn('../css/app.css', parser.resources)
                self.assertIn('../java/dados.js', parser.resources)
                self.assertIn('../java/app.js', parser.resources)
                self.assertIn('../java/navegacao.js', parser.resources)
                self.assertTrue({'app-shell', 'sidebar-toggle', 'sidebar-close', 'sidebar-backdrop', 'header', 'workspace'}.issubset(parser.ids))
                self.assertGreaterEqual(len(parser.resources), 4)
                for resource in parser.resources:
                    with urlopen(urljoin(url, resource)) as response:
                        self.assertEqual(response.status, 200)
                        self.assertTrue(response.read())
                self.assertEqual(parser.active_links, [name + '.html'])
                self.assertTrue(set(p + '.html' for p in PAGES).issubset(parser.links))
                self.assertEqual(parser.main_count, 1)
                self.assertEqual(parser.html_lang.lower(), 'pt-br')
                self.assertEqual(len(parser.ids), len(set(parser.ids)))
                self.assertTrue(set(parser.labels).issubset(parser.ids))
                self.assertIn('app-content', parser.ids)

    def test_raiz_direciona_para_login_ou_fazendas(self):
        with urlopen(self.base) as response:
            self.assertTrue(response.url.endswith('/html/login.html'))
        with urlopen(Request(self.base,headers={'Cookie':self.cookie})) as response:
            self.assertTrue(response.url.endswith('/html/fazendas.html'))

    def test_contas_e_fazendas_paginas_e_recursos(self):
        for name in ('login','registro','fazendas'):
            url=self.base+'html/'+name+'.html'
            with urlopen(Request(url,headers={'Cookie':self.cookie})) as response:
                parser=PageParser()
                parser.feed(response.read().decode('utf-8'))
            self.assertEqual(len(parser.ids),len(set(parser.ids)))
            self.assertTrue(set(parser.labels).issubset(parser.ids))
            self.assertEqual(parser.main_count,1)
            self.assertIn('../java/conta-api.js',parser.resources)
            for resource in parser.resources:
                with urlopen(urljoin(url,resource)) as response:
                    self.assertEqual(response.status,200)


if __name__ == '__main__':
    unittest.main()
