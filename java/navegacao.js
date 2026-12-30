/* Menu lateral responsivo. Somente a preferência visual é salva no navegador. */
document.addEventListener('DOMContentLoaded',()=>{
  const shell=document.getElementById('app-shell');
  if(!shell||!window.matchMedia)return;
  const sidebar=document.getElementById('header');
  const workspace=document.getElementById('workspace');
  const toggle=document.getElementById('sidebar-toggle');
  const close=document.getElementById('sidebar-close');
  const backdrop=document.getElementById('sidebar-backdrop');
  const mobile=window.matchMedia('(max-width: 740px)');
  const key='safraviva:sidebar-collapsed';
  let collapsed=false, drawerOpen=false;
  try{collapsed=localStorage.getItem(key)==='true';}catch(_){}
  function render(){
    const isMobile=mobile.matches;
    const expanded=isMobile?drawerOpen:!collapsed;
    shell.classList.toggle('sidebar-collapsed',!isMobile&&collapsed);
    shell.classList.toggle('sidebar-open',isMobile&&drawerOpen);
    document.body.classList.toggle('sidebar-drawer-open',isMobile&&drawerOpen);
    toggle.setAttribute('aria-expanded',String(expanded));
    const label=isMobile?(drawerOpen?'Fechar menu lateral':'Abrir menu lateral'):(collapsed?'Expandir menu lateral':'Recolher menu lateral');
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
    close.hidden=!isMobile;
    backdrop.hidden=!(isMobile&&drawerOpen);
    sidebar.inert=isMobile&&!drawerOpen;
    workspace.inert=isMobile&&drawerOpen;
    if(isMobile&&drawerOpen){
      sidebar.setAttribute('role','dialog');
      sidebar.setAttribute('aria-modal','true');
      sidebar.setAttribute('aria-label','Menu de navegação');
    }else{
      sidebar.removeAttribute('role');
      sidebar.removeAttribute('aria-modal');
      sidebar.removeAttribute('aria-label');
    }
  }
  function setDrawer(open,restoreFocus=true){
    drawerOpen=open;
    render();
    if(open)close.focus();
    else if(restoreFocus)toggle.focus();
  }
  toggle.hidden=false;
  shell.classList.add('sidebar-ready');
  render();
  toggle.addEventListener('click',()=>{
    if(mobile.matches){setDrawer(!drawerOpen);return;}
    collapsed=!collapsed;
    try{localStorage.setItem(key,String(collapsed));}catch(_){}
    render();
  });
  close.addEventListener('click',()=>setDrawer(false));
  backdrop.addEventListener('click',()=>setDrawer(false));
  sidebar.addEventListener('click',event=>{
    if(mobile.matches&&drawerOpen&&event.target.closest('a[href]'))setDrawer(false,false);
  });
  document.addEventListener('keydown',event=>{
    if(!mobile.matches||!drawerOpen)return;
    if(event.key==='Escape'){event.preventDefault();setDrawer(false);return;}
    if(event.key!=='Tab')return;
    const links=[...sidebar.querySelectorAll('a[href],button:not([hidden])')];
    if(!links.length)return;
    const first=links[0],last=links[links.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  function resize(){
    const focusWasInside=sidebar.contains(document.activeElement);
    const closeHadFocus=document.activeElement===close;
    drawerOpen=false;
    render();
    if((mobile.matches&&focusWasInside)||(!mobile.matches&&closeHadFocus))toggle.focus();
  }
  if(mobile.addEventListener)mobile.addEventListener('change',resize);
  else mobile.addListener(resize);
});
