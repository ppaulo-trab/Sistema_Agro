"""O arquivo legado não é alterado, nem importado sem indicação de conta."""
import hashlib
import sqlite3
import tempfile
import unittest
from pathlib import Path
from backend.auth import register
from backend.validation import validate_state
from database import import_farm, init_db, read_state, list_farms
from importar_v2 import read_legacy

class ImportTest(unittest.TestCase):
    def test_importacao_cria_nova_fazenda_preserva_legado(self):
        with tempfile.TemporaryDirectory() as tmp:
            old=Path(tmp)/'v2.sqlite3'; new=Path(tmp)/'v3.sqlite3'
            conn=sqlite3.connect(old)
            conn.executescript((Path(__file__).parent/'fixtures/schema_v1.sql').read_text())
            conn.execute("INSERT INTO fazenda (id,nome,proximo_id,exemplo,revision) VALUES(1,'Legado',100,0,1)")
            conn.execute("INSERT INTO safras (id,fazenda_id,ordem,talhao,cultura,area,solo,manejo,unidade,produtividade,preco,observacoes) VALUES(1,1,0,'Talhão A','Milho',12,'Argiloso','Direto','sc',10,100,'')")
            conn.executemany("INSERT INTO custos_safra VALUES(1,?,0)", [(n,) for n in ('sementes','maoDeObra','combustivel','manutencao','outros')])
            conn.execute("UPDATE fazenda SET selecionada_id=1 WHERE id=1")
            conn.commit();conn.close()
            original=hashlib.sha256(old.read_bytes()).hexdigest()
            state=validate_state(read_legacy(old))
            init_db(new)
            uid=register(new,{'nome':'Dono','email':'dono@example.com','senha':'SenhaTeste123'})['id']
            fid=import_farm(new,uid,state)
            self.assertEqual(read_state(new,uid,fid),(state,2))
            self.assertEqual(list_farms(new,uid)[0]['nome'],'Legado')
            self.assertEqual(hashlib.sha256(old.read_bytes()).hexdigest(),original)

if __name__=='__main__': unittest.main()
