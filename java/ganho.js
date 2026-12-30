/* Projeção de ganho: cenários variam produtividade em ±10% e mantêm
 * preço e custo constantes; não representam previsão garantida. */
iniciar(()=>{
  if(!exigeSafra('ganho')) return;
  const select=$('sel-safra');
  preencherSelectSafras(select);
  function margem(r,l){return r>0?numero(l/r*100)+'%':'—';}
  function desenhar(previsualizar=false){
    const s=achar(dados.safras,select.value);
    $('ganho-un1').textContent=$('ganho-un2').textContent=s.unidade;
    if(!previsualizar){
      $('prod-ha').value=s.produtividade;
      $('preco-un').value=s.preco;
    }
    const p=previsualizar?Number($('prod-ha').value):s.produtividade;
    const preco=previsualizar?Number($('preco-un').value):s.preco;
    const producao=s.area*p, r=producao*preco, c=custoSafra(s), l=r-c;
    $('ganho-passos').innerHTML=[
      'Produção total: '+numero(s.area)+' ha × '+numero(p)+' = '+numero(producao)+' '+s.unidade,
      'Receita: '+numero(producao)+' '+s.unidade+' × '+moeda(preco)+' = '+moeda(r),
      'Custo total: '+moeda(c),
      'Lucro estimado: '+moeda(r)+' − '+moeda(c)+' = '+moeda(l)
    ].map(t=>'<li>'+esc(t)+'</li>').join('');
    $('ganho-meter').value=r>0?Math.max(0,Math.min(100,l/r*100)):0;
    $('ganho-meter').setAttribute('aria-label','Margem de lucro projetada');
    $('ganho-margem').textContent=margem(r,l);
    $('ganho-equilibrio').textContent=producao>0?'Preço de equilíbrio: '+moeda(c/producao)+' por '+s.unidade+'.':'Preço de equilíbrio indisponível: a produção esperada é zero.';
    $('ganho-cenarios').innerHTML=[['Pessimista','Produtividade −10%',0.9],['Base','Estimativa atual',1],['Otimista','Produtividade +10%',1.1]].map(([nome,hipotese,fator])=>{
      const rec=r*fator, luc=rec-c;
      return '<tr><th scope="row">'+nome+'</th><td>'+hipotese+'</td><td class="num">'+moeda(rec)+'</td><td class="num '+(luc<0?'falta':'ok')+'">'+moeda(luc)+'</td><td class="num">'+margem(rec,luc)+'</td></tr>';
    }).join('');
    $('ganho-todas').innerHTML=dados.safras.map(s=>'<tr><td>'+esc(nomeSafra(s.id))+'</td><td class="num">'+moeda(receita(s))+'</td><td class="num">'+moeda(custoSafra(s))+'</td><td class="num">'+moeda(lucro(s))+'</td></tr>').join('');
    $('ganho-total').innerHTML='<tr><th scope="row">Total salvo</th><td class="num">'+moeda(soma(dados.safras,receita))+'</td><td class="num">'+moeda(soma(dados.safras,custoSafra))+'</td><td class="num">'+moeda(soma(dados.safras,lucro))+'</td></tr>';
  }
  select.addEventListener('change',()=>desenhar());
  $('form-ganho').addEventListener('input',ev=>{
    if(ev.target!==select && $('prod-ha').validity.valid && $('preco-un').validity.valid && $('prod-ha').value!=='' && $('preco-un').value!=='')desenhar(true);
  });
  enviar('form-ganho',()=>{
    if($('prod-ha').value===''||$('preco-un').value==='') throw new Error('Informe produtividade e preço.');
    const produtividade=lerNumero('prod-ha'), preco=lerNumero('preco-un'), id=Number(select.value);
    alterar(estado=>Object.assign(achar(estado.safras,id),{produtividade,preco}),()=>desenhar(),'Estimativas salvas.');
  });
  desenhar();
});
