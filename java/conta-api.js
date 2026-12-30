/* Comunicação autenticada: cookies HttpOnly são enviados pelo navegador.
   O JavaScript nunca acessa ou guarda a credencial da sessão. */
class ApiError extends Error {
  constructor(message,status) {super(message);this.status=status;}
}
async function contaApi(path, method='GET', body) {
  const options={method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
  if(method!=='GET') options.headers['X-Safra-Request']='1';
  if(body!==undefined) {
    options.headers['Content-Type']='application/json';
    options.body=JSON.stringify(body);
  }
  const response=await fetch(path,options);
  let data;
  try{data=await response.json();}
  catch(_){throw new ApiError('Resposta inválida do servidor.',response.status);}
  if(!response.ok)throw new ApiError(data.error||'Operação não concluída.',response.status);
  return data;
}
async function sairSafra() {
  await contaApi('/api/auth/logout','POST');
  location.replace('/html/login.html');
}
function protegerVolta() {
  // Uma tela guardada no histórico não deve reapresentar dados após sair.
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
}
