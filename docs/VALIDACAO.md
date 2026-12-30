# Validação — Safra Viva 3.0

## Testes executados

- 23 testes Python: 9 de API/validação, 10 de banco de dados, 3 de recursos e estrutura das páginas e 1 de importação da versão anterior.
- 4 testes JavaScript: cálculos, 10 módulos agrícolas integrados, troca e isolamento de propriedades, e telas de criação de conta/login/cadastro de fazenda.
- Todos os arquivos JavaScript passaram na verificação de sintaxe.

Os testes HTTP e JavaScript usam servidor Python e SQLite reais com arquivos temporários. O frontend é exercitado por DOM simulado. Não foi realizada inspeção visual em Chromium real no ambiente, nem auditoria externa de segurança.

## Comandos

```bash
python -m unittest discover -s tests -v
node --test tests/frontend.test.js
```

## O que foi validado

- Cadastro/Login, e-mail único, senha inválida, senha com hash e salt.
- Cookie HttpOnly, sessão expirada e logout, invalidação de token antigo.
- Requisições sem sessão, origem indevida e tentativa de acesso a fazenda alheia.
- Duas fazendas do mesmo usuário podem ter registros com os mesmos IDs locais sem interferência.
- Uma propriedade criada começa vazia.
- Limpar/restaurar exemplos de uma fazenda não modifica a outra.
- Consulta, criação e edição das funcionalidades agrícolas preservadas.
- Revisão de concorrência, transação, rollback, FKs e restrições.
- Importação do banco antigo numa nova fazenda e comparação dos bytes do arquivo de origem.

## Roteiro manual recomendado

1. Inicie o servidor e abra a raiz. Deve mostrar login.
2. Crie uma conta, adicione Fazenda A e Fazenda B em Minhas fazendas.
3. Abra A, cadastre uma safra e veja a produção. Alterne para B no seletor: a safra não deve aparecer.
4. Cadastre outra safra em B. Retorne a A, confira os registros e indicadores.
5. Saia e crie outra conta. Nenhuma fazenda da primeira conta deve aparecer.
6. Tente abrir a URL do painel de uma fazenda da primeira conta. O sistema deve negar acesso e oferecer retorno para Minhas fazendas.
7. Login na primeira conta deve apresentar as duas propriedades.
8. Faça uma alteração em duas abas da mesma fazenda. A aba antiga deve pedir recarga.
9. Teste filtro, cálculo, custo, estoque, máquinas e fornecedores de cada fazenda.
10. Abra as telas em 390 px e verifique menu, seletor e formulários.
11. Encerre/reinicie o servidor e confirme que contas e dados persistem.
12. Em base de teste, rode o importador para uma conta existente e confirme que surgiu uma propriedade adicional.

A aplicação destina-se ao computador local. Para hospedagem pública, rever segurança, recuperação de senha e autenticação, HTTPS, proteção de dados, auditoria e backup.
