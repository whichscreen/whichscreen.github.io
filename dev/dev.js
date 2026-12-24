'use strict';
/* The panel. It holds no secrets and is not what keeps people out: firestore.rules refuses every change that does not come from an
   account listed in /admins, signed in with Google within the hour. The sign-in is kept in memory only, so closing the page ends it. */
const $=id=>document.getElementById(id),el=(t,p={},...k)=>{const n=Object.assign(document.createElement(t),p);n.append(...k);return n};
const IDLE=10*6e4,LIMIT=55*6e4;let api=null,live=null,edit=null,logId=null,names={},busy=false,seen=0,since=0;
let connect=async()=>{const[A,U,S]=await Promise.all(['app','auth','firestore-lite'].map(n=>import(FIREBASE+n+'.js')));
  const app=A.initializeApp(FIREBASE_CONFIG,'panel'),auth=U.initializeAuth(app,{persistence:U.inMemoryPersistence,popupRedirectResolver:U.browserPopupRedirectResolver}),db=S.getFirestore(app),ask=new U.GoogleAuthProvider(),conf=S.doc(db,'site','config'),at=d=>d.data().t.toDate();
  ask.setCustomParameters({prompt:'select_account'});await auth.authStateReady();
  return{signIn:async()=>(await U.signInWithPopup(auth,ask)).user.uid,signOut:()=>U.signOut(auth),
    allowed:async uid=>{try{return(await S.getDoc(S.doc(db,'admins',uid))).exists()}catch(e){if(/permission/.test(e.code))return false;throw e}},
    read:async()=>{const d=await S.getDoc(conf);return d.exists()?{s:d.data().s,log:d.data().log}:null},
    save:(s,sharing,from)=>S.runTransaction(db,async t=>{const d=await t.get(conf);if((d.exists()?d.data().log:null)!==from)throw Object.assign(Error('changed'),{code:'changed-elsewhere'});
      const to=S.doc(S.collection(db,'changes'));t.set(to,{s,by:auth.currentUser.uid,t:S.serverTimestamp()});t.set(conf,{s,sharing,log:to.id,t:S.serverTimestamp()});return to.id}),
    changes:async()=>(await S.getDocs(S.query(S.collection(db,'changes'),S.orderBy('t','desc'),S.limit(20)))).docs.map(d=>({s:d.data().s,at:at(d)})),
    prices:async()=>(await S.getDocs(S.query(S.collection(db,'prices'),S.orderBy('t','desc'),S.limit(50)))).docs.map(d=>({...d.data(),id:d.id,at:at(d)})),
    drop:id=>S.deleteDoc(S.doc(db,'prices',id))}};
const say=t=>{$('say').textContent=t},when=d=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(d),cinema=v=>names[v]||v,gbp=p=>'£'+(+p).toFixed(2);
const why=e=>/popup-closed|cancelled-popup/.test(e.code)?'':/popup-blocked/.test(e.code)?'Your browser blocked the Google window. Allow pop-ups for this site, then try again.':/permission/.test(e.code)?'The database refused that. Your sign-in may be over an hour old: sign out, then in again.':e.code==='changed-elsewhere'?'The settings were changed somewhere else. Sign out and in again to load them.':'That did not work ('+(e.code||'no connection')+'). Nothing was changed.';
const button=(t,fn,c='plain')=>el('button',{type:'button',className:c,textContent:t,onclick:fn});
async function run(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;try{await fn()}catch(e){say(why(e))}finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;bar()}}
function door(note=''){live=edit=logId=null;bar();say(note);$('body').replaceChildren(button('Sign in with Google',()=>{const p=api.signIn();run(async()=>enter(await p))},''))} // the Google window opens straight from the tap, or Safari blocks it
async function enter(uid){say('Checking…');
  if(!await api.allowed(uid)){await api.signOut();door('This account cannot use the panel.');$('body').append(el('p',{},'Account ID: ',el('code',{textContent:uid})));return}
  seen=since=Date.now();const d=await api.read();live=d?readSite(d.s):cleanSite();logId=d?d.log:null;edit=cleanSite(live);
  try{const v=(await(await fetch('https://clusterflick.com/datasets/index.json')).json()).venues;names=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,String(x.name)]))}catch{names={}}
  say('Signed in. You will be signed out after 10 minutes without use.');draw();lists()}
async function leave(note){try{await api.signOut()}catch{}door(note)}
const dirty=()=>!!edit&&JSON.stringify(cleanSite(edit))!==JSON.stringify(live);
function bar(){$('bar').hidden=!dirty();$('barsay').textContent='You have unsaved edits.'}
function draw(){
  const list=(items,line,drop)=>el('ul',{},...items.map(i=>el('li',{},el('span',{textContent:line(i)}),button('Remove',()=>{drop(i);draw()})))),field=(label,n,c='')=>el('label',{className:c},label,n);
  const flag=(k,t)=>el('label',{className:'switch'},t,el('input',{type:'checkbox',checked:edit[k],onchange:e=>{edit[k]=e.target.checked;bar()}})),box=(t,hint,...k)=>el('section',{},el('h2',{textContent:t}),el('p',{textContent:hint}),...k);
  const venues=()=>el('select',{},el('option',{value:'',textContent:'Choose a cinema'}),...Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1])).map(([v,n])=>el('option',{value:v,textContent:n})));
  const hide=venues(),film=el('input',{type:'text',maxLength:120}),fv=venues(),fp=el('input',{type:'text',inputMode:'decimal',maxLength:6}),fw=el('select',{},...Object.entries(FIX_WHEN).map(([v,n])=>el('option',{value:v,textContent:n}))),today=new Date().toISOString().slice(0,10),ft=el('input',{type:'date',min:today,value:new Date(Date.now()+30*864e5).toISOString().slice(0,10)});
  const note=el('textarea',{maxLength:200,value:edit.notice,oninput:e=>{edit.notice=e.target.value;bar()}});
  $('body').replaceChildren(button('Sign out',()=>leave('Signed out.')),
    box('Message','Shown at the top of the site until the visitor closes it. Leave it empty for none.',field('Message',note)),
    box('Switches','These take effect for each visitor the next time they open the site.',flag('sharing','People can share prices'),flag('stubs','Ticket stubs'),flag('sync','New sign-ins for syncing')),
    box('Price corrections','Replaces the usual adult price for ordinary showings, until the date you choose.',list(edit.fixes,f=>`${cinema(f.v)}: ${gbp(f.p)}, ${FIX_WHEN[f.w].toLowerCase()}, until ${f.to}`,f=>{edit.fixes=edit.fixes.filter(x=>x!==f)}),
      el('div',{className:'add'},field('Cinema',fv,'wide'),field('Price (£)',fp),field('When',fw),field('Until',ft),button('Add correction',()=>{const p=parseFloat(fp.value.replace('£','').replace(',','.'));if(!fv.value||!(p>=0&&p<=100)||!ft.value||ft.value<today)return say('A correction needs a cinema, a price up to £100 and a date from today on.');
        edit.fixes=[...edit.fixes.filter(x=>!(x.v===fv.value&&x.w===fw.value)),{v:fv.value,p,w:fw.value,to:ft.value}];say('');draw()}))),
    box('Hidden cinemas','Left out of the site for everyone.',list(edit.cinemas,cinema,v=>{edit.cinemas=edit.cinemas.filter(x=>x!==v)}),el('div',{className:'add'},field('Cinema',hide),button('Hide cinema',()=>{if(hide.value){edit.cinemas=[...new Set([...edit.cinemas,hide.value])];draw()}}))),
    box('Hidden films','Type the title as the site shows it.',list(edit.films,t=>t,v=>{edit.films=edit.films.filter(x=>x!==v)}),el('div',{className:'add'},field('Title',film),button('Hide film',()=>{if(film.value.trim()){edit.films=[...new Set([...edit.films,film.value.trim()])];draw()}}))),
    el('section',{id:'shared'}),el('section',{id:'past'}));paint();bar()}
let shared=null,past=null;
function paint(){if(!$('shared'))return;
  $('shared').replaceChildren(el('h2',{textContent:'Prices people shared'}),el('p',{textContent:'The latest 50. Removing one is permanent. It leaves the site at the next daily update.'}),el('ul',{},...(shared||[]).map(p=>el('li',{},el('span',{},`${cinema(p.c)}: ${gbp(p.p)}`,el('small',{textContent:`${p.d} ${p.h}${p.s?' · '+p.s:''}${p.f?' · '+p.f:''} · shared ${when(p.at)}`})),
    button('Remove',()=>{if(confirm(`Remove ${gbp(p.p)} at ${cinema(p.c)} for good?`))run(async()=>{await api.drop(p.id);shared=shared.filter(x=>x!==p);paint();say('Removed.')})})))),...(shared&&!shared.length?[el('p',{textContent:'None yet.'})]:[]));
  $('past').replaceChildren(el('h2',{textContent:'Past changes'}),el('p',{textContent:'Every save is recorded. Putting one back fills in the panel, and you still have to save it.'}),el('ul',{},...(past||[]).map((c,i)=>el('li',{},el('span',{textContent:when(c.at)+(i?'':' (now)')}),...(i?[button('Put back',()=>{edit=readSite(c.s);draw();scrollTo(0,0)})]:[])))),...(past&&!past.length?[el('p',{textContent:'None yet.'})]:[]))}
async function lists(){try{[shared,past]=await Promise.all([api.prices(),api.changes()]);paint()}catch(e){say(why(e))}}
$('save').onclick=()=>run(async()=>{const next=cleanSite(edit);logId=await api.save(JSON.stringify(next),next.sharing,logId);live=next;edit=cleanSite(next);draw();say('Saved. Visitors get it the next time they open the site.');scrollTo(0,0);await lists()});
$('undo').onclick=()=>{edit=cleanSite(live);say('');draw()};
for(const t of['pointerdown','keydown'])addEventListener(t,()=>{seen=Date.now()});
const expire=()=>{if(live&&(Date.now()-seen>IDLE||Date.now()-since>LIMIT))leave('You were signed out to keep the panel safe.')};
setInterval(expire,15e3);document.addEventListener('visibilitychange',expire);addEventListener('beforeunload',e=>{if(dirty())e.preventDefault()});
if(top!==self)$('app').replaceChildren('This page cannot be shown inside another site.'); // so nobody can trick a tap on it
else connect().then(a=>{api=a;door()},()=>say('Google sign-in did not load. Check your connection and reload the page.'));
