/* Cadastro de safra; as etapas são geradas com datas válidas mesmo em ciclos curtos. */
iniciar(()=>{
  enviar('form-safra',ev=>{
    const plantio=$('plantio').value, colheita=$('colheita').value;
    if(colheita<=plantio) throw new Error('A colheita precisa acontecer depois do início do plantio.');
    const area=lerNumero('area');
    if(area<=0) throw new Error('A área deverá ser maior que zero.');
    const nova={
      talhao:lerTexto('talhao',true), cultura:lerTexto('cultura',true), area,
      solo:$('solo').value, manejo:document.querySelector('input[name="manejo"]:checked').value,
      unidade:$('unidade').value, produtividade:lerNumero('produtividade'), preco:lerNumero('preco'),
      observacoes:lerTexto('obs'),
      custos:{sementes:lerNumero('c-sementes'),maoDeObra:lerNumero('c-mao'),combustivel:lerNumero('c-combustivel'),manutencao:lerNumero('c-manutencao'),outros:lerNumero('c-outros')},
      etapas:$('gerar-etapas').checked?cicloEtapas(plantio,colheita):[]
    };
    alterar(estado=>{
      nova.id=novoId(estado);
      estado.safras.push(nova); estado.selecionada=nova.id;
    },()=>{
      ev.target.reset();
      $('cad-msg').innerHTML='<p class="msg">Safra salva! Consulte <a href="producao.html">Produção</a> ou <a href="cronograma.html">Cronograma</a>.</p>';
      $('cad-msg').scrollIntoView({block:'nearest'});
    },'Safra cadastrada.');
  });
});
