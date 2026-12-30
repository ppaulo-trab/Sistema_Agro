# Banco de dados — Safra Viva 3.0

SQLite relacional único (`data/safraviva_multi.sqlite3`). Esquema em `schema.sql`, versão interna 2. Executado automaticamente ao iniciar o servidor. O arquivo legado da versão 2.0 permanece separado.

## Modelo entidade-relacionamento

```mermaid
erDiagram
  USUARIOS ||--o{ FAZENDA : possui
  USUARIOS ||--o{ SESSOES : autentica
  FAZENDA ||--o{ SAFRAS : cultiva
  SAFRAS ||--o{ ETAPAS : planeja
  SAFRAS ||--o{ CUSTOS_SAFRA : registra
  CATEGORIAS_CUSTO ||--o{ CUSTOS_SAFRA : classifica
  SAFRAS ||--o{ INSUMOS : precisa
  FAZENDA ||--o{ MAQUINAS : possui
  FAZENDA ||--o{ FORNECEDORES : cadastra
  FORNECEDORES ||--o{ FORNECEDOR_CATEGORIA : associa
  CATEGORIAS_FORNECEDOR ||--o{ FORNECEDOR_CATEGORIA : classifica
  USUARIOS {
    int id PK
    text nome
    text email UK
    blob senha_salt
    blob senha_hash
    int senha_iteracoes
  }
  FAZENDA {
    int id PK
    int usuario_id FK
    text nome
    text cidade
    int revision
  }
  SAFRAS {
    int fazenda_id PK,FK
    int id PK
    text cultura
    real area
  }
  SESSOES {
    text token_hash PK
    int usuario_id FK
    int expira_em
  }
```

## Tabelas e chaves

| Tabela | Chave primária | Responsabilidade |
|---|---|---|
| usuarios | id | Nome, e-mail único, salt, hash de senha e iterações |
| sessoes | token_hash | Sessão com expiração e vínculo à conta |
| fazenda | id | Proprietário, nome, cidade, próxima ID e revisão |
| safras | (fazenda_id,id) | Talhões, cultura, produtividade, preço e manejo |
| categorias_custo | nome | Categorias de custo |
| custos_safra | (fazenda_id,safra_id,categoria) | Valor dos custos planejados |
| etapas | (fazenda_id,safra_id,id) | Etapas e datas |
| insumos | (fazenda_id,id) | Estoque e necessidades por safra |
| maquinas | (fazenda_id,id) | Horímetro, status e revisões |
| fornecedores | (fazenda_id,id) | Parceiros e contatos |
| categorias_fornecedor | nome | Categorias de fornecedores |
| fornecedor_categoria | (fazenda_id,fornecedor_id,categoria) | Associação muitos-para-muitos |

**Relação principal:** um usuário tem zero ou várias fazendas (1:N), mas cada fazenda tem exatamente um proprietário. Uma fazenda tem registros próprios, mesmo que nomes e IDs locais sejam iguais aos de outra.

Nas tabelas-filhas, a FK composta `(fazenda_id,safra_id)` aponta para `safras(fazenda_id,id)`. Isso impede que um insumo ou etapa seja ligado a uma safra de outra propriedade. A FK composta de fornecedores usa o mesmo princípio. A safra selecionada também é limitada à mesma fazenda.

## Query de exemplo

Listar exclusivamente as propriedades de um usuário:

```sql
SELECT f.id, f.nome, f.cidade,
       COUNT(s.id) AS safras, COALESCE(SUM(s.area), 0) AS area
FROM fazenda f
LEFT JOIN safras s ON s.fazenda_id = f.id
WHERE f.usuario_id = ?
GROUP BY f.id
ORDER BY f.nome;
```

Consultar safras de uma fazenda com verificação de proprietário:

```sql
SELECT s.talhao, s.cultura, s.area
FROM safras s JOIN fazenda f ON f.id = s.fazenda_id
WHERE f.id = ? AND f.usuario_id = ?;
```

O símbolo ? é um parâmetro preenchido pelo driver SQLite. Não se concatena entrada digitada em SQL.

## ACID e performance

As operações de leitura são feitas em lote; mapas por ID organizam etapas e custos sem consultas repetidas para cada safra. Índices incluem usuário na fazenda e fazenda nos filtros agrícolas. O envio de estado completo é preservado da versão 2.0; a atualização só afeta a propriedade indicada, com DELETEs escopados e inserções `executemany`. O rollback preserva dados em falhas. Revisões são independentes por fazenda e evitam sobrescritas entre abas.

Os IDs são compostos e restrições CHECK validam data, valores e opções; o servidor reforça limites de negócio. WAL permite leituras concorrentes. Para grandes volumes, recomendamos operações incrementais por entidade, paginação e benchmark com carga representativa.

## Migração e backup

A nova base não importa registros de navegador automaticamente, pois não há vínculo comprovado com uma conta. O importador local `importar_v2.py` pede credenciais da conta existente e confirmação explícita; cria uma nova propriedade e copia os registros numa transação, lendo o banco antigo sem gravar nele.

Encerre o servidor antes de copiar a base para backup. Proteja o arquivo porque não existe criptografia em repouso. Valores financeiros REAL são estimativas e não substituem modelagem contábil com valores inteiros em centavos.
