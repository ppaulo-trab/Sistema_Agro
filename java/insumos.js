/* Fertilizantes e defensivos compartilham este módulo; muda apenas o tipo.
 * O estoque informa a necessidade de compra, não a recomendação agronômica. */
iniciar(()=>{
  if(!exigeSafra('ins')) return;
  const tipo=pagina==='fertilizantes'?'fertilizante':'defensivo';
  const filtro=$('filtro-safra');
  preencherSelectSafras(filtro,true); preencherSelectSafras($('ins-safra')); preencherSelectSafras($('calc-safra'));
  const lista=()=>dados.insumos.filter(i=>i.tipo===tipo&&(filtro.value==='todas'||i.safraId===Number(filtro.value)));
  function desenhar(){
    const itens=lista(), faltantes=itens.filter(i=>infoInsumo(i).falta>0);
    $('resumo-insumos').innerHTML='<li><strong>'+itens.length+'</strong> produto(s)</li><li><strong>'+faltantes.length+'</strong> com estoque insuficiente</li><li>Investimento para completar: <strong>'+moeda(soma(itens,i=>infoInsumo(i).custoFalta))+'</strong></li>';
    $('lista-insumos').innerHTML=itens.map(i=>{
      const info=infoInsumo(i);
      return '<tr data-id="'+i.id+'"><td><strong>'+esc(i.nome)+'</strong><small>'+esc(nomeSafra(i.safraId))+' · '+esc(i.unidade)+'</small></td>'+
      '<td class="num">'+campoNumero(i.possui,'Estoque de '+i.nome,'possui')+'</td><td class="num">'+campoNumero(i.precisa,'Necessidade de '+i.nome,'precisa')+'</td><td class="num">'+numero(info.falta)+' '+esc(i.unidade)+'</td>'+
      '<td class="num">'+campoNumero(i.preco,'Preço unitário de '+i.nome,'preco','0.01')+'</td><td class="num">'+moeda(info.custoFalta)+'</td>'+
      '<td><progress value="'+info.percentual+'" max="100" aria-label="Percentual de estoque"></progress> '+numero(info.percentual)+'%</td><td>'+tag(info.situacao,info.classe)+'</td><td>'+botao('remover','Remover')+'</td></tr>';
    }).join('')||vazio(9,'Nenhum produto cadastrado para este filtro.');
    $('total-insumos').innerHTML='<tr><th colspan="5" scope="row">Total a comprar</th><td class="num">'+moeda(soma(itens,i=>infoInsumo(i).custoFalta))+'</td><td colspan="3"></td></tr>';
    $('lista-compras').innerHTML=faltantes.length?'<ul>'+faltantes.map(i=>'<li><strong>'+esc(i.nome)+'</strong> · '+numero(infoInsumo(i).falta)+' '+esc(i.unidade)+' · '+moeda(infoInsumo(i).custoFalta)+'</li>').join('')+'</ul>':'<p class="caixa">Nenhuma compra pendente.</p>';
  }
  filtro.addEventListener('change',desenhar);
  enviar('form-insumo',ev=>{
    const item={tipo,nome:lerTexto('ins-nome',true),safraId:Number($('ins-safra').value),unidade:$('ins-unidade').value,
      possui:lerNumero('ins-possui'),precisa:lerNumero('ins-precisa'),preco:lerNumero('ins-preco')};
    alterar(estado=>{item.id=novoId(estado);estado.insumos.push(item);},()=>{
      ev.target.reset();
      if(filtro.value!=='todas') filtro.value=item.safraId;
      desenhar();
    },'Produto adicionado.');
  });
  aoAlterarCampo($('lista-insumos'),(id,campo,el)=>{
    if(!['possui','precisa','preco'].includes(campo)) return;
    const valor=valorNumero(el);
    const original=achar(dados.insumos,id)[campo];
    if(valor===original) return;
    alterar(estado=>achar(estado.insumos,id)[campo]=valor,desenhar,'Estoque atualizado.').then(ok=>{
      if(!ok&&el.isConnected) el.value=original;
    });
  });
  aoClicarBotao($('lista-insumos'),(acao,id)=>{
    if(acao==='remover'&&confirm('Remover este produto?')){
      alterar(estado=>estado.insumos=estado.insumos.filter(i=>i.id!==id),desenhar,'Produto removido.');
    }
  });
  function calcular(){
    const s=achar(dados.safras,$('calc-safra').value);
    const dose=Number($('calc-dose').value);
    $('calc-resultado').textContent=$('calc-dose').value&&$('calc-dose').validity.valid&&s?
      'Quantidade total: '+numero(s.area*dose)+' '+$('calc-unidade').value+' ('+numero(s.area)+' ha × '+numero(dose)+').':'Informe uma dose não negativa.';
  }
  $('form-calc').addEventListener('input',calcular);
  $('form-calc').addEventListener('submit',ev=>ev.preventDefault());
  desenhar(); calcular();
});
