/* Dashboard: indicadores e alertas calculados do estado confirmado. */
iniciar(()=>{
  function desenhar(){
    $('aviso-exemplos').hidden=!dados.exemplo;
    $('hero-fazenda').textContent=dados.fazenda;
    $('nome-fazenda').value=dados.fazenda;
    const area=soma(dados.safras,s=>s.area), receitas=soma(dados.safras,receita), custos=soma(dados.safras,custoSafra);
    const cards=[
      ['Área cultivada',numero(area)+' ha',dados.safras.length+' talhão(ões)'],
      ['Receita estimada',moeda(receitas),'Produção × preço previsto'],
      ['Custo total',moeda(custos),'Custos e insumos'],
      ['Lucro projetado',moeda(receitas-custos),'Receita − custo']
    ];
    $('resumo').innerHTML=cards.map(([label,valor,detalhe])=>'<article class="kpi-card"><div class="kpi-label">'+esc(label)+'</div><strong class="kpi-value">'+esc(valor)+'</strong><span class="kpi-detail">'+esc(detalhe)+'</span></article>').join('');
    const alertas=[];
    for(const i of dados.insumos){
      const info=infoInsumo(i);
      if(info.falta>0) alertas.push([info.classe,i.nome, 'Faltam '+numero(info.falta)+' '+i.unidade+' · '+moeda(info.custoFalta),i.tipo==='fertilizante'?'fertilizantes.html':'pragas.html']);
    }
    for(const m of dados.maquinas){
      const r=infoMaquina(m);
      if(r.resta<=20) alertas.push([r.classe,m.nome,'Revisão: '+textoRevisao(r),'maquinario.html']);
      if(m.status==='Em manutenção') alertas.push(['alerta',m.nome,'Equipamento em manutenção','maquinario.html']);
    }
    const ordenados=alertas.sort((a,b)=>Number(b[0]==='falta')-Number(a[0]==='falta'));
    $('alertas').innerHTML=ordenados.length?'<ul class="alert-list">'+ordenados.map(([classe,titulo,descricao,url])=>
      '<li class="alert-item '+classe+'"><a href="'+url+'"><strong>'+esc(titulo)+'</strong><span>'+esc(descricao)+'</span></a></li>').join('')+'</ul>':
      '<p class="caixa">Nenhum alerta no momento.</p>';
  }
  enviar('form-fazenda',()=>{
    const nome=lerTexto('nome-fazenda',true);
    alterar(estado=>estado.fazenda=nome,desenhar,'Nome da fazenda salvo.');
  });
  $('btn-zerar').addEventListener('click',()=>{
    if(confirm('Apagar os registros desta fazenda e começar do zero? Esta ação não pode ser desfeita.')) {
      alterar(estado=>Object.assign(estado,dadosVazios(),{fazenda:estado.fazenda}),desenhar,'Dados removidos. Cadastre sua primeira safra.');
    }
  });
  $('btn-exemplo').addEventListener('click',()=>{
    if(confirm('Substituir os registros desta fazenda por dados de exemplo? Esta ação não pode ser desfeita.')) {
      alterar(estado=>Object.assign(estado,dadosExemplo(),{fazenda:estado.fazenda}),desenhar,'Dados de exemplo restaurados.');
    }
  });
  desenhar();
});
