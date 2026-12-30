/* Produção: apresenta talhões e remove relações dependentes ao excluir uma safra. */
iniciar(()=>{
  function desenhar(){
    $('prod-caption').textContent='Talhões da '+dados.fazenda;
    $('lista-safras').innerHTML=dados.safras.map(s=>
      '<tr data-id="'+s.id+'"><td><strong>'+esc(s.talhao)+'</strong></td><td>'+esc(s.cultura)+'</td><td class="num">'+numero(s.area)+'</td><td>'+esc(s.solo)+'</td><td>'+esc(s.manejo)+'</td><td>'+esc(s.observacoes||'—')+'</td><td>'+botao('remover','Remover')+'</td></tr>').join('')||vazio(7,'Cadastre uma safra para começar.');
    $('total-area').textContent=numero(soma(dados.safras,s=>s.area));
  }
  aoClicarBotao($('lista-safras'),(acao,id)=>{
    if(acao==='remover'&&confirm('Remover esta safra, suas etapas e os insumos ligados a ela?')){
      alterar(estado=>{
        estado.safras=estado.safras.filter(s=>s.id!==id);
        estado.insumos=estado.insumos.filter(i=>i.safraId!==id);
        if(estado.selecionada===id) estado.selecionada=estado.safras[0]?.id || 0;
      },desenhar,'Safra removida.');
    }
  });
  desenhar();
});
