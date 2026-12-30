"""Persistência relacional do Safra Viva (Python + SQLite, sem dependências).

A camada HTTP valida a estrutura recebida; o banco reforça a integridade mediante
PKs, FKs e CHECKs. O formato da API continua compatível com o JavaScript original.
"""

import sqlite3
import time
from contextlib import closing, contextmanager
from pathlib import Path

SCHEMA_VERSION = 2
SCHEMA_PATH = Path(__file__).with_name("schema.sql")
CATEGORIES_COSTS = ("sementes", "maoDeObra", "combustivel", "manutencao", "outros")


class RevisionConflict(Exception):
    """Outro cliente salvou alterações desde a última leitura."""

    def __init__(self, current_revision):
        self.current_revision = current_revision
        super().__init__(
            f"Os dados foram alterados em outra sessão (revisão {current_revision})."
        )


def _connect(path):
    """Cada operação tem sua conexão: threads nunca compartilham conexões."""
    conn = sqlite3.connect(path, timeout=5, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def _transaction(conn, write=False):
    """Um snapshot consistente na leitura; exclusão mútua durante gravações."""
    conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
    try:
        yield
        conn.commit()
    except BaseException:
        conn.rollback()
        raise


def init_db(path):
    """Cria o arquivo/tabelas quando necessário, sem sobrescrever dados salvos."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(_connect(path)) as conn:
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        if version not in (0, SCHEMA_VERSION):
            raise RuntimeError(f"Versão do banco não suportada: {version}.")
        # WAL permite leitura consistente enquanto outra conexão está gravando.
        conn.execute("PRAGMA journal_mode = WAL")
        if version == 0:
            conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))


class FarmNotFound(LookupError):
    """Fazenda inexistente ou não pertencente ao usuário autenticado."""


def create_farm(path, user_id, nome, cidade=""):
    """A propriedade começa vazia; somente o dono pode consultá-la."""
    with closing(_connect(path)) as conn, _transaction(conn, write=True):
        cursor = conn.execute(
            "INSERT INTO fazenda (usuario_id,nome,cidade,criado_em) VALUES (?,?,?,?)",
            (user_id,nome,cidade,int(time.time())))
        return {"id":cursor.lastrowid,"nome":nome,"cidade":cidade,"safras":0,"area":0}


def list_farms(path, user_id):
    """Retorna exclusivamente as propriedades do dono, com resumo por fazenda."""
    with closing(_connect(path)) as conn:
        return [dict(row) for row in conn.execute(
            """SELECT f.id, f.nome, f.cidade, COUNT(s.id) AS safras, COALESCE(SUM(s.area),0) AS area
               FROM fazenda f LEFT JOIN safras s ON s.fazenda_id=f.id
               WHERE f.usuario_id=? GROUP BY f.id ORDER BY f.nome COLLATE NOCASE,f.id""",
            (user_id,))]


def read_state(path, user_id, farm_id):
    """Retorna (estado, revisão) exclusivamente para uma fazenda do usuário.

    As tabelas são lidas em lote (número de consultas constante), sem executar
    consultas extras para cada safra ou fornecedor.
    """
    with closing(_connect(path)) as conn, _transaction(conn):
        fazenda = conn.execute(
            "SELECT nome, proximo_id, exemplo, selecionada_id, revision FROM fazenda WHERE id=? AND usuario_id=?", (farm_id,user_id)
        ).fetchone()
        if fazenda is None:
            raise FarmNotFound()

        safras = [
            dict(row, custos={}, etapas=[])
            for row in conn.execute(
                """SELECT id, talhao, cultura, area, solo, manejo, unidade,
                          produtividade, preco, observacoes
                   FROM safras WHERE fazenda_id=? ORDER BY ordem""", (farm_id,)
            )
        ]
        safras_por_id = {s["id"]: s for s in safras}
        for row in conn.execute("SELECT safra_id, categoria, valor FROM custos_safra WHERE fazenda_id=?", (farm_id,)):
            safras_por_id[row["safra_id"]]["custos"][row["categoria"]] = row["valor"]
        for row in conn.execute(
            "SELECT safra_id, id, nome, inicio, fim FROM etapas WHERE fazenda_id=? ORDER BY safra_id, ordem", (farm_id,)
        ):
            etapa = dict(row)
            safras_por_id[etapa.pop("safra_id")]["etapas"].append(etapa)

        insumos = [
            dict(row)
            for row in conn.execute(
                """SELECT id, tipo, nome, safra_id AS safraId, unidade, possui, precisa, preco
                   FROM insumos WHERE fazenda_id=? ORDER BY ordem""", (farm_id,)
            )
        ]
        maquinas = [
            dict(row)
            for row in conn.execute(
                """SELECT id, nome, tipo, ano, horas, ultima, intervalo, status
                   FROM maquinas WHERE fazenda_id=? ORDER BY ordem""", (farm_id,)
            )
        ]
        fornecedores = [
            dict(row, categorias=[])
            for row in conn.execute(
                """SELECT id, nome, contato, telefone, cidade, prazo, pagamento, nota, produtos
                   FROM fornecedores WHERE fazenda_id=? ORDER BY ordem""", (farm_id,)
            )
        ]
        fornecedores_por_id = {f["id"]: f for f in fornecedores}
        for row in conn.execute(
            "SELECT fornecedor_id, categoria FROM fornecedor_categoria WHERE fazenda_id=? ORDER BY fornecedor_id, ordem", (farm_id,)
        ):
            fornecedores_por_id[row["fornecedor_id"]]["categorias"].append(row["categoria"])

        estado = {
            "proximoId": fazenda["proximo_id"],
            "exemplo": bool(fazenda["exemplo"]),
            "fazenda": fazenda["nome"],
            "selecionada": fazenda["selecionada_id"] or 0,
            "safras": safras,
            "insumos": insumos,
            "maquinas": maquinas,
            "fornecedores": fornecedores,
        }
        return estado, fazenda["revision"]


def write_state(path, user_id, farm_id, state, expected_revision):
    """Salva um estado validado e devolve a nova revisão.

    O contrato legado envia um snapshot completo. Substituímos as linhas em lote,
    com parâmetros SQL e cascatas, dentro de uma única transação. Uma revisão
    divergente provoca conflito antes de modificar qualquer linha.
    """
    with closing(_connect(path)) as conn, _transaction(conn, write=True):
        return _write_state_conn(conn,user_id,farm_id,state,expected_revision)


def import_farm(path,user_id,state,cidade=''):
    """Cria uma fazenda e importa o snapshot em uma única transação."""
    with closing(_connect(path)) as conn, _transaction(conn,write=True):
        farm_id=conn.execute("INSERT INTO fazenda(usuario_id,nome,cidade,criado_em) VALUES(?,?,?,?)",
                             (user_id,state['fazenda'],cidade,int(time.time()))).lastrowid
        _write_state_conn(conn,user_id,farm_id,state,1)
        return farm_id


def _write_state_conn(conn,user_id,farm_id,state,expected_revision):
    # Autorização e revisão são verificadas dentro da mesma transação.
    row = conn.execute("SELECT revision FROM fazenda WHERE id=? AND usuario_id=?",
                       (farm_id,user_id)).fetchone()
    if row is None:
        raise FarmNotFound()
    revision = row["revision"]
    if revision != expected_revision:
        raise RevisionConflict(revision)
    new_revision = revision + 1
    conn.execute(
        """UPDATE fazenda
           SET nome=?, proximo_id=?, exemplo=?, revision=?, selecionada_id=NULL
           WHERE id=? AND usuario_id=?""",
        (state["fazenda"],state["proximoId"],state["exemplo"],new_revision,farm_id,user_id))
    conn.execute("DELETE FROM safras WHERE fazenda_id=?", (farm_id,))
    conn.execute("DELETE FROM maquinas WHERE fazenda_id=?", (farm_id,))
    conn.execute("DELETE FROM fornecedores WHERE fazenda_id=?", (farm_id,))

    conn.executemany(
        """INSERT INTO safras
           (id, fazenda_id, ordem, talhao, cultura, area, solo, manejo, unidade,
            produtividade, preco, observacoes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            (
                s["id"], farm_id, ordem, s["talhao"], s["cultura"], s["area"], s["solo"],
                s["manejo"], s["unidade"], s["produtividade"], s["preco"],
                s["observacoes"],
            )
            for ordem, s in enumerate(state["safras"])
        ),
    )
    conn.executemany(
        "INSERT INTO custos_safra (fazenda_id, safra_id, categoria, valor) VALUES (?, ?, ?, ?)",
        (
            (farm_id, s["id"], categoria, s["custos"][categoria])
            for s in state["safras"]
            for categoria in CATEGORIES_COSTS
        ),
    )
    conn.executemany(
        "INSERT INTO etapas (fazenda_id, safra_id, id, ordem, nome, inicio, fim) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (
            (farm_id, s["id"], e["id"], ordem, e["nome"], e["inicio"], e["fim"])
            for s in state["safras"]
            for ordem, e in enumerate(s["etapas"])
        ),
    )
    conn.executemany(
        """INSERT INTO insumos
           (id, fazenda_id, safra_id, ordem, tipo, nome, unidade, possui, precisa, preco)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            (
                i["id"], farm_id, i["safraId"], ordem, i["tipo"], i["nome"], i["unidade"],
                i["possui"], i["precisa"], i["preco"],
            )
            for ordem, i in enumerate(state["insumos"])
        ),
    )
    conn.executemany(
        """INSERT INTO maquinas
           (id, fazenda_id, ordem, nome, tipo, ano, horas, ultima, intervalo, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            (
                m["id"], farm_id, ordem, m["nome"], m["tipo"], m["ano"], m["horas"],
                m["ultima"], m["intervalo"], m["status"],
            )
            for ordem, m in enumerate(state["maquinas"])
        ),
    )
    conn.executemany(
        """INSERT INTO fornecedores
           (id, fazenda_id, ordem, nome, contato, telefone, cidade, prazo, pagamento, nota, produtos)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            (
                f["id"], farm_id, ordem, f["nome"], f["contato"], f["telefone"], f["cidade"],
                f["prazo"], f["pagamento"], f["nota"], f["produtos"],
            )
            for ordem, f in enumerate(state["fornecedores"])
        ),
    )
    conn.executemany(
        "INSERT INTO fornecedor_categoria (fazenda_id, fornecedor_id, categoria, ordem) VALUES (?, ?, ?, ?)",
        (
            (farm_id, f["id"], categoria, ordem)
            for f in state["fornecedores"]
            for ordem, categoria in enumerate(f["categorias"])
        ),
    )
    conn.execute(
        "UPDATE fazenda SET selecionada_id=? WHERE id=? AND usuario_id=?",
        (state["selecionada"] or None, farm_id, user_id),
    )
    return new_revision
