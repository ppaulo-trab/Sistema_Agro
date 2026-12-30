# Backend — Safra Viva 3.0

## Organização

- `server.py`: servidor HTTP local, controle de origem e rotas, resposta JSON, leitura de sessão e autorização.
- `backend/auth.py`: validação de nome/e-mail/senha, cadastro, autenticação, geração/revogação de sessões.
- `backend/validation.py`: validação do snapshot agrícola, IDs, números, datas, limites e referências.
- `database.py`: consultas por proprietário e fazenda, operações em lote, controle de revisão e transações.

Python 3.10+, biblioteca padrão. Inicie com `python server.py`.

## API

Todas as alterações (POST/PUT) exigem o cabeçalho `X-Safra-Request: 1`. Quando presente, Origin deve corresponder ao host local. JSON usa Content-Type application/json. O navegador envia o cookie da sessão automaticamente, sem enviar o token no JSON.

| Método | Rota | Função |
|---|---|---|
| POST | /api/auth/register | Cadastro com nome, email, senha; inicia sessão |
| POST | /api/auth/login | Confere e-mail e senha; rotaciona sessão |
| POST | /api/auth/logout | Revoga sessão e limpa cookie |
| GET | /api/me | Identidade pública do usuário atual |
| GET | /api/farms | Conta atual e lista de suas propriedades |
| POST | /api/farms | Cria fazenda vazia (nome obrigatório e cidade opcional) |
| GET | /api/farms/{id}/state | Lê estado e revisão da propriedade |
| PUT | /api/farms/{id}/state | Valida e grava estado com revisão esperada |

O campo de nome da fazenda é obrigatório. Exemplo de cadastro de propriedade (em uma sessão autenticada):

```json
{"nome":"Fazenda Boa Esperança","cidade":"João Pessoa - PB"}
```

O retorno contém ID, nome, cidade, área e quantidade de safras. A primeira revisão é 1.

## Autenticação

1. E-mail é normalizado e possui restrição de unicidade. Senha tem pelo menos 10 caracteres.
2. `register()` gera salt de 16 bytes e deriva o hash com PBKDF2-HMAC-SHA256 (600.000 iterações).
3. `authenticate()` deriva o hash da senha fornecida usando o salt salvo e faz comparação com `hmac.compare_digest`. A mensagem de falha de login é genérica.
4. `new_session()` gera token aleatório de 32 bytes; o banco armazena apenas o SHA-256 do token. O token é enviado em cookie HttpOnly, SameSite=Strict, Path=/, validade de 12 horas.
5. `session_user()` confere hash e expiração, devolvendo apenas ID, nome e e-mail.
6. Logout revoga a sessão no banco e expira o cookie. Novo login invalida o token anterior do navegador.
7. Há limite local de 20 tentativas de autenticação por 60 segundos, em memória. Em produção, usar política persistente e distribuída.

O serviço é local (HTTP em 127.0.0.1); não há TLS ou cookie Secure nessa configuração. Não exponha diretamente à internet.

## Autorização e isolamento

`_require_user()` exige sessão válida; as rotas de estado recebem ID de propriedade, mas nunca confiam em um ID de usuário enviado pelo cliente. O ID vem da sessão. As duas funções de persistência verificam a propriedade com:

```sql
SELECT revision FROM fazenda WHERE id=? AND usuario_id=?;
```

Uma fazenda inexistente ou pertencente a outra pessoa resulta em HTTP 404. É usada uma única transação no PUT: verificação de proprietário e revisão, remoções e inserções em lote e atualização final. Qualquer erro reverte todas as alterações.

Códigos principais: 200/201 sucesso, 400 entrada inválida, 401 sessão ausente/credencial inválida, 403 origem inválida, 404 fazenda indisponível, 409 conflito/conta existente, 413 tamanho excedido, 415 tipo incorreto, 429 limite, 500 falha interna.

## Concorrência e segurança local

A API é servida por threads, SQLite em WAL, uma conexão por operação e BEGIN IMMEDIATE nas escritas. Mantivemos revisão otimista por fazenda; se a revisão do cliente não corresponder à atual, retorna 409, preservando os registros mais novos. O frontend atualiza a tela apenas após resposta confirmada.

Recursos estáticos são limitados a html/css/java/img. Banco, schema, backend e scripts Python não são servidos. O Host aceito é localhost/127.0.0.1. Um cabeçalho não simples mais conferência do Origin, ausência de CORS permissivo e SameSite evitam fluxos cross-site comuns; CSP limita origens dos recursos. Consultas SQL usam parâmetros.

Essas medidas não constituem auditoria de produção. Não há recuperação de senha, verificação de e-mail, RBAC, criptografia em repouso ou HTTPS; uso acadêmico/local.
