/* Controle de máquinas: horas, situação, revisões e remoção.
 * A última revisão nunca pode ultrapassar o horímetro atual. */
iniciar(()=>{
  function desenhar(){
    const maquinas=dados.maquinas, revisar=maquinas.filter(m=>infoMaquina(m).resta<=20);
    $('maq-resumo').innerHTML=['Disponível','Em uso','Em manutenção'].map(st=>'<li>'+st+': <strong>'+maquinas.filter(m=>m.status===st).length+'</strong></li>').join('');
    $('maq-alerta').innerHTML=revisar.length?'<p class="caixa alerta">'+revisar.length+' equipamento(s) com revisão próxima ou vencida.</p>':'';
    $('lista-maquinas').innerHTML=maquinas.map(m=>{
      const info=infoMaquina(m);
      const opcoes=STATUS_MAQUINA.map(st=>'<option'+(m.status===st?' selected':'')+'>'+st+'</option>').join('');
      return '<tr data-id="'+m.id+'"><td><strong>'+esc(m.nome)+'</strong></td><td>'+esc(m.tipo)+'</td><td>'+(m.ano||'—')+'</td><td><select class="campo" data-campo="status" aria-label="Situação de '+esc(m.nome)+'">'+opcoes+'</select></td>'+
      '<td class="num">'+campoNumero(m.horas,'Horas de '+m.nome,'horas','any',m.ultima)+'</td><td class="num">'+numero(m.intervalo)+' h</td><td>'+tag(textoRevisao(info),info.classe)+'</td><td><div class="inline-actions">'+botao('revisao','Revisão feita')+botao('remover','Remover')+'</div></td></tr>';
    }).join('')||vazio(8,'Nenhum equipamento cadastrado.');
  }
  enviar('form-maquina',ev=>{
    const m={nome:lerTexto('maq-nome',true),tipo:lerTexto('maq-tipo',true),ano:lerNumero('maq-ano'),horas:lerNumero('maq-horas'),
      ultima:lerNumero('maq-ultima'),intervalo:lerNumero('maq-intervalo'),status:$('maq-status').value};
    if(m.ultima>m.horas)throw new Error('A última revisão não pode superar as horas atuais.');
    if(m.intervalo<1)throw new Error('Informe um intervalo de revisão de pelo menos 1 hora.');
    alterar(estado=>{m.id=novoId(estado);estado.maquinas.push(m);},()=>{
      ev.target.reset();desenhar();
    },'Equipamento adicionado.');
  });
  aoAlterarCampo($('lista-maquinas'),(id,campo,el)=>{
    const m=achar(dados.maquinas,id);
    let valor;
    if(campo==='horas') {
      valor=valorNumero(el);
      if(valor<m.ultima) throw new Error('As horas atuais não podem ser inferiores às horas da última revisão.');
    } else if(campo==='status'&&STATUS_MAQUINA.includes(el.value)) valor=el.value;
    else return;
    if(m[campo]===valor)return;
    alterar(estado=>achar(estado.maquinas,id)[campo]=valor,desenhar,'Equipamento atualizado.').then(ok=>{
      if(!ok&&el.isConnected)el.value=m[campo];
    });
  });
  aoClicarBotao($('lista-maquinas'),(acao,id)=>{
    if(acao==='revisao'&&confirm('Registrar uma revisão nas horas de uso atuais?')){
      alterar(estado=>{const m=achar(estado.maquinas,id);m.ultima=m.horas;},desenhar,'Revisão registrada.');
    }
    if(acao==='remover'&&confirm('Remover este equipamento?')){
      alterar(estado=>estado.maquinas=estado.maquinas.filter(m=>m.id!==id),desenhar,'Equipamento removido.');
    }
  });
  desenhar();
});
