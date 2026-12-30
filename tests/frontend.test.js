/* Testes de integração do frontend sem bibliotecas adicionais.
 * Usa DOM simulado para executar os mesmos handlers das 10 páginas e faz
 * requisições reais à API num SQLite temporário. Não substitui teste visual
 * nem teste de acessibilidade em navegador. Executar: node --test tests/frontend.test.js
 */
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const net=require('node:net');
const {spawn}=require('node:child_process');
const raiz=path.resolve(__dirname,'..');
const espera=ms=>new Promise(resolve=>setTimeout(resolve,ms));

class Elemento {
  constructor(id=''){
    this.id=id;this.value='';this.textContent='';this.hidden=false;this.innerHTML='';
    this.disabled=false;this.validity={valid:true};this.dataset={};this.checked=false;
    this.classList={toggle(){}};this.handlers={};this.required=false;this.children=[];this.attributes=new Map();this.focused=false;
  }
  setAttribute(name,value){this.attributes.set(name,String(value));}
  getAttribute(name){return this.attributes.get(name)||null;}
  removeAttribute(name){this.attributes.delete(name);}
  focus(){this.focused=true;}
  addEventListener(evento,fn){(this.handlers[evento]||=[]).push(fn);}
  querySelector(){return null;}
  querySelectorAll(){return [];}
  append(...itens){this.children.push(...itens);}
  replaceChildren(...itens){this.children=itens;}
  get selectedOptions(){return this.children.filter(x=>x.value===this.value);}
  scrollIntoView(){}
  getBoundingClientRect(){return {left:0};}
  reset(){}
  closest(seletor){return seletor==='[data-id]'?this.linha||null:this;}
  trigger(evento,extra={}){
    const ev={target:this,preventDefault(){},...extra};
    for(const fn of this.handlers[evento]||[])fn(ev);
  }
}
async function porta(){
  const srv=net.createServer();
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
  const n=srv.address().port;
  await new Promise(resolve=>srv.close(resolve));
  return n;
}
async function aguardar(fn,erro='Operação não concluída'){
  for(let i=0;i<250;i++){if(await fn())return;await espera(15);}
  throw new Error(erro);
}
function ambiente(page,url,opcoes={}){
  const html=fs.readFileSync(path.join(raiz,'html',page+'.html'),'utf8');
  const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Elemento(m[1])]));
  const onReady=[]; let categorias=[], manejo='Plantio direto';
  const documento={
    body:{dataset:{page}},
    getElementById:id=>elements.get(id)||null,
    createElement:()=>new Elemento(),
    querySelector:()=>({value:manejo}),
    querySelectorAll:selector=>selector.includes('categorias')?categorias.map(value=>({value})):[],
    addEventListener:(ev,fn)=>{if(ev==='DOMContentLoaded')onReady.push(fn);}
  };
  elements.get('nav').querySelector=()=>new Elemento();
  const ctx=vm.createContext({document:documento,fetch:(endpoint,options)=>fetch(url+endpoint,{...options,headers:{...options.headers,Cookie:opcoes.cookie}}),
    confirm:opcoes.confirm||(()=>true),matchMedia:()=>({matches:false}),
    location:{search:'?fazenda='+opcoes.farmId,reload(){},replace(){},assign(){}},
    URLSearchParams,window:{addEventListener(){}},MutationObserver:class{observe(){}},
    localStorage:{getItem:()=>opcoes.legado===undefined?null:JSON.stringify(opcoes.legado)}});
  const executar=codigo=>vm.runInContext(codigo,ctx);
  for(const [,src] of html.matchAll(/<script src="\.\.\/java\/([^"]+)"/g)) executar(fs.readFileSync(path.join(raiz,'java',src),'utf8'));
  return {get:id=>elements.get(id),executar,
    definir(valores){for(const [id,value] of Object.entries(valores)){assert.ok(elements.has(id),id);elements.get(id).value=String(value);}},
    categorias(values){categorias=values;},
    async abrir(){await Promise.all(onReady.map(fn=>fn()));assert.equal(elements.get('connection-status').textContent,'Banco conectado',elements.get('app-status').textContent);},
    async enviar(id){elements.get(id).trigger('submit');await aguardar(()=>!executar('ocupado'));},
    async clique(id){elements.get(id).trigger('click');await aguardar(()=>!executar('ocupado'));},
    async editar(id,row,campo,value){
      const el=new Elemento();el.value=String(value);el.dataset.campo=campo;el.linha={dataset:{id:String(row)}};
      elements.get(id).trigger('change',{target:el});await aguardar(()=>!executar('ocupado'));
    },
    async acao(id,row,acao){
      const el=new Elemento();el.dataset.acao=acao;el.linha={dataset:{id:String(row)}};
      elements.get(id).trigger('click',{target:el});await aguardar(()=>!executar('ocupado'));
    }
  };
}

test('cálculos de estoque, receita, margem, revisão, escape e ciclo curto',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(raiz,'java/dados.js'),'utf8'),ctx);
  const run=code=>vm.runInContext(code,ctx);
  assert.equal(run('infoInsumo({possui:3,precisa:7,preco:2.5}).custoFalta'),10);
  assert.equal(run('infoInsumo({possui:9,precisa:7,preco:2.5}).falta'),0);
  assert.equal(run('infoMaquina({horas:250,ultima:100,intervalo:100}).resta'),-50);
  assert.equal(run('dados=dadosExemplo(); receita(dados.safras[0])'),291648);
  assert.equal(run('cicloEtapas("2026-01-01","2026-01-02").every(e=>e.inicio<=e.fim)'),true);
  assert.equal(run('esc("<img src=x>")'),'&lt;img src=x&gt;');
});

test('10 páginas, CRUD, cálculos, persistência e rejeição de revisão antiga',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'safra-ui-'));
  const port=await porta();const url='http://127.0.0.1:'+port;
  const proc=spawn(os.platform()==='win32'?'python':'python3',['server.py','--port',String(port),'--db',path.join(temp,'test.db')],{cwd:raiz,stdio:'ignore'});
  t.after(async()=>{proc.kill();await espera(50);fs.rmSync(temp,{recursive:true,force:true});});
  await aguardar(async()=>{try{await fetch(url+'/api/me');return true;}catch{return false;}},'Servidor de teste indisponível');
  const reg=await fetch(url+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json','X-Safra-Request':'1'},body:JSON.stringify({nome:'Teste',email:'ui@example.com',senha:'SenhaTeste123'})});
  assert.equal(reg.status,201);
  const cookie=reg.headers.get('set-cookie').split(';')[0];
  const create=async nome=>(await (await fetch(url+'/api/farms',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','X-Safra-Request':'1'},body:JSON.stringify({nome})})).json()).farm.id;
  const farmId=await create('Fazenda Teste'), other=await create('Outra Fazenda');
  const state=async(id=farmId)=>await (await fetch(url+'/api/farms/'+id+'/state',{headers:{Cookie:cookie}})).json();
  const abrir=async nome=>{const e=ambiente(nome,url,{cookie,farmId});await e.abrir();return e;};
  let p=await abrir('home');
  assert.match(p.get('resumo').innerHTML,/Área cultivada/);
  await p.clique('btn-zerar');
  assert.equal((await state()).data.safras.length,0);
  p.definir({'nome-fazenda':'Fazenda Teste'});
  await p.enviar('form-fazenda');
  assert.equal((await state()).data.fazenda,'Fazenda Teste');
  const antigo=await abrir('home');
  p=await abrir('cadastro');
  p.definir({plantio:'2026-12-01',colheita:'2026-12-02',talhao:'Teste <x>',cultura:'Milho',area:10,solo:'Argiloso',unidade:'sc',produtividade:50,preco:80,obs:'', 'c-sementes':100});
  p.get('gerar-etapas').checked=true;
  await p.enviar('form-safra');
  let s=(await state()).data.safras[0];
  assert.ok(s,'Cadastro não persistiu: '+p.get('app-status').textContent);
  const sid=s.id;
  assert.equal(s.talhao,'Teste <x>');assert.ok(s.etapas.every(e=>e.inicio<=e.fim));
  p=await abrir('producao');assert.match(p.get('lista-safras').innerHTML,/Teste &lt;x&gt;/);
  p=await abrir('cronograma');
  p.definir({'etapa-nome':'Avaliar','etapa-inicio':'2026-12-01','etapa-fim':'2026-12-01'});
  await p.enviar('form-etapa');assert.equal((await state()).data.safras[0].etapas.length,4);
  for(const nome of ['pragas','fertilizantes']){
    p=await abrir(nome);
    p.definir({'filtro-safra':'todas','ins-safra':sid,'ins-unidade':'kg','ins-nome':nome,'ins-possui':2,'ins-precisa':5,'ins-preco':20,'calc-dose':3,'calc-unidade':'kg'});
    await p.enviar('form-insumo');
    const i=(await state()).data.insumos.find(i=>i.nome===nome);
    assert.ok(i, p.get('app-status').textContent);
    await p.editar('lista-insumos',i.id,'possui',3);
    assert.equal((await state()).data.insumos.find(x=>x.id===i.id).possui,3);
  }
  p=await abrir('custos');
  await p.editar('custos-detalhe',sid,'sementes',400);
  assert.equal((await state()).data.safras[0].custos.sementes,400);
  p=await abrir('ganho');
  p.definir({'prod-ha':70,'preco-un':100});
  await p.enviar('form-ganho');
  assert.equal((await state()).data.safras[0].produtividade,70);
  p=await abrir('maquinario');
  p.definir({'maq-nome':'Trator','maq-tipo':'Trator','maq-ano':2020,'maq-horas':100,'maq-ultima':0,'maq-intervalo':100,'maq-status':'Disponível'});
  await p.enviar('form-maquina');
  const m=(await state()).data.maquinas[0];assert.ok(m,p.get('app-status').textContent);
  await p.acao('lista-maquinas',m.id,'revisao');
  assert.equal((await state()).data.maquinas[0].ultima,100);
  p=await abrir('fornecedores');
  p.definir({'forn-nome':'Fornecedor','forn-nota':5,'forn-prazo':2,'filtro-categoria':'todas'});
  p.categorias(['Sementes','Fertilizantes']);
  await p.enviar('form-fornecedor');
  assert.deepEqual((await state()).data.fornecedores[0].categorias,['Sementes','Fertilizantes']);
  antigo.definir({'nome-fazenda':'Não sobrescrever'});
  await antigo.enviar('form-fazenda');
  assert.match(antigo.get('app-status').textContent,/Outra aba/);
  assert.equal((await state()).data.fazenda,'Fazenda Teste');
  p=await abrir('producao');
  await p.acao('lista-safras',sid,'remover');
  const final=(await state()).data;
  assert.equal(final.safras.length,0);assert.equal(final.insumos.length,0);assert.equal(final.selecionada,0);
  assert.equal((await state(other)).data.fazenda,'Outra Fazenda');
  assert.equal((await state(other)).data.safras.length,0);
});

test('fazendas independentes e nenhuma importação automática de dados do navegador',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'safra-multi-'));
  const port=await porta(),url='http://127.0.0.1:'+port;
  const proc=spawn(os.platform()==='win32'?'python':'python3',['server.py','--port',String(port),'--db',path.join(temp,'test.db')],{cwd:raiz,stdio:'ignore'});
  t.after(async()=>{proc.kill();await espera(50);fs.rmSync(temp,{recursive:true,force:true});});
  await aguardar(async()=>{try{await fetch(url+'/api/me');return true;}catch{return false;}});
  const reg=await fetch(url+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json','X-Safra-Request':'1'},body:JSON.stringify({nome:'Pessoa',email:'conta@example.com',senha:'SenhaTeste123'})});
  const cookie=reg.headers.get('set-cookie').split(';')[0];
  const api=(path,method='GET',body)=>fetch(url+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json','X-Safra-Request':'1'},body:body?JSON.stringify(body):undefined});
  const f1=(await (await api('/api/farms','POST',{nome:'Fazenda A'})).json()).farm.id;
  const f2=(await (await api('/api/farms','POST',{nome:'Fazenda B'})).json()).farm.id;
  const legado={proximoId:100,exemplo:false,fazenda:'Dados navegador compartilhado',selecionada:0,safras:[],insumos:[],maquinas:[],fornecedores:[]};
  const a=ambiente('home',url,{cookie,farmId:f1,legado,confirm:()=>{throw Error('Não importar automaticamente');}});
  await a.abrir();
  assert.equal(a.get('hero-fazenda').textContent,'Fazenda A');
  a.definir({'nome-fazenda':'Fazenda A renomeada'});
  await a.enviar('form-fazenda');
  const b=ambiente('home',url,{cookie,farmId:f2,legado});
  await b.abrir();
  assert.equal(b.get('hero-fazenda').textContent,'Fazenda B');
  await b.clique('btn-exemplo');
  assert.equal(b.get('hero-fazenda').textContent,'Fazenda B');
  const stateA=(await (await api('/api/farms/'+f1+'/state')).json()).data;
  assert.equal(stateA.fazenda,'Fazenda A renomeada');assert.equal(stateA.safras.length,0);
  assert.ok((await (await api('/api/farms/'+f2+'/state')).json()).data.safras.length>0);
});

test('telas de criação de conta, login e cadastro de fazendas usam a API real',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'safra-contas-'));
  const port=await porta(),url='http://127.0.0.1:'+port;
  const proc=spawn(os.platform()==='win32'?'python':'python3',['server.py','--port',String(port),'--db',path.join(temp,'test.db')],{cwd:raiz,stdio:'ignore'});
  t.after(async()=>{proc.kill();await espera(50);fs.rmSync(temp,{recursive:true,force:true});});
  await aguardar(async()=>{try{await fetch(url+'/api/me');return true;}catch{return false;}});
  let cookie='',destino='';
  const fetchCookie=async(endpoint,options={})=>{
    const resp=await fetch(url+endpoint,{...options,headers:{...options.headers,Cookie:cookie}});
    const set=resp.headers.get('set-cookie');if(set)cookie=set.split(';')[0];
    return resp;
  };
  function montar(nome,auth){
    const html=fs.readFileSync(path.join(raiz,'html',nome+'.html'),'utf8');
    const elems=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Elemento(m[1])]));
    const ready=[];
    const scope=vm.createContext({
      document:{body:{dataset:{auth}},getElementById:id=>elems.get(id),createElement:()=>new Elemento(),addEventListener:(e,f)=>ready.push(f)},
      window:{addEventListener(){}},location:{replace:to=>destino=to,assign:to=>destino=to},fetch:fetchCookie,
      Intl,encodeURIComponent});
    for(const [,src] of html.matchAll(/<script src="\.\.\/java\/([^"]+)"/g))vm.runInContext(fs.readFileSync(path.join(raiz,'java',src),'utf8'),scope);
    ready.forEach(f=>f());return elems;
  }
  let e=montar('login','welcome');
  assert.equal(e.get('auth-welcome').hidden,false);
  assert.equal(e.get('auth-panel').hidden,true);
  e.get('register-open').trigger('click');
  assert.equal(e.get('auth-welcome').hidden,true);
  assert.equal(e.get('auth-panel').hidden,false);
  assert.equal(e.get('register-name').hidden,false);
  assert.equal(e.get('register-confirm').hidden,false);
  assert.equal(e.get('nome').required,true);
  e.get('nome').value='Pedro Teste';e.get('email').value='pedro@example.com';
  e.get('senha').value='SenhaTeste123';e.get('confirmacao').value='Diferente';
  e.get('auth-form').trigger('submit');
  assert.match(e.get('auth-msg').textContent,/não coincidem/);
  e.get('confirmacao').value='SenhaTeste123';e.get('auth-form').trigger('submit');
  await aguardar(()=>destino.endsWith('fazendas.html'));
  assert.ok(cookie.startsWith('safra_session='));
  destino='';
  e=montar('fazendas');
  await aguardar(()=>e.get('usuario-nome').textContent==='Pedro Teste');
  e.get('farm-nome').value='Fazenda Norte';e.get('farm-cidade').value='João Pessoa - PB';
  e.get('farm-form').trigger('submit');
  await aguardar(()=>destino.includes('home.html?fazenda='));
  assert.equal((await (await fetchCookie('/api/farms')).json()).farms[0].nome,'Fazenda Norte');
  await fetchCookie('/api/auth/logout',{method:'POST',headers:{'X-Safra-Request':'1'}});
  destino='';e=montar('login','welcome');
  e.get('login-open').trigger('click');
  assert.equal(e.get('auth-welcome').hidden,true);
  assert.equal(e.get('auth-panel').hidden,false);
  assert.equal(e.get('register-name').hidden,true);
  assert.equal(e.get('register-confirm').hidden,true);
  assert.equal(e.get('nome').disabled,true);
  assert.equal(e.get('confirmacao').disabled,true);
  assert.equal(e.get('nome').required,false);
  assert.equal(e.get('senha').minLength,0);
  e.get('email').value='pedro@example.com';e.get('senha').value='SenhaTeste123';
  e.get('auth-form').trigger('submit');await aguardar(()=>destino.endsWith('fazendas.html'));
  assert.equal((await (await fetchCookie('/api/me')).json()).user.nome,'Pedro Teste');
});

/* Interface do menu isolada da API: o DOM real continua usando os mesmos
   eventos, atributos ARIA, preferência local e regras de foco. */
function ambienteMenu(inicialMobile=false,preferencia=null){
  let foco=null;
  const saved=new Map(preferencia===null?[]:[['safraviva:sidebar-collapsed',preferencia]]);
  const classes=()=>{const set=new Set();return{add:v=>set.add(v),contains:v=>set.has(v),
    toggle(v,ok){if(ok)set.add(v);else set.delete(v);}};};
  function element(id){
    const el=new Elemento(id);const attrs=new Map();
    el.classList=classes();el.inert=false;
    el.setAttribute=(key,value)=>attrs.set(key,String(value));
    el.getAttribute=key=>attrs.get(key)||null;
    el.removeAttribute=key=>attrs.delete(key);
    el.focus=()=>{foco=el;};
    return el;
  }
  const ids=['app-shell','header','workspace','sidebar-toggle','sidebar-close','sidebar-backdrop'];
  const elements=Object.fromEntries(ids.map(id=>[id,element(id)]));
  const {header,workspace}=elements;
  const link=element('link');const lastLink=element('last-link');
  header.querySelectorAll=()=>[link,elements['sidebar-close'],lastLink];
  header.contains=e=>[link,lastLink,elements['sidebar-close']].includes(e);
  const listeners={};
  const doc={body:{classList:classes()},getElementById:id=>elements[id],
    get activeElement(){return foco;},
    addEventListener(event,fn){listeners[event]=fn;}};
  let resize;
  const media={matches:inicialMobile,addEventListener(event,fn){resize=fn;}};
  const scope=vm.createContext({document:doc,window:{matchMedia:()=>media},
    localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)}});
  vm.runInContext(fs.readFileSync(path.join(raiz,'java/navegacao.js'),'utf8'),scope);
  listeners.DOMContentLoaded();
  return {elements,doc,saved,media,link,lastLink,workspace,header,
    resize(mobile){media.matches=mobile;resize();},
    key(key,shiftKey=false){let prevented=false;listeners.keydown({key,shiftKey,preventDefault(){prevented=true;}});return prevented;}};
}

test('menu desktop recolhe, expande, mantém os links ativos e salva a preferência',()=>{
  const e=ambienteMenu();
  const toggle=e.elements['sidebar-toggle'],shell=e.elements['app-shell'];
  assert.equal(toggle.hidden,false);
  assert.equal(toggle.getAttribute('aria-expanded'),'true');
  toggle.trigger('click');
  assert.equal(toggle.getAttribute('aria-expanded'),'false');
  assert.equal(shell.classList.contains('sidebar-collapsed'),true);
  assert.equal(e.saved.get('safraviva:sidebar-collapsed'),'true');
  assert.equal(e.header.inert,false);
  assert.equal(e.workspace.inert,false);
  const reload=ambienteMenu(false,'true');
  assert.equal(reload.elements['sidebar-toggle'].getAttribute('aria-expanded'),'false');
  reload.elements['sidebar-toggle'].trigger('click');
  assert.equal(reload.elements['sidebar-toggle'].getAttribute('aria-expanded'),'true');
  assert.equal(reload.saved.get('safraviva:sidebar-collapsed'),'false');
});

test('menu móvel fecha por Escape, fundo e botão; contém o foco e preserva preferência do desktop',()=>{
  const e=ambienteMenu(true,'true');
  const toggle=e.elements['sidebar-toggle'],close=e.elements['sidebar-close'],backdrop=e.elements['sidebar-backdrop'];
  assert.equal(e.header.inert,true);
  assert.equal(e.workspace.inert,false);
  assert.equal(toggle.getAttribute('aria-expanded'),'false');
  toggle.trigger('click');
  assert.equal(e.header.inert,false);
  assert.equal(e.workspace.inert,true);
  assert.equal(e.doc.activeElement,close);
  assert.equal(e.header.getAttribute('aria-modal'),'true');
  assert.equal(backdrop.hidden,false);
  e.lastLink.focus();
  assert.equal(e.key('Tab'),true);
  assert.equal(e.doc.activeElement,e.link);
  assert.equal(e.key('Tab',true),true);
  assert.equal(e.doc.activeElement,e.lastLink);
  assert.equal(e.key('Escape'),true);
  assert.equal(e.doc.activeElement,toggle);
  assert.equal(e.header.inert,true);
  assert.equal(e.workspace.inert,false);
  assert.equal(e.header.getAttribute('aria-modal'),null);
  toggle.trigger('click');backdrop.trigger('click');
  assert.equal(toggle.getAttribute('aria-expanded'),'false');
  toggle.trigger('click');close.trigger('click');
  assert.equal(toggle.getAttribute('aria-expanded'),'false');
  toggle.trigger('click');e.resize(false);
  assert.equal(e.doc.activeElement,toggle);
  assert.equal(e.header.inert,false);
  assert.equal(e.workspace.inert,false);
  assert.equal(toggle.getAttribute('aria-expanded'),'false');
  assert.equal(e.saved.get('safraviva:sidebar-collapsed'),'true');
  e.resize(true);assert.equal(e.header.inert,true);
  assert.equal(backdrop.hidden,true);
});

test('apresentação de acesso: abre apenas o modo escolhido e volta sem navegar ou manter senha',async()=>{
  function montar(inicial){
    const html=fs.readFileSync(path.join(raiz,'html','login.html'),'utf8');
    const elems=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Elemento(m[1])]));
    const calls=[];let pronta,redirects=0;
    const body={dataset:{auth:inicial}};
    const scope=vm.createContext({document:{body,getElementById:id=>elems.get(id),addEventListener:(e,f)=>{pronta=f;}},
      protegerVolta(){},contaApi:async(endpoint)=>{calls.push(endpoint);throw new Error('Sem sessão');},
      location:{replace(){redirects++;}}});
    vm.runInContext(fs.readFileSync(path.join(raiz,'java','autenticacao.js'),'utf8'),scope);pronta();
    return {el:id=>elems.get(id),body,calls,redirections:()=>redirects};
  }
  const e=montar('welcome'),el=e.el;
  assert.equal(el('auth-welcome').hidden,false);
  assert.equal(el('auth-panel').hidden,true);
  assert.equal(e.body.dataset.auth,'welcome');
  el('auth-form').trigger('submit');
  assert.deepEqual(e.calls,['/api/me']);
  el('login-open').trigger('click');
  assert.equal(el('auth-panel').hidden,false);
  assert.equal(el('auth-welcome').hidden,true);
  assert.equal(el('register-name').hidden,true);
  assert.equal(el('register-confirm').hidden,true);
  assert.equal(el('email').focused,true);
  assert.equal(el('senha').getAttribute('autocomplete'),'current-password');
  el('senha').value='Senha123456';el('mostrar-senha').trigger('click');
  assert.equal(el('senha').type,'text');
  el('auth-back').trigger('click');
  assert.equal(el('auth-panel').hidden,true);
  assert.equal(el('auth-welcome').hidden,false);
  assert.equal(el('senha').value,'');
  assert.equal(el('senha').type,'password');
  assert.equal(el('login-open').focused,true);
  el('register-open').trigger('click');
  assert.equal(e.body.dataset.auth,'register');
  assert.equal(el('register-name').hidden,false);
  assert.equal(el('register-confirm').hidden,false);
  assert.equal(el('nome').disabled,false);
  assert.equal(el('confirmacao').required,true);
  assert.equal(el('senha').minLength,10);
  assert.equal(el('senha').getAttribute('autocomplete'),'new-password');
  assert.equal(el('senha').getAttribute('aria-describedby'),'senha-ajuda');
  el('auth-back').trigger('click');el('login-open').trigger('click');
  assert.equal(el('nome').disabled,true);
  assert.equal(el('confirmacao').required,false);
  assert.equal(el('senha').getAttribute('aria-describedby'),null);
  assert.deepEqual(e.calls,['/api/me']);
  assert.equal(e.redirections(),0);
  const legado=montar('register');
  assert.equal(legado.el('auth-panel').hidden,false);
  assert.equal(legado.el('register-name').hidden,false);
});
