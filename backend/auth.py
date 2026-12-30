"""Contas e sessões locais. Senhas e tokens nunca são armazenados em texto puro."""
import hashlib
import hmac
import re
import secrets
import sqlite3
import time
from contextlib import closing

from database import _connect, _transaction
from backend.validation import ValidationError

ITERATIONS = 600_000
SESSION_SECONDS = 12 * 60 * 60
COOKIE_NAME = 'safra_session'
EMAIL_PATTERN = re.compile(r'[^@\s]+@[^@\s]+\.[^@\s]+')

class EmailInUse(Exception):
    pass

def _text(value, limit, required=True):
    if not isinstance(value,str) or len(value)>limit or '\x00' in value or (required and not value.strip()):
        raise ValidationError('Preencha os campos com texto válido.')
    try:
        value.encode('utf-8')
    except UnicodeEncodeError:
        raise ValidationError('Texto inválido.')
    return value.strip()

def _email(value):
    email=_text(value,254).casefold()
    if len(email)>254 or not EMAIL_PATTERN.fullmatch(email):
        raise ValidationError('Informe um e-mail válido.')
    return email

def _password(value, new=False):
    if not isinstance(value,str) or not 1<=len(value)<=128 or '\x00' in value:
        raise ValidationError('Informe uma senha válida.')
    if new and len(value)<10:
        raise ValidationError('A senha deve ter pelo menos 10 caracteres.')
    try:
        return value.encode('utf-8')
    except UnicodeEncodeError:
        raise ValidationError('Senha inválida.')

def _fields(payload, names, optional=()):
    if (not isinstance(payload,dict) or not set(names).issubset(payload) or
            set(payload)-set(names)-set(optional)):
        raise ValidationError('Campos da solicitação inválidos.')

def register(path,payload):
    _fields(payload,('nome','email','senha'))
    nome=_text(payload['nome'],120)
    email=_email(payload['email'])
    password=_password(payload['senha'],True)
    salt=secrets.token_bytes(16)
    digest=hashlib.pbkdf2_hmac('sha256',password,salt,ITERATIONS)
    with closing(_connect(path)) as conn, _transaction(conn,write=True):
        try:
            user_id=conn.execute(
                'INSERT INTO usuarios(nome,email,senha_salt,senha_hash,senha_iteracoes,criado_em) VALUES(?,?,?,?,?,?)',
                (nome,email,salt,digest,ITERATIONS,int(time.time()))).lastrowid
        except sqlite3.IntegrityError as exc:
            if 'usuarios.email' in str(exc):
                raise EmailInUse() from exc
            raise
    return {'id':user_id,'nome':nome,'email':email}

def authenticate(path,payload):
    _fields(payload,('email','senha'))
    email=_email(payload['email'])
    password=_password(payload['senha'])
    with closing(_connect(path)) as conn:
        user=conn.execute('SELECT * FROM usuarios WHERE email=?',(email,)).fetchone()
    # Executar o mesmo trabalho criptográfico para e-mail existente ou inexistente.
    salt=user['senha_salt'] if user else bytes(16)
    expected=user['senha_hash'] if user else bytes(32)
    iterations=user['senha_iteracoes'] if user else ITERATIONS
    digest=hashlib.pbkdf2_hmac('sha256',password,salt,iterations)
    if not hmac.compare_digest(digest,expected) or user is None:
        return None
    return {key:user[key] for key in ('id','nome','email')}

def _token_hash(token):
    if not isinstance(token,str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}',token):
        return None
    return hashlib.sha256(token.encode('ascii')).hexdigest()

def new_session(path,user_id,old_token=None):
    """Rotaciona token após login; o banco armazena apenas SHA-256 do segredo aleatório."""
    token=secrets.token_urlsafe(32)
    now=int(time.time())
    with closing(_connect(path)) as conn, _transaction(conn,write=True):
        conn.execute('DELETE FROM sessoes WHERE expira_em<=?',(now,))
        if _token_hash(old_token):
            conn.execute('DELETE FROM sessoes WHERE token_hash=?',(_token_hash(old_token),))
        conn.execute('INSERT INTO sessoes(token_hash,usuario_id,expira_em) VALUES(?,?,?)',
                     (_token_hash(token),user_id,now+SESSION_SECONDS))
    return token

def session_user(path,token):
    digest=_token_hash(token)
    if not digest:
        return None
    with closing(_connect(path)) as conn:
        row=conn.execute(
            """SELECT u.id,u.nome,u.email FROM usuarios u JOIN sessoes s ON s.usuario_id=u.id
               WHERE s.token_hash=? AND s.expira_em>?""",
            (digest,int(time.time()))).fetchone()
        return dict(row) if row else None

def revoke_session(path,token):
    digest=_token_hash(token)
    if digest:
        with closing(_connect(path)) as conn, _transaction(conn,write=True):
            conn.execute('DELETE FROM sessoes WHERE token_hash=?',(digest,))

def validate_farm(payload):
    _fields(payload,('nome',),('cidade',))
    return _text(payload['nome'],500),_text(payload.get('cidade',''),120,False)
