/* Cronograma: a situação decorre das datas; o andamento é temporal, não uma
 * confirmação manual de tarefas realizadas. */
iniciar(()=>{
  if(!exigeSafra('cron')) return;
  const select=$('sel-safra');
  preencherSelectSafras(select);
  const safra=()=>achar(dados.safras,select.value);
  function desenhar(){
    const s=safra(), etapas=[...s.etapas].sort((a,b)=>a.inicio.localeCompare(b.inicio));
    $('cron-caption').textContent='Etapas · '+nomeSafra(s.id);
    $('lista-etapas').innerHTML=etapas.map(e=>{
      const st=statusEtapa(e);
      return '<tr data-id="'+e.id+'"><td>'+esc(e.nome)+'</td><td>'+formatarData(e.inicio)+'</td><td>'+formatarData(e.fim)+'</td><td>'+tag(st.texto,st.classe)+'</td><td>'+botao('remover','Remover')+'</td></tr>';
    }).join('')||vazio(5,'Nenhuma etapa. Adicione uma abaixo.');
    let progresso=0;
    if(etapas.length) {
      const inicio=etapas[0].inicio, fim=etapas.reduce((max,e)=>e.fim>max?e.fim:max,inicio);
      const duracao=diasEntre(inicio,fim)+1;
      progresso=Math.round(Math.max(0,Math.min(100,(diasEntre(inicio,dataISO(hoje))+1)/duracao*100)));
    }
    $('cron-progresso').value=progresso;
    $('cron-progresso').setAttribute('aria-label','Andamento estimado pelo calendário');
    $('cron-pct').textContent=progresso+'% do período previsto';
    const ativas=etapas.filter(e=>statusEtapa(e).texto==='Em andamento');
    $('cron-atual').textContent=ativas.length?'Etapas atuais: '+ativas.map(e=>e.nome).join(', '):'Nenhuma etapa em andamento hoje.';
  }
  select.addEventListener('change',desenhar);
  enviar('form-etapa',ev=>{
    const id=safra().id,nome=lerTexto('etapa-nome',true),inicio=$('etapa-inicio').value,fim=$('etapa-fim').value;
    if(fim<inicio) throw new Error('A data final não pode anteceder a inicial.');
    alterar(estado=>achar(estado.safras,id).etapas.push({id:novoId(estado),nome,inicio,fim}),()=>{
      ev.target.reset();desenhar();
    },'Etapa adicionada.');
  });
  aoClicarBotao($('lista-etapas'),(acao,id)=>{
    if(acao==='remover'&&confirm('Remover esta etapa?')){
      const sid=safra().id;
      alterar(estado=>{const s=achar(estado.safras,sid);s.etapas=s.etapas.filter(e=>e.id!==id);},desenhar,'Etapa removida.');
    }
  });
  desenhar();
});
