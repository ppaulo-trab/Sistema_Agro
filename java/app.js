/* Safra Viva | Camada de integração e componentes compartilhados.
 * A API é a fonte de verdade; uma alteração local é preparada numa cópia.
 * Somente após PUT bem-sucedido substituímos os dados em memória e atualizamos a tela.
 */
const $ = id => document.getElementById(id);
let revision = 0, ocupado = false, controles = [], conflitoPendente=false;
const pagina = document.body.dataset.page;
const farmId=new URLSearchParams(location.search).get("fazenda");
const paginasFazenda=new Set(["home","cadastro","producao","cronograma","pragas","fertilizantes","custos","ganho","maquinario","fornecedores"].map(p=>p+".html"));
let userIdAtivo=null;
function mensagem(id,texto,erro=false) {
  const el=$(id);
  if(!el) return;
  el.textContent=texto;
  el.hidden=!texto;
  el.classList.toggle('msg',Boolean(texto));
  el.classList.toggle('msg-erro',erro && Boolean(texto));
}
function status(texto, erro=false, recarregar=false) {
  mensagem('app-status',texto,erro);
  if(recarregar) {
    const botao = document.createElement('button');
    botao.type='button'; botao.className='botao botao-pequeno';
    botao.textContent='Recarregar dados';
    botao.addEventListener('click',()=>location.reload());
    $('app-status').append(' ',botao);
  }
}
function conexao(texto,erro=false) {
  $('connection-status').textContent=texto;
  $('connection-status').classList.toggle('offline',erro);
}
function contextualizarLinks(){
  // Todos os módulos carregam o ID explicitamente na URL: uma aba nunca
  // passa a gravar na fazenda selecionada em outra aba.
  document.querySelectorAll('a[href]').forEach(link=>{
    const href=link.getAttribute('href');
    if(paginasFazenda.has(href))link.href=href+'?fazenda='+encodeURIComponent(farmId);
  });
}
async function carregarConta(){
  const data=await contaApi('/api/farms');
  const fazenda=data.farms.find(f=>String(f.id)===farmId);
  if(!fazenda)throw new ApiError('Essa fazenda não está disponível na sua conta.',404);
  userIdAtivo=data.user.id;
  $('conta-nome').textContent=data.user.nome;
  const select=$('farm-switch');
  select.replaceChildren(...data.farms.map(f=>{
    const opt=document.createElement('option');opt.value=String(f.id);opt.textContent=f.nome;return opt;
  }));
  select.value=farmId;select.disabled=false;
  select.addEventListener('change',()=>location.assign(pagina+'.html?fazenda='+encodeURIComponent(select.value)));
  $('sair').addEventListener('click',async()=>{
    try{await sairSafra();}catch(e){status(e.message,true);}
  });
}
function voltarFazendas(){
  status('Não foi possível acessar esta fazenda.',true);
  const link=document.createElement('a');link.href='fazendas.html';link.textContent='Voltar para minhas fazendas';
  $('app-status').append(' ',link);
}
async function requisicao(metodo='GET',corpo) {
  const resultado=await contaApi('/api/farms/'+encodeURIComponent(farmId)+'/state',metodo,corpo);
  if(!Number.isInteger(resultado.revision)||resultado.revision<1||!resultado.data)
    throw new ApiError('O servidor retornou um estado inválido.');
  return resultado;
}
function atualizarEstado(resp) {
  dados=resp.data;revision=resp.revision;
  if($('farm-switch')?.selectedOptions[0]) $('farm-switch').selectedOptions[0].textContent=dados.fazenda;
}
function bloquear(ativo) {
  ocupado=ativo;
  $('farm-switch').disabled=ativo;
  $('app-content').setAttribute('aria-busy',String(ativo));
  if(ativo) {
    controles=[...$('app-content').querySelectorAll('input, button, select, textarea')].filter(el=>!el.disabled);
    controles.forEach(el=>el.disabled=true);
  } else { controles.forEach(el=>el.disabled=false); controles=[]; }
}
async function alterar(mutacao,aoSalvar,texto='Alterações salvas.') {
  if(ocupado||!dados) return false;
  if(conflitoPendente){status('Recarregue os dados antes de salvar novamente.',true,true);return false;}
  const candidato=JSON.parse(JSON.stringify(dados));
  try { mutacao(candidato); }
  catch (erro) {status(erro.message,true);return false;}
  bloquear(true);
  conexao('Salvando…');
  status('Salvando no banco de dados…');
  let salvo=false;
  try {
    atualizarEstado(await requisicao('PUT',{data:candidato,revision}));
    conexao('Banco conectado');
    status(texto);
    salvo=true;
  } catch (erro) {
    if(erro.status===401){location.replace('login.html');return false;}
    if(erro.status===404){$('app-content').hidden=true;voltarFazendas();return false;}
    const conflito=erro.status===409;
    conflitoPendente=conflito;
    conexao(conflito?'Dados desatualizados':'Falha ao salvar',true);
    status(conflito?'Outra aba alterou os dados. Recarregue antes de editar novamente. Sua alteração não foi salva.':
      'Não foi possível confirmar o salvamento: '+erro.message+'. Confira a conexão ou tente novamente.',true,conflito);
  } finally { bloquear(false); }
  // A atualização visual ocorre fora do bloco de rede (o servidor já confirmou).
  if(salvo && aoSalvar) aoSalvar();
  if(salvo)contextualizarLinks();
  return salvo;
}
function iniciar(paginaFn) {
  document.addEventListener('DOMContentLoaded',async ()=>{
    protegerVolta();
    if(!farmId||! /^[1-9][0-9]{0,17}$/.test(farmId)){location.replace('fazendas.html');return;}
    const nav=$('nav'),ativo=nav.querySelector('[aria-current="page"]');
    if(matchMedia('(max-width: 740px)').matches && ativo)
      nav.scrollLeft+=ativo.getBoundingClientRect().left-nav.getBoundingClientRect().left-12;
    status('Carregando dados…');
    try{
      await carregarConta();
      atualizarEstado(await requisicao());
      paginaFn();contextualizarLinks();
      // Links gerados por módulos depois de alterações também mantêm o contexto.
      new MutationObserver(contextualizarLinks).observe($('app-content'),{childList:true,subtree:true});
      $('app-content').hidden=false;
      conexao('Banco conectado');status('');
      // Revalidar identidade ao retornar de outra aba após troca de conta/logout.
      document.addEventListener('visibilitychange',async ()=>{
        if(document.visibilityState!=='visible')return;
        try{
          const me=await contaApi('/api/me');
          if(me.user.id!==userIdAtivo){$('app-content').hidden=true;location.replace('fazendas.html');}
        }catch(e){if(e.status===401){$('app-content').hidden=true;location.replace('login.html');}}
      });
    }catch(erro){
      if(erro.status===401){location.replace('login.html');return;}
      if(erro.status===404){voltarFazendas();return;}
      conexao('Sem conexão',true);
      status('Não foi possível abrir os dados: '+erro.message+'. Inicie o servidor local e recarregue.',true,true);
    }
  },{once:true});
}
function lerTexto(id,obrigatorio=false) {
  const v=$(id).value.trim();
  if(obrigatorio && !v) throw new Error('Preencha os campos obrigatórios com texto válido.');
  return v;
}
function lerNumero(id, fallback=0) {
  return valorNumero($(id),fallback);
}
function valorNumero(el,fallback=0) {
  if(el.value==='' && !el.required) return fallback;
  const n=Number(el.value);
  if(el.value==='' || !el.validity.valid || !Number.isFinite(n) || n<0) {
    throw new Error('Informe um número não negativo e dentro dos limites.');
  }
  return n;
}
function enviar(id,fn) {
  $(id).addEventListener('submit',ev=>{
    ev.preventDefault();
    if(ocupado) return;
    try {fn(ev);}
    catch(erro) {status(erro.message,true);}
  });
}
function avisoSemSafras() {
  return '<p class="caixa">Nenhuma safra cadastrada. <a href="cadastro.html">Cadastrar primeira safra</a>.</p>';
}
function exigeSafra(prefixo) {
  const tem=dados.safras.length>0;
  $(prefixo+'-aviso').innerHTML=tem?'':avisoSemSafras();
  $(prefixo+'-conteudo').hidden=!tem;
  return tem;
}
function preencherSelectSafras(select,comTodas=false) {
  let html=comTodas?'<option value="todas">Todas as safras</option>':'';
  html+=dados.safras.map(s=>'<option value="'+s.id+'">'+esc(s.cultura+' · '+s.talhao)+'</option>').join('');
  select.innerHTML=html;
  if(!comTodas && safraSelecionada()) select.value=safraSelecionada().id;
}
function vazio(colunas,texto='Nenhum registro encontrado.') {return '<tr><td colspan="'+colunas+'" class="vazio">'+esc(texto)+'</td></tr>';}
function tag(texto,classe='') {return '<span class="tag '+classe+'">'+esc(texto)+'</span>';}
function botao(acao,texto) {return '<button type="button" class="botao-pequeno" data-acao="'+esc(acao)+'">'+esc(texto)+'</button>';}
function aoClicarBotao(elemento,funcao) {
  elemento.addEventListener('click',ev=>{
    if(ocupado) return;
    const btn=ev.target.closest('button[data-acao]');
    const linha=btn?.closest('[data-id]');
    if(btn&&linha) funcao(btn.dataset.acao,Number(linha.dataset.id),btn);
  });
}
function campoNumero(valor,label,campo,step='any',min=0,max=1000000000) {
  return '<input class="campo" type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+esc(valor)+'" data-campo="'+esc(campo)+'" aria-label="'+esc(label)+'" required>';
}
function aoAlterarCampo(tabela,fn) {
  tabela.addEventListener('change',ev=>{
    const el=ev.target.closest('[data-campo]');
    const linha=el?.closest('[data-id]');
    if(!ocupado&&el&&linha) {
      try {fn(Number(linha.dataset.id),el.dataset.campo,el);}
      catch(erro) {status(erro.message,true);}
    }
  });
}
