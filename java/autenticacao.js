/* A apresentação, o login e o cadastro são estados da mesma interface.
   As sessões e a validação de credenciais continuam no servidor. */
document.addEventListener('DOMContentLoaded',()=>{
  protegerVolta();
  const $=id=>document.getElementById(id);
  const welcome=$('auth-welcome'), panel=$('auth-panel'), nome=$('nome'), email=$('email');
  const senha=$('senha'), confirmacao=$('confirmacao'), mostrar=$('mostrar-senha');
  const form=$('auth-form'), button=$('auth-submit'), back=$('auth-back'), msg=$('auth-msg');
  const abrirLogin=$('login-open'), abrirCadastro=$('register-open');
  const inicial=document.body.dataset.auth==='register'?'register':'welcome';
  let modo='welcome', enviando=false, ultimo=abrirLogin;

  function erro(texto){msg.textContent=texto;msg.hidden=!texto;}
  function revelarSenha(visivel){
    senha.type=visivel?'text':'password';
    mostrar.textContent=visivel?'Ocultar':'Mostrar';
    mostrar.setAttribute('aria-pressed',String(visivel));
  }
  function exibir(novo,gerenciarFoco=true){
    if(enviando)return;
    const cadastro=novo==='register';
    const apresentacao=novo==='welcome';
    modo=novo;
    document.body.dataset.auth=novo;
    welcome.hidden=!apresentacao;
    panel.hidden=apresentacao;

    $('register-name').hidden=!cadastro;
    $('register-confirm').hidden=!cadastro;
    $('senha-ajuda').hidden=!cadastro;
    nome.disabled=confirmacao.disabled=!cadastro;
    nome.required=confirmacao.required=cadastro;
    senha.minLength=cadastro?10:0;
    senha.setAttribute('autocomplete',cadastro?'new-password':'current-password');
    if(cadastro)senha.setAttribute('aria-describedby','senha-ajuda');
    else senha.removeAttribute('aria-describedby');
    senha.placeholder=cadastro?'Crie uma senha':'Sua senha';
    $('auth-title').textContent=cadastro?'Crie sua conta':'Entre na sua conta';
    button.textContent=cadastro?'Criar conta':'Entrar';

    // Não manter senha, confirmação nem mensagens do formulário anterior.
    senha.value='';confirmacao.value='';revelarSenha(false);erro('');
    if(apresentacao){nome.value='';email.value='';}
    if(gerenciarFoco){
      if(apresentacao)ultimo.focus();
      else (cadastro?nome:email).focus();
    }
  }

  abrirLogin.addEventListener('click',()=>{ultimo=abrirLogin;exibir('login');});
  abrirCadastro.addEventListener('click',()=>{ultimo=abrirCadastro;exibir('register');});
  back.addEventListener('click',()=>exibir('welcome'));

  mostrar.addEventListener('click',()=>revelarSenha(senha.type==='password'));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(enviando||modo==='welcome')return;
    const cadastro=modo==='register';
    erro('');
    if(cadastro&&senha.value!==confirmacao.value){erro('As senhas não coincidem.');confirmacao.focus();return;}
    const payload={email:email.value.trim(),senha:senha.value};
    if(cadastro)payload.nome=nome.value.trim();
    button.disabled=true;back.disabled=true;enviando=true;
    form.setAttribute('aria-busy','true');
    button.textContent=cadastro?'Criando conta…':'Entrando…';
    try{
      await contaApi(cadastro?'/api/auth/register':'/api/auth/login','POST',payload);
      location.replace('/html/fazendas.html');
    }catch(e){
      erro(e.message);
      button.disabled=false;back.disabled=false;enviando=false;
      form.setAttribute('aria-busy','false');
      button.textContent=cadastro?'Criar conta':'Entrar';
    }
  });

  // Acesso direto ao endereço antigo de registro mantém compatibilidade.
  exibir(inicial,false);
  // Uma sessão válida continua encaminhando o usuário para suas propriedades.
  contaApi('/api/me').then(()=>{if(!enviando)location.replace('/html/fazendas.html');}).catch(()=>{});
});
