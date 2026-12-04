import{mountTrainerReports}from'./trainer-reports.mjs?v=3';
import{mountParticipantManagement}from'./participant-management.mjs?v=2';
import{mountMissingReports}from'./missing-reports.mjs?v=1';
import{mountAdminPoints}from'./admin-points.mjs?v=1';
import{mountVisitReports}from'../explorer/visit-reports.mjs?v=1';
import{mountAdminInsights,personTestDetails}from'./admin-insights.mjs?v=8';
import{mountHospitation}from'./hospitation.mjs?v=3';
import{mountContentEditor}from'./content-editor.mjs?v=4';
import{getClient,access,checked}from'./access.mjs';
import{validateState}from'../explorer/persistence.mjs?v=3';
import{migrateRoom}from'../explorer/room-engine.mjs?v=17';
import{roomSVG}from'../explorer/room-art.mjs?v=17';
const root=document.querySelector('#portal'),account=document.querySelector('#account');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=v=>v?new Intl.DateTimeFormat('hu-HU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Budapest'}).format(new Date(v)):'Még nincs aktivitás';
let client,current,cohortId,cohorts=[],mode='login',recovery=false,activeSection='overview',loadTrainerReports;
const report=e=>{let el=root.querySelector('[role=alert]');if(!el){el=document.createElement('p');el.setAttribute('role','alert');el.className='message';root.append(el);}el.textContent=e?.message||String(e);};
const invite=new URL(location.href).searchParams.get('invite')||'';
if(invite)mode='signup';
async function boot(){
 try{
  client=await getClient();
  if(!client){root.innerHTML='<section class="panel auth"><h1>Explorer Kikötő</h1><p>A saját fiókkal működő portál beállítása folyamatban van.</p><p class="muted">A regisztrációt a közös mentés és a hozzáférések ellenőrzése után nyitjuk meg.</p></section>';return;}
  recovery=location.hash.includes('type=recovery');
  current=await access(client);
  if(!current){auth();return;}
  account.innerHTML=`<span>${esc(current.profile.display_name)}</span> <button id="logout">Kilépés</button>`;
  document.querySelector('#logout').onclick=async()=>{checked(await client.auth.signOut());location.assign('./');};
  if(recovery){passwordForm();return;}
  checked(await client.rpc('explorer_touch'));
  if(current.isAdmin)await admin();else await student();
 }catch(e){root.innerHTML='<h1>A portál nem tölthető be</h1><p>A korábbi munkákat nem módosítottuk.</p><button id="reload">Újrapróbálom</button>';document.querySelector('#reload').onclick=()=>location.reload();report(e);}
}
function auth(){
 root.innerHTML=`<section class="panel auth"><h1>Üdv a Kikötőben!</h1><div class="auth-switch"><button data-mode="login" aria-pressed="${mode==='login'}">Belépés</button><button data-mode="signup" aria-pressed="${mode==='signup'}">Regisztráció</button></div><form id="auth-form">${mode==='signup'?'<label class="field">Neved<input name="name" autocomplete="name" maxlength="100" required></label>':''}<label class="field">E-mail-cím<input name="email" type="email" autocomplete="email" required></label><label class="field">Jelszó<input name="password" type="password" minlength="10" autocomplete="${mode==='signup'?'new-password':'current-password'}" required></label>${mode==='signup'&&!invite?'<label class="field">Évfolyam meghívókódja<input name="invite" required placeholder="A tréneredtől kapott meghívó kódja"></label>':''}<button class="primary" type="submit">${mode==='signup'?'Regisztrálok':'Belépek'}</button></form><p class="small muted">${mode==='signup'?'Regisztráció után Máté vagy Adri hagyja jóvá a belépésedet.':'A képzésen használt saját fiókoddal lépj be.'}</p><button class="link" id="forgot">Elfelejtett jelszó</button><p role="alert" class="message"></p></section>`;
 root.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;auth();});
 root.querySelector('#auth-form').onsubmit=async e=>{
  e.preventDefault();const form=e.target,button=form.querySelector('[type=submit]'),f=new FormData(form);button.disabled=true;
  try{
   if(mode==='signup'){
    const code=invite||String(f.get('invite')).trim();
    const matches=checked(await client.rpc('explorer_invitation',{p_code:code}));
    if(!matches.length)throw Error('A meghívó nem található. Kérj új linket a tréneredtől.');
    const {data,error}=await client.auth.signUp({email:String(f.get('email')),password:String(f.get('password')),options:{emailRedirectTo:new URL('./',location.href).href,data:{display_name:String(f.get('name')).trim(),invite_code:code}}});
    if(error)throw error;
    if(data.session){await boot();return;}
    root.innerHTML='<section class="panel auth"><h1>Ellenőrizd a leveleidet</h1><p>A regisztráció folytatásához nyisd meg az e-mailben kapott megerősítő linket. Ha nem érkezik levél, jelezd a trénerednek.</p><button id="back-login">Vissza a belépéshez</button></section>';root.querySelector('#back-login').onclick=()=>{mode='login';auth();};
   }else{
    checked(await client.auth.signInWithPassword({email:String(f.get('email')),password:String(f.get('password'))}));await boot();
   }
  }catch(error){report(error);}finally{button.disabled=false;}
 };
 root.querySelector('#forgot').onclick=()=>resetRequest();
}
function resetRequest(){
 root.innerHTML='<section class="panel auth"><h1>Új jelszó kérése</h1><form id="reset"><label class="field">E-mail-cím<input name="email" type="email" required autocomplete="email"></label><button type="submit" class="primary">Jelszó-visszaállító levél kérése</button></form><button class="link" id="back">Vissza</button><p role="alert" class="message"></p></section>';
 root.querySelector('#back').onclick=auth;
 root.querySelector('#reset').onsubmit=async e=>{e.preventDefault();try{checked(await client.auth.resetPasswordForEmail(new FormData(e.target).get('email'),{redirectTo:new URL('./',location.href).href}));e.target.innerHTML='<p>Ha a címhez tartozik fiók, elküldtük a visszaállításhoz szükséges levelet.</p>';}catch(error){report(error);}};
}
function passwordForm(){root.innerHTML='<section class="panel auth"><h1>Új jelszó</h1><form id="new-password"><label class="field">Új jelszavad<input name="password" type="password" minlength="10" autocomplete="new-password" required></label><button class="primary">Jelszó mentése</button></form><p role="alert" class="message"></p></section>';root.querySelector('#new-password').onsubmit=async e=>{e.preventDefault();try{checked(await client.auth.updateUser({password:new FormData(e.target).get('password')}));location.replace('./');}catch(error){report(error);}};}
async function student(){
 const approved=current.memberships.filter(m=>m.status==='approved');
 if(!approved.length){root.innerHTML='<section class="panel auth"><h1>A jelentkezésed megérkezett</h1><p>Amint Máté vagy Adri jóváhagyja a belépésedet, itt megnyílik a képzés.</p><button id="refresh-approval">Jóváhagyás ellenőrzése</button></section>';root.querySelector('#refresh-approval').onclick=boot;return;}
 const rows=checked(await client.from('explorer_cohorts').select('id,title').in('id',approved.map(m=>m.cohort_id)));
 root.innerHTML=`<h1>Szia, ${esc(current.profile.display_name)}!</h1>${rows.map(c=>`<section class="panel"><h2>${esc(c.title)}</h2><p>A tesztjeid, pontjaid és a tréningtermed a saját fiókodhoz kapcsolódnak.</p><a class="button primary" href="explorer/?cohort=${encodeURIComponent(c.id)}">Belépek a Kikötőbe</a><div id="student-visits-${esc(c.id)}"></div></section>`).join('')}`;
 for(const c of rows)await mountHospitation(root.querySelector('#student-visits-'+c.id),{client,cohortId:c.id,userId:current.user.id});
}
async function admin(){
 document.body.classList.add('admin-shell');
 cohorts=checked(await client.rpc('explorer_admin_cohorts'));
 if(!cohorts.some(c=>c.id===cohortId))cohortId=cohorts[0]?.id;
 root.innerHTML=`<button type="button" id="admin-menu-toggle" aria-expanded="false" aria-controls="admin-navigation">Menü ☰</button><nav id="admin-navigation" class="admin-nav" aria-label="Adminisztráció"><div class="admin-nav-title"><svg class="admin-compass" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><circle cx="24" cy="24" r="16"/><path d="M24 2L27 21 46 24 27 27 24 46 21 27 2 24 21 21Z"/><path d="M12 12L36 36M36 12L12 36" opacity=".6"/></svg>EXPLORER<br>KIKÖTŐ<span class="admin-nav-caption">TRÉNERKÉPZÉSI PORTÁL</span></div><button data-admin-nav="overview">Áttekintés</button><button data-admin-nav="quiz-reports">Riportok</button><button data-admin-nav="days">Képzési napok</button><button data-admin-nav="visits">Hospitálási naptár</button><button data-admin-nav="reports">Hiányzó beszámolók</button><button data-admin-nav="settings">Beállítások és résztvevők</button><button type="button" class="participant-nav" data-participant-view>Résztvevői nézet ↗</button></nav><div class="admin-toolbar"><label>Évfolyam <select id="cohort" aria-label="Évfolyam">${cohorts.map(c=>`<option value="${esc(c.id)}" ${cohortId===c.id?'selected':''}>${esc(c.title)}</option>`).join('')}</select></label><button type="button" id="open-days">Képzési napok</button><button type="button" id="open-visits">Hospitálási naptár</button><button type="button" id="open-settings">Beállítások</button><details class="cohort-tools"><summary>Évfolyamkezelés</summary><button id="new-cohort" type="button">Új évfolyam</button></details></div><div id="admin-detail"></div><p role="alert" class="message"></p>`;
 const iconPaths={'quiz-reports':'<path d="M3 3v18h18M8 16v-5m5 5V7m5 9V4"/>',overview:'<path d="M3 11l9-8 9 8v9h-6v-6H9v6H3z"/>',days:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 10h18"/>',visits:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 10h18M7 14h3M14 14h3M7 18h3"/>',reports:'<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/>',settings:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0112 0v2zM17 8a3 3 0 010 6M19 16a4 4 0 012 4"/>',participant:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>'};
 root.querySelectorAll('[data-admin-nav], [data-participant-view]').forEach(button=>{const key=button.hasAttribute('data-participant-view')?'participant':button.dataset.adminNav;button.insertAdjacentHTML('afterbegin',`<svg class="admin-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[key]||''}</svg>`);});
 root.querySelector('#cohort').onchange=async e=>{cohortId=e.target.value;await showCohort();};
 root.querySelector('#new-cohort').onclick=cohortForm;
 root.querySelector('#open-days').onclick=()=>activateSection('days');root.querySelector('#open-visits').onclick=()=>activateSection('visits');root.querySelector('#open-settings').onclick=()=>activateSection('settings');
 const menu=root.querySelector('#admin-menu-toggle');menu.onclick=()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));root.querySelector('#admin-navigation').classList.toggle('is-open',open);};
 root.querySelector('[data-participant-view]').onclick=()=>{if(!cohortId){alert('Előbb válassz évfolyamot.');return;}location.href='explorer/?cohort='+encodeURIComponent(cohortId);};
 root.querySelectorAll('[data-admin-nav]').forEach(button=>button.onclick=()=>activateSection(button.dataset.adminNav));
 await showCohort();
}
async function activateSection(key){
 activeSection=key;
 root.querySelectorAll('[data-admin-nav]').forEach(b=>{const active=b.dataset.adminNav===key;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 const menu=root.querySelector('#admin-menu-toggle');if(menu){menu.setAttribute('aria-expanded','false');root.querySelector('#admin-navigation').classList.remove('is-open');}
 const container=root.querySelector('#admin-detail');let target=container.querySelector(key==='overview'?'#admin-insights':'[data-admin-section="'+key+'"]');
 if(!target){await showCohort();return;}
 container.querySelectorAll(':scope > [data-admin-section], :scope > #admin-insights').forEach(el=>{el.hidden=el!==target;});
 if(target.tagName==='DETAILS')target.open=true;
 if(key==='quiz-reports'&&!target.dataset.loaded){target.dataset.loaded='true';await loadTrainerReports(target);}
 if(key==='reports'&&!target.dataset.loaded){target.dataset.loaded='true';const host=target.querySelector('[data-reports-host]');host.innerHTML='<div data-missing-host></div><details><summary>Beérkezett beszámolók</summary><div data-received-host></div></details>';mountMissingReports(host.querySelector('[data-missing-host]'),{client,cohortId});const received=host.querySelector('details');received.ontoggle=()=>{if(!received.open||received.dataset.loaded)return;received.dataset.loaded='true';const h=received.querySelector('[data-received-host]');mountVisitReports(h,{client,cohortId,userId:current.user.id,readOnly:!current.memberships.some(m=>m.cohort_id===cohortId&&m.status==='approved')});const form=h.querySelector('#report-form')?.closest('section'),list=h.querySelector('#report-list')?.closest('section');if(form&&list)list.after(form);};}
}
async function showCohort(){
 const container=root.querySelector('#admin-detail');if(!cohortId){container.innerHTML='<p>Hozd létre az első évfolyamot.</p>';return;}
 const cohort=cohorts.find(c=>c.id===cohortId);
 const [mr,sr,ar,vr,adminResult]=await Promise.all([client.from('explorer_memberships').select('*,explorer_profiles(display_name,last_seen_at)').eq('cohort_id',cohortId).order('created_at'),client.from('explorer_learning_states').select('*').eq('cohort_id',cohortId),client.from('explorer_activity').select('*').eq('cohort_id',cohortId).in('kind',['learning','room','points_grant']).order('created_at',{ascending:false}).limit(500),client.rpc('explorer_admin_visit_activity',{p_cohort:cohortId}),client.rpc('explorer_admin_members',{p_cohort:cohortId})]);
 if(cohort.id!==cohortId||!container.isConnected)return;
 const members=checked(mr),states=checked(sr),pending=members.filter(m=>m.status==='pending'),approved=members.filter(m=>m.status==='approved');
 container.innerHTML=`<div id="admin-insights"></div><section data-admin-section="quiz-reports" hidden></section><details class="ai-management" data-admin-section="join"><summary>Meghívás és jóváhagyás${pending.length?` · ${pending.length} jóváhagyásra vár`:``}</summary><section class="panel"><h2>Jelentkezési link</h2><div class="row"><input id="invitation" readonly aria-label="Évfolyam jelentkezési linkje" value="${esc(new URL('?invite='+cohort.invite_code,location.href).href)}"><button id="copy-invite">Másolás</button></div></section>${pending.length?`<section class="panel"><h2>Jóváhagyásra vár · ${pending.length}</h2>${pending.map(m=>`<div class="event row between"><span>${esc(m.explorer_profiles.display_name)}</span><button data-approve="${esc(m.user_id)}" class="primary">Jóváhagyom</button></div>`).join('')}</section>`:''}</details><details class="ai-management" data-admin-section="people"><summary>Résztvevők kezelése</summary><div id="participant-manager"></div></details><details class="ai-management" data-admin-section="reports"><summary>Hiányzó beszámolók</summary><div data-reports-host></div></details><details class="ai-management" data-admin-section="rooms"><summary>Tréningtermek megosztása</summary><section class="panel"><h2>Évfolyamtársak tréningtermei</h2><label><input type="checkbox" id="rooms-sharing" ${cohort.rooms_shared?'checked':''}> A résztvevők láthatják egymás tréningtermét</label><p id="rooms-sharing-status" role="status" aria-live="polite">${cohort.rooms_shared?'A megosztás be van kapcsolva.':'A megosztás ki van kapcsolva.'}</p></section></details><section data-admin-section="visits" aria-label="Hospitálási naptár"><div id="visit-calendar"></div></section><section class="admin-days" data-admin-section="days" aria-label="Képzési napok"><div id="content-editor"></div></section>`;
 const settings=document.createElement('section');settings.dataset.adminSection='settings';settings.innerHTML='<h2>Beállítások és résztvevők</h2><div class="admin-settings-grid"></div>';container.append(settings);
 const grid=settings.querySelector('.admin-settings-grid');
 for(const name of ['join','people','rooms']){const original=container.querySelector('[data-admin-section="'+name+'"]'),section=document.createElement('section'),heading=document.createElement('h3');section.className='admin-settings-card';heading.textContent=original.querySelector(':scope > summary').textContent;section.append(heading);while(original.children.length>1)section.append(original.children[1]);grid.append(section);original.remove();}
 mountParticipantManagement(container.querySelector('#participant-manager'),{client,cohortId:cohort.id,members,currentUserId:current.user.id,onChanged:showCohort,cohorts});
 const roomSharing=container.querySelector('#rooms-sharing');roomSharing.onchange=async()=>{const enabled=roomSharing.checked,status=container.querySelector('#rooms-sharing-status');roomSharing.disabled=true;status.textContent='Mentés…';try{checked(await client.rpc('explorer_set_room_sharing',{p_cohort:cohort.id,p_enabled:enabled}));cohort.rooms_shared=enabled;status.textContent=enabled?'A megosztás be van kapcsolva.':'A megosztás ki van kapcsolva.';}catch(error){roomSharing.checked=!enabled;status.textContent='A beállítást nem sikerült menteni. Próbáld újra.';}finally{roomSharing.disabled=false;}};
 const adminIds=adminResult.error?null:(adminResult.data||[]).filter(x=>x.is_admin).map(x=>x.user_id);
 loadTrainerReports=host=>mountTrainerReports(host,{client,cohort,members,states,adminIds,onPerson:person,onRefresh:showCohort});
 mountAdminInsights(container.querySelector('#admin-insights'),{members,states,catalog:cohort.catalog,events:[...(ar.error?[]:ar.data||[]),...(vr.error?[]:vr.data||[])],eventsError:!!ar.error||!!vr.error,adminIds,onReports:()=>activateSection('quiz-reports'),onPerson:person,onRefresh:showCohort});
 await mountHospitation(container.querySelector('#visit-calendar'),{client,cohortId,isAdmin:true,userId:current.user.id});
 mountContentEditor(container.querySelector('#content-editor'),{client,cohort,userId:current.profile.id,onSaved:async()=>{await admin();}});
 container.querySelector('#copy-invite').onclick=async e=>{try{await navigator.clipboard.writeText(container.querySelector('#invitation').value);e.target.textContent='Másolva';}catch{container.querySelector('#invitation').select();}};
 container.querySelectorAll('[data-membership-user]').forEach(b=>b.onclick=async()=>{const restore=b.dataset.membershipStatus==='approved';if(!confirm(restore?'Visszaállítod a hozzáférést?':'Felfüggeszted a hozzáférést? A mentett munka megmarad.'))return;b.disabled=true;try{checked(await client.rpc('explorer_set_membership_status',{p_user:b.dataset.membershipUser,p_cohort:cohortId,p_status:b.dataset.membershipStatus}));await showCohort();}catch(e){report(e);b.disabled=false;}});
 container.querySelectorAll('[data-approve]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{checked(await client.rpc('explorer_approve',{p_user:b.dataset.approve,p_cohort:cohortId}));await showCohort();}catch(e){report(e);b.disabled=false;}});
 container.querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>person(members.find(m=>m.user_id===b.dataset.person),states.find(s=>s.user_id===b.dataset.person)));
 await activateSection(activeSection);
}
function testSummary(s){const tests=Object.values(s.testing?.tests||{});const rounds=tests.reduce((n,t)=>n+(t.attempts?.length||0),0);const draft=tests.find(t=>t.draft)?.draft;return`${rounds} lezárt kitöltés${draft?`<br><span class="small muted">Folyamatban · ${Object.keys(draft.values||{}).length}/${draft.items.length} válasz</span>`:''}`;}
function roomEvent(event){
 const room=event.detail?.room;if(!room||!Array.isArray(room.items))return 'Tréningterem módosítása';
 try{const state=migrateRoom({items:structuredClone(room.items),roomSettings:room.settings||{},roomName:room.name,spent:0});return `<details><summary>Tréningterem módosítása · korábbi állapot</summary><div class="room-preview" inert>${roomSVG(state)}</div></details>`;}catch{return 'Tréningterem módosítása';}
}
async function person(member,saved){
 const container=root.querySelector('#admin-detail');container.innerHTML=`<button id="back-cohort">← Résztvevők</button><section class="panel"><h2>${esc(member.explorer_profiles.display_name)}</h2><div id="person-state"></div></section><section class="panel"><h2>Aktivitás</h2><div id="person-activity">Betöltés…</div></section>`;
 container.querySelector('#back-cohort').onclick=showCohort;
 const detail=container.querySelector('#person-state');
 if(!saved){detail.textContent='Még nincs mentett munka.';}else{
  try{
   const s=validateState(structuredClone(saved.payload));migrateRoom(s);
   detail.innerHTML=`<div class="stats"><div><span>Megszerzett</span><strong>${s.earned}</strong></div><div><span>Elköltött</span><strong>${s.spent}</strong></div><div><span>Elkölthető</span><strong>${s.earned-s.spent}</strong></div></div>${personTestDetails(s,cohorts.find(c=>c.id===cohortId).catalog)}<h3>${esc(s.roomName)}</h3><div class="room-preview" inert>${roomSVG(s)}</div><details><summary>Esetjegyzetek</summary>${Object.entries(s.caseNotes||{}).map(([name,notes])=>`<h3>${esc(cohorts.find(c=>c.id===cohortId)?.catalog.days.flatMap(d=>(d.cases||[]).map(c=>({key:d.id+'/'+c.id,title:c.title}))).find(c=>c.key===name)?.title||name)}</h3>${Object.values(notes).map(n=>`<p style="white-space:pre-wrap">${esc(n)}</p>`).join('')}`).join('')}</details>`;
  }catch{detail.textContent='Ez a mentés részletes megnyitás előtt ellenőrzést igényel. Az adatokat nem módosítottuk.';}
 }
 try{const events=checked(await client.from('explorer_activity').select('*').eq('cohort_id',cohortId).eq('user_id',member.user_id).order('created_at',{ascending:false}).limit(50));container.querySelector('#person-activity').innerHTML=events.map(e=>`<div class="event"><div class="small muted">${time(e.created_at)}</div>${e.kind==='room'?roomEvent(e):e.kind==='points_grant'?'Külön pontjóváírás · +'+(Number(e.detail?.amount)||0)+' pont'+(e.detail?.reason?' · '+esc(e.detail.reason):''):'Tanulási feladat mentése'}</div>`).join('')||'<p>Még nincs mentett aktivitás.</p>';}catch(error){report(error);}
}
function cohortForm(){
 const container=root.querySelector('#admin-detail');container.innerHTML=`<section class="panel"><h2>Új évfolyam</h2><form id="create-cohort"><label class="field">Évfolyam neve<input name="title" required maxlength="150" placeholder="Explorer 10."></label><label class="field">Melyik évfolyam anyagait vegyük át?<select name="source"><option value="">Üres évfolyam</option>${cohorts.map((c,i)=>`<option value="${esc(c.id)}" ${i===cohorts.length-1?'selected':''}>${esc(c.title)}</option>`).join('')}</select></label><p class="small muted">A teljes tananyag és kérdésbank másolódik. A résztvevők munkája nem. Az új napok zártan indulnak.</p><div class="row"><button class="primary">Évfolyam létrehozása</button><button type="button" id="cancel-cohort">Mégse</button></div></form></section>`;
 container.querySelector('#cancel-cohort').onclick=showCohort;
 container.querySelector('#create-cohort').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),b=e.target.querySelector('[type=submit]')||e.target.querySelector('button');b.disabled=true;try{cohortId=checked(await client.rpc('explorer_create_cohort',{p_title:String(f.get('title')),p_source:f.get('source')||null}));await admin();}catch(error){report(error);b.disabled=false;}};
}
await boot();











