# Safra Viva 3.0

Sistema local de gestão agrícola. A versão 3.0 preserva os dez módulos da versão 2.0 e acrescenta **contas individuais e múltiplas fazendas por usuário**.

## Como abrir no Windows

1. Baixe e extraia o ZIP em uma nova pasta. Não apague sua pasta da versão 2.0 caso ela contenha dados.
2. Tenha Python 3.10 ou superior instalado. Dê dois cliques em `iniciar_windows.bat`. Alternativamente, abra a pasta que contém `server.py` no VS Code e execute no terminal:

   ```powershell
   python server.py
   ```

   Se o comando não funcionar, tente `py -3 server.py`. No macOS/Linux, utilize `python3 server.py`.
3. Abra **http://127.0.0.1:8000/** no navegador.
4. Na apresentação inicial, clique em **Entrar** ou **Criar conta**. O formulário escolhido será exibido na mesma página. Para criar uma conta, informe nome, e-mail e senha (mínimo de 10 caracteres).
5. Na tela **Minhas fazendas**, cadastre sua primeira propriedade. Você pode voltar a essa tela e cadastrar tantas propriedades quanto precisar.
6. Abra a fazenda desejada. O menu superior permite alternar de fazenda sem misturar os dados.
7. Clique em **Sair** para encerrar a sessão. Para encerrar o servidor, use Ctrl+C no terminal.

Não abra o HTML diretamente nem execute somente o Live Server: o aplicativo depende do servidor Python e da API SQLite.

## O que há de novo

- Login por nome de conta (e-mail) e senha, registro de conta e encerramento de sessão.
- Senhas processadas com PBKDF2-HMAC-SHA256 e salt exclusivo; sessão com token aleatório e cookie HttpOnly.
- Uma conta pode ter várias propriedades; cada propriedade tem nome e município/UF opcional.
- Autorização conferida no servidor em cada leitura e gravação de fazenda. IDs de safras/insumos/etc. são locais à propriedade.
- Menu de seleção da propriedade no topo de todas as dez telas de gestão.
- Nova fazenda começa vazia; restauração de exemplos e limpeza de dados afetam apenas a fazenda selecionada.
- Banco relacional único, com 12 tabelas, chaves compostas e vínculos por proprietário.
- Importação explícita e opcional do banco da versão 2.0, sem sobrescrever o arquivo antigo.

## Interface e menu lateral

- Apresentação inicial centralizada com os botões Entrar e Criar conta, sem campos visíveis até a escolha. Os dois formulários abrem na mesma página; Voltar retorna à apresentação. Visual verde natural e branco, responsivo e sem frameworks.
- No computador, clique no botão de menu no cabeçalho para recolher ou expandir a barra lateral; a preferência é lembrada no navegador.
- No celular, o menu abre pela esquerda e fecha pelo botão, pelo fundo ou pela tecla Escape.

## Módulos agrícolas preservados

Visão geral, cadastro de safra, produção, cronograma, defensivos/pragas, fertilizantes, custos, ganho futuro, maquinário e fornecedores.

A página Minhas fazendas apresenta suas propriedades, área cultivada e quantidade de safras. A conta não precisa de internet, mas existe apenas no computador que está executando o servidor local. Os cálculos são estimativas baseadas nas informações cadastradas.

## Arquitetura

```mermaid
flowchart LR
  U[Pessoa com conta] --> F[Frontend HTML CSS JS]
  F --> A[Servidor Python e API]
  A --> S[Autenticação e autorização]
  S --> D[(SQLite)]
  D --> P[Fazendas do proprietário]
  P --> E[Safras e demais dados separados por fazenda]
```

O ID da fazenda aparece na URL do painel. Não é uma credencial: a propriedade é acessível somente se pertencer ao usuário identificado pelo cookie de sessão.

## Banco e migração da versão 2.0

O novo arquivo é `data/safraviva_multi.sqlite3`, criado automaticamente. A versão anterior utilizava `data/safraviva.sqlite3`, que não é alterado. Não há importação automática do antigo localStorage, pois o navegador poderia ser compartilhado por pessoas diferentes.

Se você já possuía registros cadastrados na versão 2.0:

1. Abra a versão 3.0, crie sua conta e encerre o servidor.
2. Localize o arquivo `data/safraviva.sqlite3` **da pasta antiga**.
3. No terminal da nova pasta, execute:

   ```powershell
   python importar_v2.py "C:\caminho\Safra-Viva-antigo\data\safraviva.sqlite3"
   ```

4. Informe o e-mail e a senha da sua conta nova. Confirme digitando IMPORTAR.
5. Inicie o servidor novamente. A fazenda importada será exibida como uma nova propriedade. Nenhuma propriedade atual é sobrescrita.

O importador abre o banco antigo em modo somente leitura. Para backup, encerre o servidor e copie o arquivo novo para local protegido. O banco não é criptografado em repouso; preserve as permissões do arquivo.

## Estrutura

```text
Safra-Viva/
├── html/                     # Login, registro, fazendas e 10 módulos agrícolas
├── css/app.css               # Interface responsiva
├── java/                     # Código JavaScript
├── backend/
│   ├── auth.py               # Cadastro, hash de senha, autenticação e sessões
│   └── validation.py         # Validação dos registros agrícolas
├── server.py                 # HTTP, API e autorização
├── database.py               # Consultas e gravações por usuário/fazenda
├── schema.sql                # Esquema relacional v2
├── importar_v2.py            # Importador local autorizado
├── iniciar_windows.bat
├── docs/
└── tests/
```

## Documentação

- [Backend e autenticação](docs/BACKEND.md)
- [Frontend](docs/FRONTEND.md)
- [UI/UX](docs/UI_UX.md)
- [Banco de dados e MER](docs/BANCO_DE_DADOS.md)
- [Testes e validação](docs/VALIDACAO.md)

## Rodar os testes

```powershell
python -m unittest discover -s tests -v
node --test tests/frontend.test.js
```

Node.js 18+ é necessário somente para a suíte JavaScript, não para executar o sistema.

## Limites do ambiente local

O servidor escuta apenas em 127.0.0.1. Esta versão tem autenticação local, mas não foi projetada para publicação pública: não oferece verificação de e-mail, recuperação de senha, compartilhamento de fazendas entre funcionários, serviço de e-mail, HTTPS ou auditoria de produção. Um serviço público deve usar infraestrutura adequada, TLS, cookies Secure, proteção contra abuso persistente, backup e revisão independente de segurança. O SQLite usa números reais para valores estimados, e cada alteração envia uma cópia do estado de uma fazenda; uso com grande volume deve evoluir para operações por registro.
