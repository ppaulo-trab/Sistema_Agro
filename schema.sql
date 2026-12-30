-- Safra Viva | SQLite, versão 2 (multiusuário e múltiplas fazendas)
-- O backend ativa foreign_keys em todas as conexões.
-- As alterações de estado são atômicas: nenhuma tabela é escrita de forma isolada.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

-- Contas individuais e sessões autenticadas: nunca armazenar senhas nem tokens em texto.
CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
    email TEXT NOT NULL UNIQUE CHECK (length(email) BETWEEN 3 AND 254),
    senha_salt BLOB NOT NULL,
    senha_hash BLOB NOT NULL,
    senha_iteracoes INTEGER NOT NULL CHECK (senha_iteracoes >= 100000),
    criado_em INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessoes (
    token_hash TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    expira_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessoes_usuario ON sessoes(usuario_id);
CREATE INDEX IF NOT EXISTS idx_sessoes_expiracao ON sessoes(expira_em);

-- Cada fazenda pertence a exatamente um usuário. IDs globais de fazenda;
-- IDs de safras e demais registros são independentes por fazenda.
CREATE TABLE IF NOT EXISTS fazenda (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    nome TEXT NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 500),
    cidade TEXT NOT NULL DEFAULT '',
    proximo_id INTEGER NOT NULL DEFAULT 100 CHECK (typeof(proximo_id) = 'integer' AND proximo_id BETWEEN 1 AND 2147483647),
    exemplo INTEGER NOT NULL DEFAULT 0 CHECK (exemplo IN (0, 1)),
    selecionada_id INTEGER,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (typeof(revision) = 'integer' AND revision >= 1),
    criado_em INTEGER NOT NULL,
    FOREIGN KEY(id, selecionada_id) REFERENCES safras(fazenda_id,id)
        DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS idx_fazendas_usuario ON fazenda(usuario_id, id);

CREATE TABLE IF NOT EXISTS safras (
    id INTEGER NOT NULL CHECK (id BETWEEN 1 AND 2147483647),
    fazenda_id INTEGER NOT NULL REFERENCES fazenda(id) ON DELETE CASCADE,
    ordem INTEGER NOT NULL CHECK (typeof(ordem) = 'integer' AND ordem >= 0),
    talhao TEXT NOT NULL CHECK (length(trim(talhao)) > 0),
    cultura TEXT NOT NULL CHECK (length(trim(cultura)) > 0),
    area REAL NOT NULL CHECK (typeof(area) IN ('integer','real') AND area > 0 AND area <= 1000000000000),
    solo TEXT NOT NULL CHECK (length(trim(solo)) > 0),
    manejo TEXT NOT NULL CHECK (length(trim(manejo)) > 0),
    unidade TEXT NOT NULL CHECK (length(trim(unidade)) > 0),
    produtividade REAL NOT NULL CHECK (typeof(produtividade) IN ('integer','real') AND produtividade BETWEEN 0 AND 1000000000000),
    preco REAL NOT NULL CHECK (typeof(preco) IN ('integer','real') AND preco BETWEEN 0 AND 1000000000000),
    observacoes TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (fazenda_id, id),
    UNIQUE (fazenda_id, ordem)
);

-- Custos de cada safra são ligados a uma categoria reutilizável.
CREATE TABLE IF NOT EXISTS categorias_custo (
    nome TEXT PRIMARY KEY NOT NULL CHECK (nome IN ('sementes', 'maoDeObra', 'combustivel', 'manutencao', 'outros'))
);
INSERT OR IGNORE INTO categorias_custo (nome)
VALUES ('sementes'), ('maoDeObra'), ('combustivel'), ('manutencao'), ('outros');

CREATE TABLE IF NOT EXISTS custos_safra (
    fazenda_id INTEGER NOT NULL,
    safra_id INTEGER NOT NULL,
    categoria TEXT NOT NULL REFERENCES categorias_custo(nome),
    valor REAL NOT NULL CHECK (typeof(valor) IN ('integer','real') AND valor BETWEEN 0 AND 1000000000000),
    PRIMARY KEY (fazenda_id, safra_id, categoria),
    FOREIGN KEY(fazenda_id, safra_id) REFERENCES safras(fazenda_id,id) ON DELETE CASCADE
);

-- Os IDs de etapas são locais: uma safra pode ter a etapa 1,
-- e outra safra também pode ter a etapa 1.
CREATE TABLE IF NOT EXISTS etapas (
    fazenda_id INTEGER NOT NULL,
    safra_id INTEGER NOT NULL,
    id INTEGER NOT NULL CHECK (typeof(id) = 'integer' AND id BETWEEN 1 AND 2147483647),
    ordem INTEGER NOT NULL CHECK (typeof(ordem) = 'integer' AND ordem >= 0),
    nome TEXT NOT NULL CHECK (length(trim(nome)) > 0),
    inicio TEXT NOT NULL CHECK (
        inicio GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        AND substr(inicio, 1, 4) BETWEEN '0001' AND '9999'
        AND date(inicio, '+0 days') IS NOT NULL
        AND date(inicio, '+0 days') = inicio
    ),
    fim TEXT NOT NULL CHECK (
        fim GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        AND substr(fim, 1, 4) BETWEEN '0001' AND '9999'
        AND date(fim, '+0 days') IS NOT NULL
        AND date(fim, '+0 days') = fim
        AND fim >= inicio
    ),
    PRIMARY KEY (fazenda_id, safra_id, id),
    UNIQUE (fazenda_id, safra_id, ordem),
    FOREIGN KEY(fazenda_id, safra_id) REFERENCES safras(fazenda_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS insumos (
    id INTEGER NOT NULL CHECK (id BETWEEN 1 AND 2147483647),
    fazenda_id INTEGER NOT NULL,
    safra_id INTEGER NOT NULL,
    ordem INTEGER NOT NULL CHECK (typeof(ordem) = 'integer' AND ordem >= 0),
    tipo TEXT NOT NULL CHECK (tipo IN ('fertilizante', 'defensivo')),
    nome TEXT NOT NULL CHECK (length(trim(nome)) > 0),
    unidade TEXT NOT NULL CHECK (length(trim(unidade)) > 0),
    possui REAL NOT NULL CHECK (typeof(possui) IN ('integer','real') AND possui BETWEEN 0 AND 1000000000000),
    precisa REAL NOT NULL CHECK (typeof(precisa) IN ('integer','real') AND precisa BETWEEN 0 AND 1000000000000),
    preco REAL NOT NULL CHECK (typeof(preco) IN ('integer','real') AND preco BETWEEN 0 AND 1000000000000),
    PRIMARY KEY(fazenda_id, id),
    UNIQUE (fazenda_id, ordem),
    FOREIGN KEY(fazenda_id, safra_id) REFERENCES safras(fazenda_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS maquinas (
    id INTEGER NOT NULL CHECK (id BETWEEN 1 AND 2147483647),
    fazenda_id INTEGER NOT NULL REFERENCES fazenda(id) ON DELETE CASCADE,
    ordem INTEGER NOT NULL CHECK (typeof(ordem) = 'integer' AND ordem >= 0),
    nome TEXT NOT NULL CHECK (length(trim(nome)) > 0),
    tipo TEXT NOT NULL CHECK (length(trim(tipo)) > 0),
    ano INTEGER NOT NULL CHECK (typeof(ano) = 'integer' AND (ano = 0 OR ano BETWEEN 1950 AND 2100)),
    horas REAL NOT NULL CHECK (typeof(horas) IN ('integer','real') AND horas BETWEEN 0 AND 1000000000000),
    ultima REAL NOT NULL CHECK (typeof(ultima) IN ('integer','real') AND ultima BETWEEN 0 AND horas),
    intervalo REAL NOT NULL CHECK (typeof(intervalo) IN ('integer','real') AND intervalo BETWEEN 1 AND 1000000000000),
    status TEXT NOT NULL CHECK (status IN ('Disponível', 'Em uso', 'Em manutenção')),
    PRIMARY KEY (fazenda_id, id),
    UNIQUE (fazenda_id, ordem)
);

CREATE TABLE IF NOT EXISTS fornecedores (
    id INTEGER NOT NULL CHECK (id BETWEEN 1 AND 2147483647),
    fazenda_id INTEGER NOT NULL REFERENCES fazenda(id) ON DELETE CASCADE,
    ordem INTEGER NOT NULL CHECK (typeof(ordem) = 'integer' AND ordem >= 0),
    nome TEXT NOT NULL CHECK (length(trim(nome)) > 0),
    contato TEXT NOT NULL DEFAULT '',
    telefone TEXT NOT NULL DEFAULT '',
    cidade TEXT NOT NULL DEFAULT '',
    prazo INTEGER NOT NULL CHECK (typeof(prazo) = 'integer' AND prazo BETWEEN 0 AND 1000000000000),
    pagamento TEXT NOT NULL DEFAULT '',
    nota INTEGER NOT NULL CHECK (typeof(nota) = 'integer' AND nota BETWEEN 1 AND 5),
    produtos TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (fazenda_id, id),
    UNIQUE (fazenda_id, ordem)
);

-- Uma categoria pode pertencer a vários fornecedores e vice-versa.
CREATE TABLE IF NOT EXISTS categorias_fornecedor (
    nome TEXT PRIMARY KEY NOT NULL CHECK (nome IN ('Sementes', 'Fertilizantes', 'Defensivos'))
);
INSERT OR IGNORE INTO categorias_fornecedor (nome)
VALUES ('Sementes'), ('Fertilizantes'), ('Defensivos');

CREATE TABLE IF NOT EXISTS fornecedor_categoria (
    fazenda_id INTEGER NOT NULL,
    fornecedor_id INTEGER NOT NULL,
    categoria TEXT NOT NULL REFERENCES categorias_fornecedor(nome),
    ordem INTEGER NOT NULL CHECK (typeof(ordem) = 'integer' AND ordem >= 0),
    PRIMARY KEY (fazenda_id, fornecedor_id, categoria),
    UNIQUE (fazenda_id, fornecedor_id, ordem),
    FOREIGN KEY(fazenda_id, fornecedor_id) REFERENCES fornecedores(fazenda_id,id) ON DELETE CASCADE
);

-- Índices para consultas de filtros e relatórios, além das PK/UNIQUE.
CREATE INDEX IF NOT EXISTS idx_safras_cultura ON safras (fazenda_id, cultura);
CREATE INDEX IF NOT EXISTS idx_etapas_datas ON etapas (fazenda_id, safra_id, inicio, fim);
CREATE INDEX IF NOT EXISTS idx_insumos_safra_tipo ON insumos (fazenda_id, safra_id, tipo);
CREATE INDEX IF NOT EXISTS idx_maquinas_status ON maquinas (fazenda_id, status);
CREATE INDEX IF NOT EXISTS idx_fornecedor_categoria ON fornecedor_categoria (fazenda_id, categoria, fornecedor_id);

PRAGMA user_version = 2;
COMMIT;
