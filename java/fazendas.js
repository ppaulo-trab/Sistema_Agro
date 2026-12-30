/* Propriedades retornadas apenas para o dono da sessão. */
document.addEventListener('DOMContentLoaded',()=>{
  protegerVolta();
  const $=id=>document.getElementById(id);
  const msg=$('fazendas-msg');
  function aviso(texto,error=false){
    msg.textContent=texto;msg.hidden=!texto;
    msg.classList.toggle('msg-erro',error);
  }
  function texto(tag,content,cls=''){
    const el=document.createElement(tag);el.textContent=content;if(cls)el.className=cls;return el;
  }
  function render(farms){
    const grid=$('fazendas-lista');grid.replaceChildren();
    $('fazendas-contagem').textContent=farms.length+' '+(farms.length===1?'fazenda':'fazendas');
    if(!farms.length){
      const card=document.createElement('article');card.className='panel empty-farm';
      card.append(texto('h3','Nenhuma fazenda cadastrada'),texto('p','Cadastre sua primeira propriedade para ter acesso ao painel e aos módulos de gestão.','muted'));
      const link=texto('a','Cadastrar primeira fazenda','botao');link.href='#nova-fazenda';
      card.append(link);grid.append(card);return;
    }
    for(const f of farms){
      const card=document.createElement('article');card.className='farm-card';
      const mark=texto('span','SV','farm-mark');mark.setAttribute('aria-hidden','true');
      const heading=texto('h3',f.nome);
      card.append(mark,heading,texto('p',f.cidade||'Localização não informada','muted'));
      const stats=document.createElement('div');stats.className='farm-stats';
      for(const [label,value] of [['Safras cadastradas',String(f.safras)],['Área cultivada',new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(f.area)+' ha']]){
        const group=document.createElement('div');group.append(texto('small',label),texto('strong',value));stats.append(group);
      }
      const link=texto('a','Abrir fazenda →','botao');link.href='home.html?fazenda='+encodeURIComponent(f.id);
      card.append(stats,link);grid.append(card);
    }
  }
  async function iniciar(){
    aviso('Carregando suas propriedades…');
    try{
      const data=await contaApi('/api/farms');
      $('usuario-nome').textContent=data.user.nome;
      render(data.farms);
      $('fazendas-conteudo').hidden=false;aviso('');
    }catch(error){
      if(error.status===401){location.replace('login.html');return;}
      aviso('Não foi possível consultar suas fazendas: '+error.message,true);
    }
  }
  $('sair').addEventListener('click',async()=>{
    try{await sairSafra();}catch(e){aviso(e.message,true);}
  });
  $('farm-form').addEventListener('submit',async ev=>{
    ev.preventDefault();
    const button=$('farm-submit');
    if(button.disabled)return;
    button.disabled=true;button.textContent='Cadastrando…';aviso('');
    try{
      const result=await contaApi('/api/farms','POST',{nome:$('farm-nome').value.trim(),cidade:$('farm-cidade').value.trim()});
      location.assign('home.html?fazenda='+encodeURIComponent(result.farm.id));
    }catch(e){
      if(e.status===401){location.replace('login.html');return;}
      aviso(e.message,true);button.disabled=false;button.textContent='Cadastrar fazenda';
    }
  });
  iniciar();
});
