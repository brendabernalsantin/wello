import {icons} from 'lucide';
import * as core from './core.js';
import {renderHabits,registerHabits,toggleHabit} from './modules/habits.js';
import {getHomeHabits,getHomeToday,getHomeUpcoming,getHomeShopping,getHomeChores} from './modules/home.js';
import {renderChores,registerChores,choreRow} from './modules/chores.js';
import {renderCalendar,registerCalendar,deriveEvents,downloadFile,eventColors} from './modules/calendar.js';
import {renderGym,registerGym} from './modules/gym.js';
import {renderPets,registerPets} from './modules/pets.js';
import {renderFoods,registerFoods,openShopping} from './modules/foods.js';
import {renderHouseholds,registerHouseholds} from './modules/households.js';
const ASSETS=window.WELLO_ASSETS||{};
const routes=[['inicio','Inicio','house'],['habitos','Hábitos','leaf'],['mascotas','Mascotas','paw-print'],['alimentos','Alimentos','refrigerator'],['calendario','Calendario','calendar-days'],['gym','Gym','dumbbell']];
const actions=new Map(),changes=new Map();
let namespace=window.WELLO_CONFIG?'cloud:logged-out':'local',state,saveFailed=false,activeModalHandler=null,lastFocus=null;
try{state=core.loadState(localStorage,namespace);}catch(e){state=core.initialState();saveFailed=true;setTimeout(()=>toast('Tu copia guardada necesita revisión. No se sobrescribió. Exporta o importa una copia válida.'),100);}
const view={};
function accessAllowed(){return window.WELLO_CONFIG?.mode!=='production'||Boolean(window.WelloCloud?.isAuthenticated?.());}
function setAccessLocked(locked){
  if(window.WELLO_CONFIG?.mode!=='production')return;
  document.documentElement.dataset.welloAuth=locked?'locked':'ready';
  const app=document.getElementById('app');app.hidden=Boolean(locked);app.inert=Boolean(locked);
  const dialog=document.getElementById('dialog');dialog.inert=Boolean(locked);
  if(locked){
    if(dialog.open)dialog.close();
    activeModalHandler=null;lastFocus=null;
    dialog.innerHTML='';
    const main=document.getElementById('main');if(main)main.innerHTML='';
    document.title='Wello · Inicia sesión';
  }else render();
}

function icon(name,size=20){const key=name.split('-').map(x=>x[0].toUpperCase()+x.slice(1)).join('');const nodes=icons[key]||icons.Circle;const serialize=([tag,attrs,children])=>`<${tag} ${Object.entries(attrs||{}).map(([k,v])=>`${k}="${core.esc(v)}"`).join(' ')}>${(children||[]).map(serialize).join('')}</${tag}>`;return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(nodes[2]||[]).map(serialize).join('')}</svg>`;}
function img(name,cls=''){return ASSETS[name]?`<img src="${ASSETS[name]}" class="${core.esc(cls)}" alt="" draggable="false">`:'';}
function field(label,name,value='',type='text',extra=''){return `<label class="field">${core.esc(label)}<input type="${type}" name="${name}" value="${core.esc(value)}" ${extra}></label>`;}
function select(label,name,options,value){return `<label class="field">${core.esc(label)}<select name="${name}">${options.map(o=>{const v=typeof o==='string'?o:o.value,l=typeof o==='string'?o:o.label;return `<option value="${core.esc(v)}" ${String(v)===String(value)?'selected':''}>${core.esc(l)}</option>`;}).join('')}</select></label>`;}
function btn(label,action,extra='',kind='primary'){return `<button type="button" class="btn ${kind}" data-action="${action}" ${extra}>${label}</button>`;}
function empty(title,text,buttonHtml=''){return `<div class="empty"><span class="empty-icon">${icon('sprout',30)}</span><h3>${core.esc(title)}</h3><p>${core.esc(text)}</p>${buttonHtml}</div>`;}
function toast(text){const element=document.getElementById('toast');element.textContent=text;element.classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>element.classList.remove('visible'),4000);}
function save(){try{if(!accessAllowed())throw Error('Inicia sesión para guardar en Wello.');if(saveFailed)throw Error('Hay una copia dañada pendiente de revisión.');core.saveState(localStorage,state,namespace);const label=document.getElementById('save-status');if(label)label.textContent='Guardado en este dispositivo';window.dispatchEvent(new CustomEvent('wello:changed',{detail:{namespace}}));return true;}catch(e){toast('No se guardó: '+e.message);return false;}}
function cloneState(value){return JSON.parse(JSON.stringify(value));}
function persistRemote(next){
  const previous=cloneState(state);const key=core.storageKey(namespace);const previousRaw=localStorage.getItem(key);
  try{core.validateState(next);core.saveState(localStorage,next,namespace);state=next;saveFailed=false;render();return true;}
  catch(error){try{if(previousRaw===null)localStorage.removeItem(key);else localStorage.setItem(key,previousRaw);}catch{/* el almacenamiento puede estar bloqueado */}state=previous;throw error;}
}
function cloudAccountState(){const api=window.WelloCloud;if(!api)return null;try{const value=typeof api.getState==='function'?api.getState():api.state;return value||null;}catch{return null;}}
function cloudAuthenticated(){const api=window.WelloCloud;if(!api)return false;try{if(typeof api.isAuthenticated==='function'){const result=api.isAuthenticated();return !result||typeof result.then!=='function'?Boolean(result):false;}if(typeof api.auth==='function'){const result=api.auth();return !result||typeof result.then!=='function'?Boolean(result):false;}if(typeof api.auth==='boolean')return api.auth;const account=cloudAccountState();return Boolean(account?.authenticated||account?.status==='signed_in'||account?.status==='authenticated');}catch{return false;}}
function dataCloudPanel(){if(!cloudAuthenticated())return '';const account=cloudAccountState();const email=account?.email||account?.user?.email||'cuenta autenticada';return `<section class="panel households-data-cloud"><span class="large-icon mint">${icon('cloud',32)}</span><h2>Cuenta en línea conectada</h2><p class="muted">${core.esc(email)}. Tus hogares locales siguen en este dispositivo y no se publican automáticamente.</p>${btn('Revisar e importar copia local','data-import-local','','primary')}<p class="small muted">La importación requiere una confirmación aparte. Gym, mood, citas y hábitos personales permanecen personales; una copia local no concede acceso a ningún hogar.</p></section>`;}
function currentRoute(){const route=location.hash.slice(1).split('?')[0];if(route==='invitacion')return'hogares';return [...routes.map(x=>x[0]),'hogares','datos','tareas'].includes(route)?route:'inicio';}
function navigate(route){if(!accessAllowed())return false;if(currentRoute()===route)render();else location.hash=route;}
function modal(title,html,onSubmit,submitLabel='Guardar'){
  if(!accessAllowed())return false;
  const dialog=document.getElementById('dialog');lastFocus=document.activeElement;activeModalHandler=onSubmit;
  dialog.innerHTML=`<form id="modal-form"><div class="modal-heading"><h2 id="modal-title">${core.esc(title)}</h2>${btn(icon('x',22),'modal-close','aria-label="Cerrar"','icon-button')}</div><div class="modal-content">${html}</div><div class="modal-actions">${btn(onSubmit?'Cancelar':'Cerrar','modal-close','','secondary')}${onSubmit?`<button class="btn primary" type="submit">${core.esc(submitLabel)}</button>`:''}</div></form>`;
  if(!dialog.open)dialog.showModal();setTimeout(()=>dialog.querySelector('input,select,textarea,button')?.focus(),30);
}
function closeModal(){document.getElementById('dialog').close();activeModalHandler=null;lastFocus?.focus?.();}
function confirm(message,callback){modal('¿Confirmamos?',`<p>${core.esc(message)}</p>`,(_values,form)=>callback(form),'Sí, continuar');}
const ctx={state:()=>state,home:()=>state.households.find(h=>h.id===state.activeHousehold)||state.households[0],view,today:core.today,id:core.uid,esc:core.esc,prettyDate:d=>d?core.dateObject(d).toLocaleDateString('es-MX',{day:'numeric',month:'short',year:'numeric'}):'Sin fecha',money:n=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(n),img,icon,field,select,btn,empty,save,render,toast,navigate,modal,closeModal,confirm,action:(name,fn)=>actions.set(name,fn),change:(name,fn)=>changes.set(name,fn)};
ctx.readLocalState=()=>{try{return JSON.parse(JSON.stringify(core.loadState(localStorage,'local')));}catch{return JSON.parse(JSON.stringify(core.initialState()));}};
registerGym(ctx);registerChores(ctx);registerHabits(ctx);registerPets(ctx);registerFoods(ctx);registerCalendar(ctx);registerHouseholds(ctx);
function homeEventRow(e,label){return `<button type="button" class="list-row home-event" data-action="home-event" data-id="${core.esc(e.id)}"><span class="upcoming-date" style="background:${eventColors(e).soft}">${label}</span><span><strong>${core.esc(e.title)}</strong><span class="small muted">${core.esc(e.time||'Todo el día')}${e.note?' · '+core.esc(e.note):''}</span></span>${icon('chevron-right',18)}</button>`;}
function dateLabel(date){return `${Number(date.slice(-2))}<small>${core.dateObject(date).toLocaleDateString('es-MX',{month:'short'})}</small>`;}
function homePage(){
  const date=core.today();
  const habits=getHomeHabits(state,date);
  const todayItems=getHomeToday(state,date);
  const upcomingItems=getHomeUpcoming(state,date);
  view.homeEvents=[...todayItems,...upcomingItems];
  const shopping=getHomeShopping(state);
  const chores=getHomeChores(state,date);
  const habitRows=habits.map(h=>{
    const progress=core.habitProgress(h,date);
    return `<div class="compact-habit"><span>${core.esc(h.name)}</span><button type="button" class="daily-check ${progress.done?'done':''}" data-action="home-habit" data-id="${h.id}" aria-label="${h.type==='quantity'?'Registrar cantidad de':'Marcar o desmarcar'} ${core.esc(h.name)}" aria-pressed="${progress.done}">${icon('check',17)}</button></div>`;
  }).join('');
  const emptyHabits=`<div class="home-empty-habit"><span class="small muted">Un hábito chiquito puede cambiar tu día.</span><h3>Tu primer paso empieza aquí.</h3><p>Leer, tomar agua, salir a caminar.<br>Tú eliges qué y cuándo.</p>${btn('Crear un hábito','habit-new','','secondary')}${img('seed')}</div>`;
  const choreRows=chores.map(row=>choreRow(ctx,row,{prefix:row.when==='Mañana'?'Mañana':''})).join('');
  const todayRows=(todayItems.length||chores.length)?todayItems.map(e=>homeEventRow(e,e.when)).join('')+(chores.length?`<div class="home-chores"><div class="row between"><h3>Tareas del hogar</h3>${btn('Ver todas','nav','data-route="tareas"','ghost')}</div>${choreRows}</div>`:''):`<p class="small muted home-today-empty">Nada pendiente para hoy y mañana.</p>`;
  const choresLink=chores.length?'':`<button type="button" class="home-shopping lime" data-action="nav" data-route="tareas"><span class="home-shopping-icon">${icon('list-checks',22)}</span><span><strong>Tareas del hogar</strong><span class="small">${(state.households.find(h=>h.id===state.activeHousehold)?.chores||[]).length?'Nada pendiente hoy ni mañana':'Reparte lo de la casa'}</span></span>${icon('chevron-right',18)}</button>`;
  const shoppingText=!shopping.pending?'Sin pendientes':`${shopping.pending} ${shopping.pending===1?'pendiente':'pendientes'}${shopping.subtotal!=null?' · aprox. '+ctx.money(shopping.subtotal):''}${shopping.unpriced&&shopping.subtotal!=null?` + ${shopping.unpriced} sin precio`:''}`;
  const upcoming=upcomingItems.length?upcomingItems.map(e=>homeEventRow(e,dateLabel(e.date))).join(''):`<div class="calm-space">${icon('calendar-heart',40)}<h3>Espacio para lo que importa.</h3><p>Agrega tus citas y los próximos<br>cuidados de tus mascotas.</p>${btn('Ver mi calendario','nav','data-route="calendario"','ghost')}</div>`;
  return `
    <div class="page-heading home-heading">
      <div><h1>Qué bueno tenerte aquí.</h1><p>Hoy también es un buen día para cuidarte.</p></div>
      <span class="date-badge">${icon('calendar-days',18)}${new Date().toLocaleDateString('es-MX',{day:'numeric',month:'long'})}</span>
    </div>
    <section class="home-today" aria-labelledby="home-today-title">
      <div class="section-head"><h2 id="home-today-title">Hoy</h2></div>
      <div class="home-bottom">
        <section class="panel home-habits">
          <div class="section-head"><h2>Hábitos de hoy</h2></div>
          <div class="home-habits-list">${habitRows||emptyHabits}</div>
          <div class="home-habits-footer">${btn('Ver todos mis hábitos '+icon('arrow-up-right',16),'nav','data-route="habitos"','secondary')}</div>
        </section>
        <div class="home-today-side">
          <section class="panel home-agenda"><div class="section-head"><h2>Hoy y mañana</h2><button class="text-link" data-action="nav" data-route="calendario" aria-label="Abrir calendario">${icon('arrow-up-right',18)}</button></div>${todayRows}</section>
          <button type="button" class="home-shopping aqua" data-action="home-shopping"><span class="home-shopping-icon">${icon('shopping-cart',22)}</span><span><strong>Súper</strong><span class="small">${core.esc(shoppingText)}</span></span>${icon('chevron-right',18)}</button>
          ${choresLink}
        </div>
      </div>
    </section>
    <section class="welcome-card compact">
      <div class="welcome-text"><span class="pill">Tu bienestar, a tu ritmo</span><h2>Un poquito para ti.<br>Un poquito para tu hogar.</h2>${btn('¿Cómo me siento hoy? '+icon('arrow-up-right',17),'mood-open','','dark')}</div>
      <div class="welcome-art">${img('meditation')}</div>
    </section>
    <section class="panel upcoming home-upcoming"><div class="section-head"><h2>Lo que viene</h2><button class="text-link" data-action="nav" data-route="calendario" aria-label="Abrir calendario">${icon('arrow-up-right',18)}</button></div>${upcoming}</section>
    <div class="gentle-note">${icon('heart',16)} A veces cuidarte es hacer menos, pero con más cariño.</div>`;
}
function dataPage(){return `${dataCloudPanel()}<div class="page-heading"><div><span class="eyebrow">TÚ DECIDES QUÉ GUARDAR</span><h1>Mis datos</h1><p>Una copia de lo que has construido, siempre a mano.</p></div></div><div class="note"><span>${icon('shield-check',23)}</span><span>${cloudAuthenticated()?'Este navegador conserva una copia de tu cuenta. Tus registros personales y los hogares compartidos se sincronizan con Supabase; los hogares que aún no compartes permanecen locales. Revisa el estado de sincronización y conserva tus respaldos.':'Guardado local en este navegador. Haz copias con frecuencia. Cambiar de navegador, borrar sus datos o mover el HTML puede cambiar el almacenamiento disponible.'}</span></div><div class="grid-two"><section class="panel"><span class="large-icon lavender">${icon('dumbbell',32)}</span><h2>Mi entrenamiento</h2><p class="muted">Rutinas, cargas por serie y observaciones. Sin mezclarlo con los datos del hogar.</p>${btn('Exportar Gym','data-export','data-type="gym"','secondary')}</section><section class="panel"><span class="large-icon mint">${icon('house',32)}</span><h2>${core.esc(ctx.home().name)}</h2><p class="muted">Mascotas, inventario, súper, compras y hábitos familiares de este hogar.</p>${btn('Exportar hogar','data-export','data-type="home"','secondary')}</section></div><section class="panel"><div class="section-head"><h2>Importar una copia</h2><span class="pill">Sin sobrescribir duplicados</span></div><p class="muted">Elige un archivo JSON y revisa lo que se añadirá antes de confirmar. Las copias anteriores forma-gym-v1 y forma-home-v1 tienen compatibilidad estructural; los formatos originales no estaban disponibles para comprobarla por completo.</p><label class="file-picker">${icon('upload',22)}<span>Seleccionar archivo JSON</span><input type="file" accept="application/json,.json" id="backup-file" aria-label="Importar copia JSON"></label><p class="small muted">Hogar de destino para copias de hogar: <strong>${core.esc(ctx.home().name)}</strong>. Si vas a cambiarlo, hazlo antes de importar.</p></section><section class="panel"><h2>Mis cargas históricas</h2><p class="muted">Las cargas verificadas se entregan en un JSON privado separado. No están precargadas ni incluidas en la app pública. Para incorporarlas a tu espacio personal, selecciona ese archivo arriba y revisa las observaciones.</p><p class="small muted">Cuando la fuente no confirma series o repeticiones, se conservan como observaciones. Los pesos en discos no se convierten en peso total de barra.</p></section><section class="panel"><div class="section-head"><h2>Una copia completa</h2>${btn('Exportar todo Wello','data-export','data-type="all"','secondary')}</div><p class="small muted">Incluye tus registros personales, todos los hogares locales y las notas de mood. Es un archivo privado: no lo subas a un repositorio público.</p></section><section class="panel"><h2>Acceso rápido al súper</h2><p class="muted">Programa tu tarjeta NFC con la URL HTTPS y el fragmento #super?accion=agregar. La tarjeta abre un formulario; nunca crea compras sola.</p><div class="row wrap">${btn('Probar el acceso directo','nfc-test','','secondary')}${btn('Copiar enlace HTTPS','nfc-copy','','ghost')}</div><p class="small muted">El iPhone abre registros URL/NDEF. La web no necesita leer la tarjeta. El hardware físico no se ha probado.</p></section><section class="panel credits"><h2>Acerca de Wello</h2><p class="small muted">Iconos ilustrados aportados por ti de <a href="https://icons8.com" target="_blank" rel="noopener noreferrer">Icons8</a>; caritas recortadas de tu referencia. Ilustraciones 3D de referencia aportadas por ti (IconScout y Healthy Life). Verifica sus licencias antes de una distribución comercial. Iconos de interfaz Lucide (ISC). Wello no ofrece indicaciones médicas: registra la información que tú capturas.</p></section>`;}
function render(){
  if(!accessAllowed()){document.title='Wello · Inicia sesión';return;}
  const route=currentRoute();document.body.dataset.page=route;
  document.querySelectorAll('[data-nav]').forEach(a=>{a.classList.toggle('active',a.dataset.nav===route);a.setAttribute('aria-current',a.dataset.nav===route?'page':'false');});
  const sel=document.getElementById('household-select');sel.innerHTML=state.households.map(h=>`<option value="${core.esc(h.id)}" ${h.id===state.activeHousehold?'selected':''}>${core.esc(h.name)}</option>`).join('')+'<option value="__manage">Mis hogares…</option>';
  const pages={inicio:homePage,habitos:()=>renderHabits(ctx),gym:()=>renderGym(ctx),mascotas:()=>renderPets(ctx),alimentos:()=>renderFoods(ctx),calendario:()=>renderCalendar(ctx),hogares:()=>renderHouseholds(ctx),tareas:()=>renderChores(ctx),datos:dataPage};
  document.getElementById('main').innerHTML=pages[route]();document.title=`Wello · ${routes.find(r=>r[0]===route)?.[1]|| (route==='datos'?'Mis datos':route==='tareas'?'Tareas del hogar':'Mis hogares')}`;
  document.getElementById('top-title').textContent=routes.find(r=>r[0]===route)?.[1]||(route==='datos'?'Mis datos':route==='tareas'?'Tareas del hogar':'Mis hogares');
}
function switchHome(id){if(!state.households.some(h=>h.id===id))return;const previous=state.activeHousehold;state.activeHousehold=id;if(!save()){state.activeHousehold=previous;render();return false;}delete view.petId;delete view.selectedPet;render();toast('Ahora estás en '+ctx.home().name);}
ctx.action('nav',d=>navigate(d.route));ctx.action('modal-close',closeModal);ctx.action('home-habit',d=>toggleHabit(ctx,d.id));
ctx.action('home-shopping',()=>{view.foodTab='shopping';navigate('alimentos');});
ctx.action('home-event',d=>{const e=(view.homeEvents||[]).find(x=>x.id===d.id);if(!e)return;if(e.source==='care'){view.petId=e.sourceId;navigate('mascotas');return;}view.calendarEvents=view.homeEvents;actions.get('calendar-event')?.({id:e.id});});
ctx.action('home-new',()=>modal('Un nuevo hogar',field('Nombre','name','','text','required maxlength="80" placeholder="Casa, departamento, familia…"'),d=>{const name=d.name.trim();if(!name)return false;const h=core.newHome(name);const previous=state.activeHousehold;state.households.push(h);state.activeHousehold=h.id;if(!save()){state.households=state.households.filter(x=>x.id!==h.id);state.activeHousehold=previous;return false;}render();}));
ctx.action('home-switch',d=>switchHome(d.id));ctx.action('home-rename',d=>{const h=state.households.find(x=>x.id===d.id);modal('¿Cómo llamamos a este hogar?',field('Nombre','name',h.name,'text','required maxlength="80"'),v=>{if(!v.name.trim())return false;const previous=h.name;h.name=v.name.trim();if(!save()){h.name=previous;return false;}render();});});
ctx.action('data-export',d=>{let data,format;if(d.type==='gym'){format='wello-gym-v1';data={sessions:state.personal.sessions};}else if(d.type==='home'){format='wello-home-v1';data=ctx.home();}else{format='wello-backup-v3';data=state;}downloadFile(`Wello-${d.type}-${core.today()}.json`,JSON.stringify({format,exportedAt:new Date().toISOString(),data},null,2));toast('Tu copia privada está lista.');});
ctx.action('nfc-test',()=>{location.hash='super?accion=agregar';});
ctx.action('nfc-copy',async()=>{if(location.protocol!=='https:'){toast('Abre la versión HTTPS publicada para copiar un enlace físico.');return;}const url=new URL(location.pathname,location.origin);url.hash='super?accion=agregar';try{await navigator.clipboard.writeText(url.href);toast('Enlace copiado.');}catch{modal('Tu enlace NFC',`<label class="field">Copia este enlace<input readonly value="${core.esc(url.href)}"></label>`);}});
async function reviewImport(file){if(!file)return;if(file.size>10*1024*1024){toast('La copia es demasiado grande (máximo 10 MB).');return;}try{
  const input=JSON.parse(await file.text());const result=core.importBackup(state,input,{targetHomeId:ctx.home().id});
  const historical=input.format==='wello-private-gym-observations-v1';const observations=historical?(input.sessions||[]).flatMap(s=>(s.observations||[]).map(o=>({...o,date:s.date}))):[];
  modal(historical?'Revisar cargas privadas':'Revisar importación',`<p><strong>${result.report.added}</strong> registros nuevos. <strong>${result.report.existing}</strong> ya existentes: se conserva el valor local.</p><p>Los registros de Gym y mood son personales. Las copias de hogar se importan en <strong>${core.esc(ctx.home().name)}</strong>.</p>${observations.map(o=>`<div class="list-row"><span><strong>${core.esc(o.exerciseName||o.exerciseId)}</strong><span class="small muted">${ctx.prettyDate(o.date)} · ${o.weight} kg · ${core.esc(o.reference)}<br>${core.esc(o.note||'')}</span></span></div>`).join('')}${result.report.warnings.map(w=>`<p class="note small">${core.esc(w)}</p>`).join('')}<p class="small muted">La importación no da acceso a hogares en la nube. Repetir el mismo archivo no duplica las sesiones.</p>`,()=>{const previous=state,previousFailure=saveFailed;state=result.state;saveFailed=false;if(!save()){state=previous;saveFailed=previousFailure;return false;}render();toast(`Se añadieron ${result.report.added}; ${result.report.existing} ya existían.`);},'Confirmar importación');
}catch(e){toast('No se importó ni se modificó tu copia: '+e.message);}}
function consumeNFC(){if(location.hash==='#super?accion=agregar'){
  if(window.WELLO_CONFIG&&window.WELLO_CONFIG.mode!=='local'&&!window.WelloCloud?.isAuthenticated?.()){sessionStorage.setItem('wello:nfc-pending','super?accion=agregar');}
  history.replaceState(null,'',location.pathname+location.search+'#alimentos');view.foodTab='shopping';render();if(!window.WELLO_CONFIG||window.WELLO_CONFIG.mode==='local'||window.WelloCloud?.isAuthenticated?.())openShopping(ctx);
}}
document.getElementById('app').innerHTML=`<aside class="sidebar"><a class="brand" href="#inicio" aria-label="Wello Inicio"><span class="brand-mark"><i></i><i></i><i></i><i></i></span><span>wello<span class="brand-period">.</span></span></a><p class="sidebar-tagline">Un poquito mejor, cada día.</p><div class="nav-label">MI ESPACIO</div><nav class="desktop-nav" aria-label="Navegación principal">${routes.map(([route,name,symbol])=>`<a href="#${route}" data-nav="${route}">${icon(symbol,21)}<span>${name}</span><span class="nav-dot"></span></a>`).join('')}</nav><div class="sidebar-bottom"><button data-action="nav" data-route="hogares">${icon('users',20)}Mis hogares</button><button data-action="nav" data-route="datos">${icon('database',20)}Mis datos</button><div class="local-mode"><span></span><div><strong>Tu espacio personal</strong><small id="save-status">Guardado en este dispositivo</small></div></div></div></aside><div class="app-body"><header class="topbar"><span id="top-title">Inicio</span><div class="topbar-right"><label class="home-selector">${icon('house',18)}<select id="household-select" aria-label="Seleccionar hogar"></select></label><button class="profile-button" data-action="nav" data-route="datos" aria-label="Abrir Mis datos">${icon('user-round',21)}</button></div></header><main id="main" tabindex="-1"></main><footer class="desktop-footer"><span>wello · Un espacio para cuidarte.</span><span>Hecho para tu día a día.</span></footer></div><nav class="mobile-nav" aria-label="Navegación principal móvil">${routes.map(([route,name,symbol])=>`<a href="#${route}" data-nav="${route}">${icon(symbol,21)}<span>${name}</span></a>`).join('')}</nav>`;
document.addEventListener('click',async e=>{if(!accessAllowed()){if(e.target.closest('#app,#dialog'))e.preventDefault();return;}const el=e.target.closest('[data-action]');if(!el)return;const handler=actions.get(el.dataset.action);if(handler){e.preventDefault();try{await handler(el.dataset,e,el);}catch(error){toast(error.message||'No se pudo completar la acción.');}}});
document.addEventListener('change',async e=>{if(!accessAllowed())return;if(e.target.id==='household-select'){if(e.target.value==='__manage')navigate('hogares');else switchHome(e.target.value);return;}if(e.target.id==='backup-file'){await reviewImport(e.target.files[0]);e.target.value='';return;}const handler=changes.get(e.target.dataset.change);if(handler)try{await handler(e.target.dataset,e,e.target);}catch(error){toast(error.message);}});
document.getElementById('dialog').addEventListener('submit',async e=>{e.preventDefault();if(!accessAllowed()||!activeModalHandler)return;const fn=activeModalHandler;const form=e.target;const values=Object.fromEntries(new FormData(form));try{const result=await fn(values,form);if(result!==false&&activeModalHandler===fn)closeModal();}catch(error){toast(error.message);}});
document.getElementById('dialog').addEventListener('click',e=>{if(e.target===e.currentTarget)closeModal();});
window.addEventListener('hashchange',()=>{consumeNFC();render();window.scrollTo({top:0});});
window.addEventListener('wello:cloud-updated',()=>{const label=document.getElementById('save-status');const status=cloudAccountState()?.syncStatus;if(label)label.textContent=status==='synced'?'Sincronizado con la cuenta':status==='conflict'?'Requiere revisión':status==='pending'?'Sincronización pendiente':'Guardado en este dispositivo';const refresh=view.refreshHouseholds;if(refresh)Promise.resolve(refresh({silent:true,useCloudRefresh:false})).then(()=>render()).catch(()=>render());else render();});
window.addEventListener('storage',e=>{if(e.key===core.storageKey(namespace)){try{state=core.loadState(localStorage,namespace);render();toast('Se actualizó desde otra pestaña.');}catch{toast('La actualización no pudo validarse.');}}});
window.WelloApp={setAccessLocked,getState:()=>cloneState(state),setState:(s,options={})=>{if(!accessAllowed())throw Error('Inicia sesión para cambiar tus datos.');const next=cloneState(s);core.validateState(next);if(options?.source==='remote')return persistRemote(next);state=next;saveFailed=false;save();render();return true;},switchNamespace:n=>{if(window.WELLO_CONFIG?.mode==='production'&&n==='local')throw Error('La versión publicada requiere iniciar sesión.');if(n===namespace)return cloneState(state);let next;try{next=core.loadState(localStorage,n);}catch{next=core.initialState();}namespace=n;state=next;saveFailed=false;const refreshHouseholds=view.refreshHouseholds;for(const key of Object.keys(view))delete view[key];if(refreshHouseholds)view.refreshHouseholds=refreshHouseholds;closeModal();render();return true;},toast,navigate,openSuper:()=>{if(!accessAllowed())return false;view.foodTab='shopping';navigate('alimentos');openShopping(ctx);},getNamespace:()=>namespace,closeModal,render,readLocalState:()=>ctx.readLocalState()};
setAccessLocked(!accessAllowed());render();consumeNFC();
