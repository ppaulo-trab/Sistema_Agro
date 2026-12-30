"""Testes isolados do banco; não modificam nem criam o banco de uso real."""

import copy
import sqlite3
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

from database import RevisionConflict, FarmNotFound, init_db, read_state, write_state, create_farm, list_farms
from backend.auth import register


def exemplo():
    primeira = {
        "id": 9, "talhao": "Talhão A", "cultura": "Soja", "area": 10.5,
        "solo": "Argiloso", "manejo": "Plantio direto", "unidade": "sc",
        "produtividade": 62, "preco": 112.37, "observacoes": "Amostra",
        "custos": {
            "sementes": 17, "maoDeObra": 15, "combustivel": 0.25,
            "manutencao": 1, "outros": 0,
        },
        "etapas": [
            {"id": 2, "nome": "Plantio", "inicio": "2026-01-01", "fim": "2026-01-02"},
            {"id": 1, "nome": "Colheita", "inicio": "2026-05-01", "fim": "2026-05-03"},
        ],
    }
    segunda = copy.deepcopy(primeira)
    segunda.update(id=4, talhao="Talhão B", cultura="Milho")
    segunda["etapas"] = [
        {"id": 1, "nome": "Colheita", "inicio": "2026-05-01", "fim": "2026-05-03"}
    ]
    return {
        "proximoId": 100, "exemplo": True, "fazenda": "Boa Esperança",
        "selecionada": 9, "safras": [primeira, segunda],
        "insumos": [
            {"id": 3, "tipo": "fertilizante", "nome": "Calcário", "safraId": 4,
             "unidade": "kg", "possui": 100, "precisa": 120.5, "preco": 2.85},
            {"id": 2, "tipo": "defensivo", "nome": "Produto de teste", "safraId": 9,
             "unidade": "L", "possui": 0, "precisa": 30, "preco": 13},
        ],
        "maquinas": [
            {"id": 7, "nome": "Trator", "tipo": "Trator", "ano": 0,
             "horas": 3100, "ultima": 3070, "intervalo": 200, "status": "Disponível"},
            {"id": 2, "nome": "Plantadeira", "tipo": "Plantadeira", "ano": 2020,
             "horas": 135, "ultima": 100, "intervalo": 250, "status": "Em uso"},
        ],
        "fornecedores": [
            {"id": 8, "nome": "Loja A", "categorias": ["Defensivos", "Sementes"],
             "contato": "Maria", "telefone": "083 0000-0000", "cidade": "João Pessoa",
             "prazo": 3, "pagamento": "30 dias", "nota": 5, "produtos": "Sementes"},
            {"id": 1, "nome": "Loja B", "categorias": ["Sementes", "Fertilizantes"],
             "contato": "", "telefone": "", "cidade": "", "prazo": 0,
             "pagamento": "", "nota": 1, "produtos": ""},
        ],
    }


class DatabaseTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "data" / "test.sqlite3"
        init_db(self.path)
        self.user=register(self.path,{'nome':'Teste','email':'teste@example.com','senha':'SenhaTeste123'})['id']
        self.farm=create_farm(self.path,self.user,'Minha fazenda')['id']
        self.initial=read_state(self.path,self.user,self.farm)[0]

    def test_primeiro_acesso_e_roundtrip(self):
        self.assertEqual(read_state(self.path,self.user,self.farm), (self.initial, 1))
        estado = exemplo()
        self.assertEqual(write_state(self.path,self.user,self.farm, estado, 1), 2)
        self.assertEqual(read_state(self.path,self.user,self.farm), (estado, 2))
        init_db(self.path)
        self.assertEqual(read_state(self.path,self.user,self.farm), (estado, 2))

    def test_conflito_nao_sobrescreve(self):
        estado = exemplo()
        write_state(self.path,self.user,self.farm, estado, 1)
        outro = copy.deepcopy(estado)
        outro["fazenda"] = "Outro nome"
        with self.assertRaises(RevisionConflict) as exc:
            write_state(self.path,self.user,self.farm, outro, 1)
        self.assertEqual(exc.exception.current_revision, 2)
        self.assertEqual(read_state(self.path,self.user,self.farm), (estado, 2))

    def test_violacao_fk_e_rollback(self):
        estado = exemplo()
        write_state(self.path,self.user,self.farm, estado, 1)
        invalido = copy.deepcopy(estado)
        invalido["insumos"][0]["safraId"] = 999
        with self.assertRaises(sqlite3.IntegrityError):
            write_state(self.path,self.user,self.farm, invalido, 2)
        self.assertEqual(read_state(self.path,self.user,self.farm), (estado, 2))

    def test_data_invalida_e_rollback(self):
        estado = exemplo()
        invalido = copy.deepcopy(estado)
        invalido["safras"][0]["etapas"][0]["inicio"] = "2026-02-30"
        with self.assertRaises(sqlite3.IntegrityError):
            write_state(self.path,self.user,self.farm, invalido, 1)
        self.assertEqual(read_state(self.path,self.user,self.farm), (self.initial, 1))

    def test_valor_negativo_e_rollback(self):
        estado = exemplo()
        write_state(self.path,self.user,self.farm, estado, 1)
        invalido = copy.deepcopy(estado)
        invalido["safras"][0]["custos"]["sementes"] = -1
        with self.assertRaises(sqlite3.IntegrityError):
            write_state(self.path,self.user,self.farm, invalido, 2)
        self.assertEqual(read_state(self.path,self.user,self.farm), (estado, 2))

    def test_remocao_em_cascata_sql(self):
        write_state(self.path,self.user,self.farm, exemplo(), 1)
        with closing(sqlite3.connect(self.path)) as conn, conn:
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("UPDATE fazenda SET selecionada_id=NULL WHERE id=?", (self.farm,))
            conn.execute("DELETE FROM safras WHERE id=9 AND fazenda_id=?", (self.farm,))
            for table, col in (
                ("custos_safra", "safra_id"), ("etapas", "safra_id"), ("insumos", "safra_id")
            ):
                total = conn.execute(f"SELECT count(*) FROM {table} WHERE {col}=9").fetchone()[0]
                self.assertEqual(total, 0)
            self.assertIsNone(conn.execute("SELECT selecionada_id FROM fazenda").fetchone()[0])
            self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_reset_preserva_revisao(self):
        write_state(self.path,self.user,self.farm, exemplo(), 1)
        vazio = {
            "proximoId": 100, "exemplo": False, "fazenda": "Minha fazenda",
            "selecionada": 0, "safras": [], "insumos": [], "maquinas": [], "fornecedores": [],
        }
        self.assertEqual(write_state(self.path,self.user,self.farm, vazio, 2), 3)
        self.assertEqual(read_state(self.path,self.user,self.farm), (vazio, 3))
        with closing(sqlite3.connect(self.path)) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM custos_safra").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT count(*) FROM fornecedor_categoria").fetchone()[0], 0)

    def test_parametros_sql_preservam_texto(self):
        estado = exemplo()
        estado["fazenda"] = "Fazenda d'Água'); DROP TABLE safras; --"
        write_state(self.path,self.user,self.farm, estado, 1)
        self.assertEqual(read_state(self.path,self.user,self.farm), (estado, 2))

    def test_apenas_um_escritor_da_mesma_revisao(self):
        write_state(self.path,self.user,self.farm, exemplo(), 1)
        barrier = threading.Barrier(2)

        def salvar(nome):
            estado, revisao = read_state(self.path,self.user,self.farm)
            estado["fazenda"] = nome
            barrier.wait(timeout=5)
            try:
                return write_state(self.path,self.user,self.farm, estado, revisao)
            except RevisionConflict:
                return "conflito"

        with ThreadPoolExecutor(max_workers=2) as executor:
            resultados = list(executor.map(salvar, ["Fazenda A", "Fazenda B"]))
        self.assertCountEqual(resultados, [3, "conflito"])
        estado, revisao = read_state(self.path,self.user,self.farm)
        self.assertEqual(revisao, 3)
        self.assertIn(estado["fazenda"], ("Fazenda A", "Fazenda B"))



    def test_fazendas_mesmos_ids_e_usuarios_isolados(self):
        other=create_farm(self.path,self.user,'Segunda')['id']
        u2=register(self.path,{'nome':'Outra','email':'outra@example.com','senha':'SenhaTeste456'})['id']
        f2=create_farm(self.path,u2,'Terceira')['id']
        a=exemplo();b=exemplo();c=exemplo()
        a['fazenda']='Primeira';b['fazenda']='Segunda';c['fazenda']='Terceira'
        b['safras'][0]['talhao']='Privado B'
        for uid,farm,state in ((self.user,self.farm,a),(self.user,other,b),(u2,f2,c)):
            self.assertEqual(write_state(self.path,uid,farm,state,1),2)
            self.assertEqual(read_state(self.path,uid,farm)[0],state)
        self.assertEqual({x['id'] for x in list_farms(self.path,self.user)},{self.farm,other})
        self.assertEqual([x['id'] for x in list_farms(self.path,u2)],[f2])
        with self.assertRaises(FarmNotFound): read_state(self.path,self.user,f2)
        with self.assertRaises(FarmNotFound): write_state(self.path,self.user,f2,a,2)
        self.assertEqual(read_state(self.path,u2,f2)[0],c)
        write_state(self.path,self.user,self.farm,self.initial,2)
        self.assertEqual(read_state(self.path,self.user,other)[0],b)
        with closing(sqlite3.connect(self.path)) as conn:
            self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(),[])

if __name__ == "__main__":
    unittest.main()
