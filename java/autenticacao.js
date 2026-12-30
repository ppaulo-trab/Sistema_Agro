/* Login e cadastro compartilham validação e feedback. */
document.addEventListener('DOMContentLoaded',()=>{
  protegerVolta();
  const $=id=>document.getElementById(id);
  const cadastro=document.body.dataset.auth==='register';
  const senha=$('senha'), mostrar=$('mostrar-senha'), form=$('auth-form'), button=$('auth-submit');
  const msg=$('auth-msg');
  function erro(texto){msg.textContent=texto;msg.hidden=!texto;}
  mostrar.addEventListener('click',()=>{
    const visivel=senha.type==='password';
    senha.type=visivel?'text':'password';
    mostrar.textContent=visivel?'Ocultar':'Mostrar';
    mostrar.setAttribute('aria-pressed',String(visivel));
  });
  let enviando=false;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(enviando)return;
    erro('');
    if(cadastro&&senha.value!==$('confirmacao').value){erro('As senhas não coincidem.');return;}
    const payload={email:$('email').value.trim(),senha:senha.value};
    if(cadastro)payload.nome=$('nome').value.trim();
    button.disabled=true;enviando=true;
    button.textContent=cadastro?'Criando conta…':'Entrando…';
    try{
      await contaApi(cadastro?'/api/auth/register':'/api/auth/login','POST',payload);
      location.replace('/html/fazendas.html');
    }catch(e){
      erro(e.message);button.disabled=false;enviando=false;
      button.textContent=cadastro?'Criar conta':'Entrar';
    }
  });
  // Caso a sessão ainda esteja válida, não pedir novamente a senha.
  contaApi('/api/me').then(()=>{if(!enviando)location.replace('/html/fazendas.html');}).catch(()=>{});
});
