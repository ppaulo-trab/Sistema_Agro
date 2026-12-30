/* Custos: sementes, mão de obra, combustível, manutenção e outros são editáveis.
 * Fertilizantes e defensivos são derivados dos insumos, sem duplicar contagem. */
iniciar(()=>{
  if(!exigeSafra('custos')) return;
  const select=$('sel-safra');
  preencherSelectSafras(select);
  const categorias=[['sementes','Sementes e mudas'],['maoDeObra','Mão de obra'],['combustivel','Combustível'],['manutencao','Manutenção'],['outros','Outros']];
  function desenhar(){
    const s=achar(dados.safras,select.value), total=custoSafra(s);
    $('custos-caption').textContent='Custos · '+nomeSafra(s.id);
    $('custo-total').textContent=moeda(total);
    $('custo-ha').textContent=moeda(total/s.area);
    $('custos-detalhe').innerHTML=categorias.map(([chave,nome])=>'<tr data-id="'+s.id+'"><th scope="row">'+nome+'</th><td>Valor planejado</td><td class="num">'+campoNumero(s.custos[chave],nome,chave)+'</td></tr>').join('')+
      '<tr><th scope="row">Fertilizantes</th><td><a href="fertilizantes.html">Controle de fertilizantes</a></td><td class="num">'+moeda(custoInsumos(s,'fertilizante'))+'</td></tr>'+
      '<tr><th scope="row">Defensivos</th><td><a href="pragas.html">Controle de defensivos</a></td><td class="num">'+moeda(custoInsumos(s,'defensivo'))+'</td></tr>';
    $('custos-todas').innerHTML=dados.safras.map(s=>'<tr><td>'+esc(nomeSafra(s.id))+'</td><td class="num">'+numero(s.area)+'</td><td class="num">'+moeda(custoSafra(s))+'</td><td class="num">'+moeda(custoSafra(s)/s.area)+'</td></tr>').join('');
    const area=soma(dados.safras,s=>s.area), custo=soma(dados.safras,custoSafra);
    $('custos-total-geral').innerHTML='<tr><th scope="row">Total</th><td class="num">'+numero(area)+'</td><td class="num">'+moeda(custo)+'</td><td class="num">'+moeda(custo/area)+'</td></tr>';
  }
  select.addEventListener('change',desenhar);
  aoAlterarCampo($('custos-detalhe'),(id,campo,el)=>{
    if(!categorias.some(([chave])=>chave===campo)) return;
    const valor=valorNumero(el), original=achar(dados.safras,id).custos[campo];
    if(valor===original) return;
    alterar(estado=>achar(estado.safras,id).custos[campo]=valor,desenhar,'Custo atualizado.').then(ok=>{
      if(!ok&&el.isConnected)el.value=original;
    });
  });
  desenhar();
});
