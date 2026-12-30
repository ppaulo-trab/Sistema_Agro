#!/usr/bin/env python3
"""Servidor HTTP local do Safra Viva, sem dependências externas."""
import argparse
import json
import logging
import mimetypes
import os
import re
import threading
import time
from collections import deque
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from backend.validation import ValidationError, validate_request
from database import RevisionConflict, FarmNotFound, init_db, read_state, write_state, create_farm, list_farms
from backend.auth import (register, authenticate, new_session, session_user, revoke_session,
                          validate_farm, EmailInUse, COOKIE_NAME, SESSION_SECONDS)

ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / 'data' / 'safraviva_multi.sqlite3'
FARM_STATE = re.compile(r'/api/farms/([1-9][0-9]{0,17})/state')
PUBLIC_HTML = {'/html/login.html','/html/registro.html'}
MAX_BODY = 4 * 1024 * 1024  # Limita a memória ocupada por um envio (4 MiB).
STATIC_DIRS = {'html', 'css', 'java', 'img'}
STATIC_SUFFIXES = {'.html', '.css', '.js', '.svg', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.otf'}
LOG = logging.getLogger('safraviva')


def no_duplicate_keys(pairs):
    """JSON com chaves duplicadas é ambíguo; não aceite uma silenciosamente."""
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'Campo duplicado: {key}')
        result[key] = value
    return result


def no_nonfinite(value):
    raise ValueError(f'Número JSON inválido: {value}')


class SafraServer(ThreadingHTTPServer):
    # Requisições independentes não bloqueiam a interface enquanto outra lê o BD.
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, db_path, root=ROOT):
        self.db_path = Path(db_path).resolve()
        self.root = Path(root).resolve()
        self.attempts = deque()
        self.attempt_lock = threading.Lock()
        super().__init__(address, SafraHandler)


class SafraHandler(BaseHTTPRequestHandler):
    server_version = 'SafraViva/3.0'
    sys_version = ''
    timeout = 15

    def _respond(self, status, body=b'', *, content_type=None, headers=None, cache='no-store'):
        self.send_response(status)
        if content_type:
            self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', cache)
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != 'HEAD' and body:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                # O navegador pode fechar a aba antes do fim da resposta.
                pass

    def _json(self, status, data, headers=None):
        body = json.dumps(data, ensure_ascii=False, allow_nan=False).encode('utf-8')
        self._respond(status, body, content_type='application/json; charset=utf-8', headers=headers)

    def _error(self, status, message):
        self._json(status, {'error': message})

    def send_error(self, code, message=None, explain=None):
        # Mesmo erros do parser HTTP ou de métodos desconhecidos usam JSON.
        self.close_connection = True
        self._error(code, self.responses.get(code, ('Erro HTTP',))[0])

    def _valid_host(self):
        """A aplicação é local; impede acesso por domínios de DNS rebinding."""
        hosts = self.headers.get_all('Host', [])
        if len(hosts) != 1:
            return False
        host = hosts[0]
        try:
            parsed = urlsplit('//'+host)
            return (
                parsed.hostname in ('localhost', '127.0.0.1')
                and not parsed.username and not parsed.password
                and not parsed.path and not parsed.query and not parsed.fragment
                and parsed.port in (None, self.server.server_port)
            )
        except ValueError:
            return False

    def _target(self):
        if not self._valid_host():
            self._error(403, 'Acesso permitido apenas pelo endereço local do servidor.')
            return None
        try:
            parsed = urlsplit(self.path)
            path = unquote(parsed.path, errors='strict')
            if parsed.scheme or parsed.netloc or not path.startswith('/') or '\\' in path or '\x00' in path:
                raise ValueError('Caminho inválido')
            if any(part in ('.', '..') for part in path.split('/')):
                raise ValueError('Caminho inválido')
            return path
        except (ValueError, UnicodeError):
            self._error(400, 'Caminho da requisição inválido.')
            return None

    def _token(self):
        try:
            cookies = SimpleCookie(self.headers.get('Cookie',''))
            item = cookies.get(COOKIE_NAME)
            return item.value if item else None
        except CookieError:
            return None

    def _user(self):
        return session_user(self.server.db_path,self._token())

    def _require_user(self):
        user = self._user()
        if user is None:
            self._error(401,'Entre na sua conta para continuar.')
        return user

    def _cookie(self, token='', age=0):
        # Servidor apenas em HTTP local. Para produção, exigir HTTPS e Secure.
        return f'{COOKIE_NAME}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}'

    def _mutation_allowed(self):
        # Header não simples exige preflight cross-origin (que não é permitido).
        # Origin, quando presente, também precisa corresponder ao host local.
        origin = self.headers.get('Origin')
        if (self.headers.get('X-Safra-Request') != '1' or
                (origin and origin.lower() != 'http://' + self.headers['Host'].lower())):
            self._error(403,'Origem da requisição não permitida.')
            return False
        return True

    def _allow_auth_attempt(self):
        # Límite global do servidor local: reduz tentativas automatizadas de senha.
        now=time.monotonic()
        with self.server.attempt_lock:
            queue=self.server.attempts
            while queue and queue[0] <= now-60:
                queue.popleft()
            if len(queue)>=20:
                self._json(429,{'error':'Muitas tentativas. Aguarde um minuto.'},
                           {'Retry-After':'60'})
                return False
            queue.append(now)
        return True

    def _read_state(self,user,farm_id):
        try:
            state,revision=read_state(self.server.db_path,user['id'],farm_id)
            self._json(200,{'data':state,'revision':revision})
        except FarmNotFound:
            self._error(404,'Fazenda não encontrada.')
        except Exception:
            LOG.exception('Falha na leitura do banco')
            self._error(500,'Não foi possível consultar os dados.')

    def _static(self, path):
        relative = path.lstrip('/')
        parts = Path(relative).parts
        if not parts or parts[0] not in STATIC_DIRS:
            self._error(404, 'Página ou arquivo não encontrado.')
            return
        file = (self.server.root / relative).resolve()
        directory = (self.server.root / parts[0]).resolve()
        # Somente arquivos estáticos conhecidos, sem listagem e sem saída por symlink.
        if not directory.is_relative_to(self.server.root) or not file.is_relative_to(directory) or file.suffix.lower() not in STATIC_SUFFIXES or not file.is_file():
            self._error(404, 'Página ou arquivo não encontrado.')
            return
        try:
            body = file.read_bytes()
        except OSError:
            LOG.exception('Falha de leitura de arquivo estático')
            self._error(500, 'Não foi possível ler o arquivo.')
            return
        if file.suffix.lower() == '.js':
            content_type = 'text/javascript'
        else:
            content_type = mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        if content_type.startswith('text/'):
            content_type += '; charset=utf-8'
        self._respond(200, body, content_type=content_type, cache='no-cache')

    def do_GET(self):
        path=self._target()
        if path is None:
            return
        match=FARM_STATE.fullmatch(path)
        if path in ('/api/me','/api/farms') or match:
            user=self._require_user()
            if user is None:
                return
            if match:
                self._read_state(user,int(match.group(1)))
            elif path=='/api/me':
                self._json(200,{'user':user})
            else:
                self._json(200,{'user':user,'farms':list_farms(self.server.db_path,user['id'])})
        elif path=='/':
            target='/html/fazendas.html' if self._user() else '/html/login.html'
            self._respond(302,headers={'Location':target})
        elif path.startswith('/api/'):
            self._error(404,'Endpoint não encontrado.')
        elif path.startswith('/html/') and path.endswith('.html') and path not in PUBLIC_HTML and not self._user():
            self._respond(302,headers={'Location':'/html/login.html'})
        else:
            self._static(path)

    def do_HEAD(self):
        self.do_GET()

    def _request_body(self):
        if self.headers.get('Transfer-Encoding'):
            self._error(400, 'Transfer-Encoding não suportado.')
            return None
        if self.headers.get_content_type() != 'application/json':
            self._error(415, 'Envie o corpo como application/json.')
            return None
        lengths = self.headers.get_all('Content-Length', [])
        if len(lengths) != 1:
            self._error(411, 'O tamanho Content-Length precisa ser informado.')
            return None
        try:
            length = int(lengths[0])
        except ValueError:
            self._error(400, 'Content-Length inválido.')
            return None
        if length <= 0:
            self._error(400, 'Corpo JSON obrigatório.')
            return None
        if length > MAX_BODY:
            self._error(413, 'Requisição grande demais (limite de 4 MiB).')
            return None
        try:
            body = self.rfile.read(length)
            if len(body) != length:
                raise ValueError('Corpo incompleto')
            payload = json.loads(body.decode('utf-8'), object_pairs_hook=no_duplicate_keys, parse_constant=no_nonfinite)
            if payload is None:
                raise ValueError('Objeto JSON obrigatório')
            return payload
        except TimeoutError:
            self._error(408, 'Tempo de envio excedido.')
        except (UnicodeError, ValueError, RecursionError):
            self._error(400, 'Corpo JSON inválido, incompleto ou ambíguo.')
        return None

    def do_POST(self):
        path=self._target()
        if path is None:
            return
        if path not in ('/api/auth/register','/api/auth/login','/api/auth/logout','/api/farms'):
            self._error(404,'Endpoint não encontrado.')
            return
        if not self._mutation_allowed():
            return
        if path=='/api/auth/logout':
            revoke_session(self.server.db_path,self._token())
            self._json(200,{'ok':True},{'Set-Cookie':self._cookie()})
            return
        if path=='/api/farms':
            user=self._require_user()
            if user is None:
                return
        elif not self._allow_auth_attempt():
            return
        payload=self._request_body()
        if payload is None:
            return
        try:
            if path=='/api/farms':
                nome,cidade=validate_farm(payload)
                farm=create_farm(self.server.db_path,user['id'],nome,cidade)
                self._json(201,{'farm':farm})
                return
            if path=='/api/auth/register':
                user=register(self.server.db_path,payload)
                code=201
            else:
                user=authenticate(self.server.db_path,payload)
                code=200
                if user is None:
                    self._error(401,'E-mail ou senha incorretos.')
                    return
            token=new_session(self.server.db_path,user['id'],self._token())
            self._json(code,{'user':user},{'Set-Cookie':self._cookie(token,SESSION_SECONDS)})
        except ValidationError as exc:
            self._error(400,str(exc))
        except EmailInUse:
            self._error(409,'Esse e-mail já possui uma conta.')
        except Exception:
            LOG.exception('Falha na operação de conta ou fazenda')
            self._error(500,'Não foi possível concluir a operação.')

    def do_PUT(self):
        path=self._target()
        if path is None:
            return
        match=FARM_STATE.fullmatch(path)
        if not match:
            self._error(404,'Endpoint não encontrado.')
            return
        if not self._mutation_allowed():
            return
        user=self._require_user()
        if user is None:
            return
        payload=self._request_body()
        if payload is None:
            return
        try:
            state,revision=validate_request(payload)
            new_revision=write_state(self.server.db_path,user['id'],int(match.group(1)),state,revision)
            self._json(200,{'data':state,'revision':new_revision})
        except ValidationError as exc:
            self._error(400,str(exc))
        except FarmNotFound:
            self._error(404,'Fazenda não encontrada.')
        except RevisionConflict as exc:
            self._json(409,{'error':'Os dados foram atualizados em outra aba. Recarregue para evitar perda de alterações.','revision':exc.current_revision})
        except Exception:
            LOG.exception('Falha ao gravar o banco')
            self._error(500,'Não foi possível salvar os dados.')

    def _unsupported_method(self):
        self._respond(405, json.dumps({'error': 'Método não permitido.'}, ensure_ascii=False).encode('utf-8'), content_type='application/json; charset=utf-8', headers={'Allow': 'GET, HEAD, POST, PUT'})

    do_DELETE = do_PATCH = do_OPTIONS = _unsupported_method


def make_server(port=8000, db_path=DEFAULT_DB, root=ROOT):
    path = Path(db_path).resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    init_db(path)
    return SafraServer(('127.0.0.1', port), path, root)


def main():
    parser = argparse.ArgumentParser(description='Execute o Safra Viva no computador local.')
    parser.add_argument('--port', type=int, default=8000, help='Porta HTTP (padrão: 8000)')
    parser.add_argument('--db', default=os.environ.get('SAFRA_DB_PATH', str(DEFAULT_DB)), help='Caminho do arquivo SQLite')
    options = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format='%(levelname)s: %(message)s')
    try:
        with make_server(options.port, options.db) as server:
            print(f'Safra Viva: abra http://127.0.0.1:{server.server_port}/ no navegador.', flush=True)
            print(f'Banco SQLite: {server.db_path}\nPara encerrar, pressione Ctrl+C.', flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        print('\nServidor encerrado.')
    except (OSError, ValueError, RuntimeError) as exc:
        parser.exit(1, f'Não foi possível iniciar o Safra Viva: {exc}\n')


if __name__ == '__main__':
    main()
