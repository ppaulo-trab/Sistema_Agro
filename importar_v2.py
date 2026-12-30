"""Importação explícita do banco da versão 2.0 para uma conta e nova fazenda.

O arquivo antigo é aberto somente para leitura. Nenhuma conta recebe os
dados antigos automaticamente. A senha é digitada no terminal sem eco.
"""
import argparse
import getpass
import sqlite3
from pathlib import Path
from contextlib import closing

from backend.auth import authenticate
from backend.validation import validate_state
from database import import_farm, init_db
from server import DEFAULT_DB


def read_legacy(path):
    source=Path(path).resolve()
    if not source.is_file():
        raise ValueError("Arquivo do banco antigo não encontrado.")
    with closing(sqlite3.connect(source.as_uri()+"?mode=ro",uri=True)) as conn:
        conn.row_factory=sqlite3.Row
        conn.execute("BEGIN")
        if conn.execute("PRAGMA user_version").fetchone()[0]!=1:
            raise ValueError("Selecione o banco SQLite original do Safra Viva 2.0 (esquema versão 1).")
        fazenda = conn.execute(
            "SELECT nome, proximo_id, exemplo, selecionada_id, revision FROM fazenda WHERE id = 1"
        ).fetchone()
        if fazenda is None:
            raise ValueError("O banco anterior não contém registros.")

        safras = [
            dict(row, custos={}, etapas=[])
            for row in conn.execute(
                """SELECT id, talhao, cultura, area, solo, manejo, unidade,
                          produtividade, preco, observacoes
                   FROM safras WHERE fazenda_id = 1 ORDER BY ordem"""
            )
        ]
        safras_por_id = {s["id"]: s for s in safras}
        for row in conn.execute("SELECT safra_id, categoria, valor FROM custos_safra"):
            safras_por_id[row["safra_id"]]["custos"][row["categoria"]] = row["valor"]
        for row in conn.execute(
            "SELECT safra_id, id, nome, inicio, fim FROM etapas ORDER BY safra_id, ordem"
        ):
            etapa = dict(row)
            safras_por_id[etapa.pop("safra_id")]["etapas"].append(etapa)

        insumos = [
            dict(row)
            for row in conn.execute(
                """SELECT id, tipo, nome, safra_id AS safraId, unidade, possui, precisa, preco
                   FROM insumos ORDER BY ordem"""
            )
        ]
        maquinas = [
            dict(row)
            for row in conn.execute(
                """SELECT id, nome, tipo, ano, horas, ultima, intervalo, status
                   FROM maquinas WHERE fazenda_id = 1 ORDER BY ordem"""
            )
        ]
        fornecedores = [
            dict(row, categorias=[])
            for row in conn.execute(
                """SELECT id, nome, contato, telefone, cidade, prazo, pagamento, nota, produtos
                   FROM fornecedores WHERE fazenda_id = 1 ORDER BY ordem"""
            )
        ]
        fornecedores_por_id = {f["id"]: f for f in fornecedores}
        for row in conn.execute(
            "SELECT fornecedor_id, categoria FROM fornecedor_categoria ORDER BY fornecedor_id, ordem"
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
        return estado


def main():
    parser=argparse.ArgumentParser(description="Importa os dados da versão 2.0 para uma nova fazenda de uma conta existente.")
    parser.add_argument("source",help="Caminho para data/safraviva.sqlite3 da versão anterior")
    parser.add_argument("--db",default=str(DEFAULT_DB),help="Banco da versão 3.0")
    args=parser.parse_args()
    try:
        if Path(args.source).resolve()==Path(args.db).resolve():
            raise ValueError("Origem e destino são o mesmo arquivo.")
        state=validate_state(read_legacy(args.source))
        if not Path(args.db).is_file():
            raise ValueError("Inicie a versão 3.0 e crie sua conta primeiro.")
        init_db(args.db)
        email=input("E-mail da sua conta na versão 3.0: ").strip()
        senha=getpass.getpass("Senha da sua conta: ")
        user=authenticate(args.db,{"email":email,"senha":senha})
        if user is None:
            raise ValueError("E-mail ou senha incorretos.")
        print(f"Importar a fazenda {state['fazenda']!r} como uma NOVA propriedade de {user['nome']}?")
        if input("Digite IMPORTAR para confirmar: ").strip()!="IMPORTAR":
            print("Importação cancelada.")
            return
        farm_id=import_farm(args.db,user['id'],state)
        print(f"Fazenda importada (ID {farm_id}). Nenhum registro do banco antigo foi alterado.")
    except (ValueError,RuntimeError,sqlite3.Error) as exc:
        parser.exit(1,f"Não foi possível importar: {exc}\n")


if __name__=="__main__":
    main()
