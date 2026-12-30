/* Filtros, pesquisa sem acentos, cadastro e associação de fornecedores por categoria. */
iniciar(()=>{
  const normalizar=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR');
  function desenhar(){
    const cat=$('filtro-categoria').value, busca=normalizar($('busca-fornecedor').value.trim());
    const lista=dados.fornecedores.filter(f=>(cat==='todas'||f.categorias.includes(cat))&&normalizar([f.nome,f.cidade,f.produtos,f.contato].join(' ')).includes(busca));
    $('lista-fornecedores').innerHTML=lista.map(f=>'<tr data-id="'+f.id+'"><td><strong>'+esc(f.nome)+'</strong><small>'+esc(f.cidade||'')+'</small></td><td>'+f.categorias.map(c=>tag(c)).join(' ')+'</td><td>'+esc(f.contato||'—')+'</td><td>'+esc(f.telefone||'—')+'</td><td class="num">'+f.prazo+' dia(s)</td><td>'+esc(f.pagamento||'—')+'</td><td class="num">'+f.nota+'/5</td><td>'+esc(f.produtos||'—')+'</td><td>'+botao('remover','Remover')+'</td></tr>').join('')||vazio(9,'Nenhum fornecedor encontrado.');
    CATEGORIAS.forEach((categoria,index)=>{
      const fornecedores=dados.fornecedores.filter(f=>f.categorias.includes(categoria));
      $(['forn-sementes','forn-fertilizantes','forn-defensivos'][index]).innerHTML=fornecedores.map(f=>'<li>'+esc(f.nome)+'</li>').join('')||'<li>Nenhum fornecedor cadastrado.</li>';
    });
  }
  $('filtro-categoria').addEventListener('change',desenhar);
  $('busca-fornecedor').addEventListener('input',desenhar);
  enviar('form-fornecedor',ev=>{
    const categorias=[...document.querySelectorAll('input[name="categorias"]:checked')].map(el=>el.value);
    if(categorias.length===0)throw new Error('Selecione pelo menos uma categoria.');
    const f={nome:lerTexto('forn-nome',true),categorias,contato:lerTexto('forn-contato'),telefone:lerTexto('forn-telefone'),cidade:lerTexto('forn-cidade'),
      prazo:lerNumero('forn-prazo'),pagamento:lerTexto('forn-pagamento'),nota:Number($('forn-nota').value),produtos:lerTexto('forn-produtos')};
    alterar(estado=>{f.id=novoId(estado);estado.fornecedores.push(f);},()=>{
      ev.target.reset();$('filtro-categoria').value='todas';$('busca-fornecedor').value='';desenhar();
    },'Fornecedor adicionado.');
  });
  aoClicarBotao($('lista-fornecedores'),(acao,id)=>{
    if(acao==='remover'&&confirm('Remover este fornecedor?')){
      alterar(estado=>estado.fornecedores=estado.fornecedores.filter(f=>f.id!==id),desenhar,'Fornecedor removido.');
    }
  });
  desenhar();
});
