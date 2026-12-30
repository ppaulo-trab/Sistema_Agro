"""Testes do contrato HTTP, concorrência e validação (biblioteca padrão)."""
import copy
import http.client
import json
import sqlite3
import time
import tempfile
import threading
import unittest
from pathlib import Path

from backend.validation import ValidationError, validate_state
from server import MAX_BODY, make_server


def sample_state():
    return {
        'proximoId': 100, 'exemplo': False, 'fazenda': 'Fazenda Teste', 'selecionada': 1,
        'safras': [{
            'id': 1, 'talhao': 'A', 'cultura': 'Soja', 'area': 42, 'solo': 'Argiloso',
            'manejo': 'Plantio direto', 'unidade': 'sc', 'produtividade': 62, 'preco': 112,
            'observacoes': '',
            'custos': {'sementes': 100, 'maoDeObra': 200, 'combustivel': 300, 'manutencao': 0, 'outros': 0},
            'etapas': [{'id': 1, 'nome': 'Plantio', 'inicio': '2026-12-29', 'fim': '2026-12-30'}],
        }],
        'insumos': [{'id': 1, 'tipo': 'fertilizante', 'nome': 'Adubo', 'safraId': 1,
                     'unidade': 'kg', 'possui': 3, 'precisa': 5, 'preco': 10.1}],
        'maquinas': [{'id': 1, 'nome': 'Trator', 'tipo': 'Trator', 'ano': 2020,
                      'horas': 100, 'ultima': 95, 'intervalo': 10, 'status': 'Disponível'}],
        'fornecedores': [{'id': 1, 'nome': 'Teste', 'categorias': ['Sementes', 'Fertilizantes'],
                          'contato': 'Ana', 'telefone': '012345', 'cidade': 'João Pessoa',
                          'prazo': 5, 'pagamento': 'À vista', 'nota': 5, 'produtos': 'Sementes'}],
    }


class ValidationTest(unittest.TestCase):
    def test_valid_document(self):
        state = sample_state()
        self.assertIs(validate_state(state), state)

    def test_invalid_data(self):
        checks = [
            ('data.fazenda', lambda s: s.update(fazenda='   ')),
            ('data.proximoId', lambda s: s.update(proximoId=True)),
            ('data.selecionada', lambda s: s.update(selecionada=99)),
            ('data.insumos[0].safraId', lambda s: s['insumos'][0].update(safraId=999)),
            ('data.insumos[0].preco', lambda s: s['insumos'][0].update(preco=-1)),
            ('data.safras[0].area', lambda s: s['safras'][0].update(area=float('inf'))),
            ('data.safras[0].area', lambda s: s['safras'][0].update(area=0)),
            ('data.safras[0].etapas[0].fim', lambda s: s['safras'][0]['etapas'][0].update(fim='2026-01-01')),
            ('data.safras[0].etapas[0].inicio', lambda s: s['safras'][0]['etapas'][0].update(inicio='2026-02-30')),
            ('data.safras[1].id', lambda s: s['safras'].append(copy.deepcopy(s['safras'][0]))),
            ('data.maquinas[0].ultima', lambda s: s['maquinas'][0].update(ultima=101)),
            ('data.maquinas[0].ano', lambda s: s['maquinas'][0].update(ano=1940)),
            ('data.fornecedores[0].nota', lambda s: s['fornecedores'][0].update(nota=8)),
            ('data.fornecedores[0].categorias', lambda s: s['fornecedores'][0].update(categorias=['Sementes', 'Sementes'])),
            ('data.fornecedores[0].categorias', lambda s: s['fornecedores'][0].update(categorias=[[]])),
            ('data', lambda s: s.update(naoExiste='x')),
        ]
        for expected, mutate in checks:
            with self.subTest(field=expected):
                state = sample_state()
                mutate(state)
                with self.assertRaises(ValidationError) as error:
                    validate_state(state)
                self.assertIn(expected, str(error.exception))


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.server = make_server(0, Path(self.temp.name) / 'teste.sqlite3')
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.stop_server)
        self.cookie=None
        status,user,headers=self.request('POST','/api/auth/register',{'nome':'Teste','email':'teste@example.com','senha':'SenhaTeste123'})
        self.assertEqual(status,201)
        self.cookie=headers['Set-Cookie'].split(';',1)[0]
        self.user=user['user']
        status,body,_=self.request('POST','/api/farms',{'nome':'Minha fazenda','cidade':'João Pessoa'})
        self.assertEqual(status,201)
        self.farm_id=body['farm']['id']
        self.endpoint=f'/api/farms/{self.farm_id}/state' 

    def stop_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)

    def request(self, method, path, payload=None, raw=None, headers=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
        try:
            head = dict(headers or {})
            if self.cookie and 'Cookie' not in head: head['Cookie']=self.cookie
            if method in ('POST','PUT'): head.setdefault('X-Safra-Request','1')
            if payload is not None:
                raw = json.dumps(payload).encode('utf-8')
            if raw is not None:
                head.setdefault('Content-Type', 'application/json')
            conn.request(method, path, body=raw, headers=head)
            response = conn.getresponse()
            body = response.read()
            if body and response.getheader('Content-Type', '').startswith('application/json'):
                body = json.loads(body)
            return response.status, body, dict(response.getheaders())
        finally:
            conn.close()

    def test_initial_and_persistence_and_conflict(self):
        status, body, _ = self.request('GET', self.endpoint)
        self.assertEqual(status,200);self.assertEqual(body['data']['safras'],[]);self.assertEqual(body['revision'],1)
        state = sample_state()
        status, body, _ = self.request('PUT', self.endpoint, {'data': state, 'revision': 1})
        self.assertEqual((status, body), (200, {'data': state, 'revision': 2}))
        self.assertEqual(self.request('GET', self.endpoint)[:2], (200, body))
        state['fazenda'] = 'Duas abas'
        status, body, _ = self.request('PUT', self.endpoint, {'data': state, 'revision': 1})
        self.assertEqual(status, 409)
        self.assertEqual(body['revision'], 2)
        self.assertEqual(self.request('GET', self.endpoint)[1]['data']['fazenda'], 'Fazenda Teste')
        status, body, _ = self.request('PUT', self.endpoint, {'data': state, 'revision': 2})
        self.assertEqual((status, body['revision']), (200, 3))

    def test_validation_and_malformed_payload(self):
        state = sample_state()
        state['insumos'][0]['safraId'] = 9
        status, body, _ = self.request('PUT', self.endpoint, {'data': state, 'revision': 1})
        self.assertEqual(status, 400)
        self.assertIn('safraId', body['error'])
        for body in (b'null', b'{', b'{"revision":0,"revision":1}', b'{"revision":NaN}'):
            with self.subTest(body=body):
                self.assertEqual(self.request('PUT', self.endpoint, raw=body)[0], 400)
        self.assertEqual(self.request('PUT', self.endpoint, raw=b'{}', headers={'Content-Type': 'text/plain'})[0], 415)
        self.assertEqual(self.request('PUT', self.endpoint, raw=b'', headers={'Content-Length': str(MAX_BODY + 1)})[0], 413)
        self.assertEqual(self.request('GET', self.endpoint)[1]['revision'], 1)

    def test_host_origin_and_static_boundaries(self):
        status, _, headers = self.request('GET', '/')
        self.assertEqual(status, 302)
        self.assertEqual(headers['Location'], '/html/fazendas.html')
        status, body, headers = self.request('GET', '/html/home.html')
        self.assertEqual(status, 200)
        self.assertIn(b'Safra Viva', body)
        self.assertEqual(headers['X-Content-Type-Options'], 'nosniff')
        self.assertEqual(self.request('HEAD', '/html/home.html')[:2], (200, b''))
        self.assertEqual(self.request('GET', '/java/dados.js')[0], 200)
        self.assertEqual(self.request('GET', '/html/%2e%2e/server.py')[0], 400)
        self.assertEqual(self.request('GET', '/schema.sql')[0], 404)
        self.assertEqual(self.request('GET', '/data/safraviva.sqlite3')[0], 404)
        self.assertEqual(self.request('GET', self.endpoint, headers={'Host': 'evil.example'})[0], 403)
        self.assertEqual(self.request('PUT', self.endpoint, {'data': sample_state(), 'revision': 1}, headers={'Origin': 'https://evil.example'})[0], 403)
        self.assertEqual(self.request('POST', self.endpoint)[0], 404)

    def test_two_simultaneous_writes(self):
        responses = []
        lock = threading.Lock()
        barrier = threading.Barrier(2)

        def save(name):
            state = sample_state()
            state['fazenda'] = name
            barrier.wait(timeout=2)
            result = self.request('PUT', self.endpoint, {'data': state, 'revision': 1})
            with lock:
                responses.append(result[0])
        workers = [threading.Thread(target=save, args=(name,)) for name in ('A', 'B')]
        for worker in workers:
            worker.start()
        for worker in workers:
            worker.join(5)
        self.assertEqual(sorted(responses), [200, 409])
        self.assertEqual(self.request('GET', self.endpoint)[1]['revision'], 2)


    def test_auth_sessions_expiry_and_logout(self):
        self.assertEqual(self.request('GET','/api/farms',headers={'Cookie':''})[0],401)
        self.assertEqual(self.request('GET','/html/home.html',headers={'Cookie':''})[0],302)
        self.assertEqual(self.request('POST','/api/auth/login',{'email':'teste@example.com','senha':'errada'},headers={'Cookie':''})[0],401)
        self.assertEqual(self.request('POST','/api/auth/register',{'nome':'Teste','email':'TESTE@example.com','senha':'SenhaTeste123'})[0],409)
        status,body,h=self.request('POST','/api/auth/login',{'email':'TESTE@example.com','senha':'SenhaTeste123'})
        self.assertEqual(status,200);self.assertEqual(body['user']['id'],self.user['id'])
        self.assertIn('HttpOnly',h['Set-Cookie']);self.assertIn('SameSite=Strict',h['Set-Cookie'])
        old=self.cookie;self.cookie=h['Set-Cookie'].split(';',1)[0]
        self.assertNotEqual(old,self.cookie)
        self.assertEqual(self.request('GET','/api/me',headers={'Cookie':old})[0],401)
        with sqlite3.connect(self.server.db_path) as conn:
            row=conn.execute('SELECT senha_hash,senha_salt FROM usuarios').fetchone()
            self.assertIsInstance(row[0],bytes);self.assertNotEqual(row[0],b'SenhaTeste123')
            stored=conn.execute('SELECT token_hash FROM sessoes').fetchone()[0]
            self.assertNotEqual(stored,self.cookie.split('=',1)[1])
        self.assertEqual(self.request('POST','/api/auth/logout')[0],200)
        self.assertEqual(self.request('GET','/api/me')[0],401)
        _,_,h=self.request('POST','/api/auth/login',{'email':'teste@example.com','senha':'SenhaTeste123'})
        self.cookie=h['Set-Cookie'].split(';',1)[0]
        with sqlite3.connect(self.server.db_path) as conn:
            conn.execute('UPDATE sessoes SET expira_em=?',(int(time.time())-1,))
        self.assertEqual(self.request('GET','/api/me')[0],401)

    def test_cross_user_and_cross_farm_authorization(self):
        first=self.cookie
        _,body,_=self.request('POST','/api/farms',{'nome':'Outra própria'})
        other=body['farm']['id']
        private=sample_state()
        self.assertEqual(self.request('PUT',self.endpoint,{'data':private,'revision':1})[0],200)
        self.assertEqual(self.request('GET',f'/api/farms/{other}/state')[1]['data']['safras'],[])
        status,body,h=self.request('POST','/api/auth/register',{'nome':'Outro','email':'outro@example.com','senha':'SenhaOutro123'},headers={'Cookie':''})
        self.assertEqual(status,201)
        self.cookie=h['Set-Cookie'].split(';',1)[0]
        self.assertEqual(self.request('GET','/api/farms')[1]['farms'],[])
        self.assertEqual(self.request('GET',self.endpoint)[0],404)
        self.assertEqual(self.request('PUT',self.endpoint,{'data':private,'revision':2})[0],404)
        self.assertEqual(self.request('GET',f'/api/farms/{other}/state')[0],404)
        self.assertEqual(self.request('GET',self.endpoint,headers={'Cookie':first})[1]['data'],private)

    def test_csrf_e_validacao_de_conta(self):
        self.assertEqual(self.request('POST','/api/farms',{'nome':'Teste'},headers={'X-Safra-Request':''})[0],403)
        self.assertEqual(self.request('POST','/api/farms',{'nome':'Teste'},headers={'Origin':'https://evil.example'})[0],403)
        self.assertEqual(self.request('POST','/api/auth/register',{'nome':'A','email':'a@example.com','senha':'curta'})[0],400)
        self.assertEqual(self.request('POST','/api/farms',{'nome':'  '})[0],400)
        self.assertEqual(self.request('GET','/api/state')[0],404)


if __name__ == '__main__':
    unittest.main()
