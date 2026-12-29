'use strict';
/* Optional sign-in, so settings follow a person between devices. Nothing from Firebase loads until someone opens the sync screen
   or is already signed in. The config is in site.js. */
let cloudReady,liveCloud=null;
/* {user(), signIn(), signOut(), fresh(), change(fn), share(price), wipe()}. change(fn) gives fn the saved text, or null, and saves what it returns unless that is null. */
let connect=async()=>{
  const[A,U,S]=await Promise.all(['app','auth','firestore-lite'].map(n=>import(FIREBASE+n+'.js')));
  const app=A.initializeApp(FIREBASE_CONFIG),auth=U.getAuth(app),db=S.getFirestore(app),ask=new U.GoogleAuthProvider(),ref=()=>S.doc(db,'users',auth.currentUser.uid);
  ask.setCustomParameters({prompt:'select_account'});await auth.authStateReady(); // ready before the button is, or Safari blocks the sign-in window
  return{user:()=>auth.currentUser,signIn:()=>U.signInWithPopup(auth,ask),signOut:()=>U.signOut(auth),
    fresh:()=>Date.now()-Date.parse(auth.currentUser.metadata.lastSignInTime)<24e4?Promise.resolve():U.reauthenticateWithPopup(auth.currentUser,ask),
    change:fn=>S.runTransaction(db,async t=>{const d=await t.get(ref()),s=fn(d.exists()?d.data().s:null);if(s!=null)t.set(ref(),{s,t:S.serverTimestamp()})}),
    /* Shares one price with everyone. The price has nothing in it about who sent it. The same step moves this account's daily tally on,
       which the database insists on: at most 10 prices a day, one at a time. */
    share:x=>S.runTransaction(db,async t=>{const mine=S.doc(db,'tally',auth.currentUser.uid),was=await t.get(mine),day=d=>d.toISOString().slice(0,10),o=was.exists()?was.data():null,
      n=o&&day(o.t.toDate())===day(new Date())?o.n+1:1,to=S.doc(S.collection(db,'prices'));if(n>10)throw Object.assign(Error('limit'),{code:'daily-limit'});
      t.set(to,{...x,t:S.serverTimestamp()});t.set(mine,{n,id:to.id,t:S.serverTimestamp()})}),
    wipe:async()=>{const mine=S.doc(db,'tally',auth.currentUser.uid);try{if((await S.getDoc(mine)).exists())await S.updateDoc(mine,{id:''})}catch(e){if(!/permission/.test(e.code))throw e}
      await S.deleteDoc(ref());await U.deleteUser(auth.currentUser)}};
};
const cloud=()=>cloudReady||=connect().then(c=>liveCloud=c).catch(e=>{cloudReady=null;throw e});

/* What is synced. Never the location a device finds for itself. Anything malformed is dropped. */
const text=(x,n)=>typeof x==='string'&&x.length>0&&x.length<=n;
const HIDDEN=300,yesNo=x=>typeof x==='boolean'?x:null; // null: saved by a version of the page from before there was this setting
const cleanHidden=l=>!Array.isArray(l)?null:[...new Map(l.filter(x=>typeof x==='string'&&/^[tn][^|]{1,200}\|.{1,80}$/.test(x)).map(x=>[x.slice(0,x.indexOf('|')),x])).values()].slice(-HIDDEN);
function cleanSet(o){
  o=o&&typeof o==='object'?o:{};const list=(x,ok,n)=>(Array.isArray(x)?x:[]).filter(i=>i&&ok(i)).slice(0,n);
  const places=list(o.places,p=>text(p.id,40)&&p.id!=='auto'&&text(p.n,40)&&text(p.p,12)&&Array.isArray(p.g)&&p.g.length===2&&p.g.every(Number.isFinite),20).map(({id,n,p,g})=>({id,n,p,g}));
  const favs=list(o.favs,f=>text(f.v,120)&&text(f.n,200),100).map(({v,n})=>({v,n}));
  return{mode:places.some(p=>p.id===o.mode)?o.mode:'auto',dist:[0,1,3,5,10].includes(o.dist)?o.dist:0,sort:['near','time','price','name'].includes(o.sort)?o.sort:'near',
    cost:o.cost>=5&&o.cost<=30?+o.cost:30,font:text(o.font,20)?o.font:'avenir',approx:o.approx==='sign'?'sign':'ish',size:o.size===true,formats:o.formats===true,tint:+o.tint>=10&&+o.tint<=100?Math.round(+o.tint):100,nolan:o.nolan===true,about:o.about!==false,director:typeof o.director==='boolean'?o.director:o.about!==false,runtime:yesNo(o.runtime),hidden:cleanHidden(o.hidden),hidetop:yesNo(o.hidetop),rows:Array.isArray(o.rows)?[...new Set(list(o.rows,k=>typeof k==='string'&&/^[a-z]{2,10}$/.test(k),12))]:null,skin:/^[a-z]{3,12}$/.test(o.skin)?o.skin:'default',
    accts:Array.isArray(o.accts)?list(o.accts,k=>text(k,30),6):null,motion:typeof o.motion==='boolean'?o.motion:null,places,
    favs,local:favs.some(f=>f.v===o.local)?o.local:'',boxd:cleanBoxd(o.boxd),
    mem:Object.fromEntries(MEMBERSHIPS.filter(m=>o.mem&&typeof o.mem==='object'&&Object.hasOwn(o.mem,m.id)&&text(o.mem[m.id],30)&&Object.hasOwn(m.tiers,o.mem[m.id])).map(m=>[m.id,o.mem[m.id]])),stubs:cleanStubs(o.stubs)}}
/* Ticket stubs, newest first. null means there is no list at all, as in a copy saved by an older version, which is not the same as an empty one */
const stubKey=x=>[x.v,x.d,x.h].join('|');
const cleanStubs=l=>!Array.isArray(l)?null:[...new Map(l.filter(x=>x&&typeof x==='object'&&text(x.v,120)&&/^\d{4}-\d\d-\d\d$/.test(x.d)&&/^\d\d:\d\d$/.test(x.h)).map(x=>[stubKey(x),{v:x.v,n:text(x.n,200)?x.n:x.v,
  f:text(x.f,80)?x.f:'',d:x.d,h:x.h,s:text(x.s,40)?x.s:'',p:x.p>=2&&x.p<=60?+x.p:null,sent:x.sent===true}])).values()].sort((a,b)=>{const p=b.d+b.h+b.v,q=a.d+a.h+a.v;return p<q?-1:p>q?1:0}).slice(0,300);
const pack=o=>JSON.stringify(cleanSet(o)),unpack=s=>{try{return cleanSet(JSON.parse(s))}catch{return cleanSet()}};

/* Joins this device's settings with the saved ones. base is what both had at the last sync: whatever changed here since wins,
   everything else comes from the saved copy. With no base (first time) nothing is lost: lists are added together. */
const hidKey=x=>x.slice(0,x.indexOf('|'));
function join(base,here,saved){
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),one=(b,h,s)=>b===undefined?(s===undefined?h:s):same(h,b)?s:h;
  const maps=(b,h,s)=>{const out={};for(const k of new Set([...Object.keys(s),...Object.keys(h)])){const v=one(b[k],h[k],s[k]);if(v!==undefined)out[k]=v}return out};
  const by=(l,k)=>Object.fromEntries((l||[]).map(x=>['_'+(typeof k==='string'?x[k]:k(x)),x])),b=base||{},out={};
  for(const k of Object.keys(saved))out[k]=k==='favs'?Object.values(maps(by(b.favs,'v'),by(here.favs,'v'),by(saved.favs,'v')))
    :k==='places'?Object.values(maps(by(b.places,'id'),by(here.places,'id'),by(saved.places,'id'))):k==='stubs'?(saved.stubs?Object.values(maps(by(b.stubs,stubKey),by(here.stubs,stubKey),by(saved.stubs,stubKey))):here.stubs)
    :k==='boxd'?(saved.boxd&&(base||saved.boxd.list.length)?one(b.boxd,here.boxd,saved.boxd):here.boxd) // null is a copy saved by an older version
    :k==='hidden'?(saved.hidden?Object.values(maps(by(b.hidden,hidKey),by(here.hidden,hidKey),by(saved.hidden,hidKey))):here.hidden)
    :(k==='runtime'||k==='hidetop')&&saved[k]===null?here[k]
    :k==='mem'?maps(b.mem||{},here.mem,saved.mem):one(b[k],here[k],saved[k]);
  if(!base){ // the same place, added on both devices, becomes one. Two postcodes under one name are both kept
    const seen=[];for(const p of out.places){const twin=seen.find(q=>q.n.toLowerCase()===p.n.toLowerCase());
      if(twin&&twin.p===p.p){if(out.mode===p.id)out.mode=twin.id}else seen.push(twin?{...p,n:(p.n+' '+p.p).slice(0,40)}:p)}
    out.places=seen;if(out.mode==='auto'&&!saved.places.length)out.mode=here.mode}
  return cleanSet(out)}

/* set.sync={uid,base,off}: kept with the settings, so the two can never disagree. off means signed out, with the settings left here. */
const syncing=()=>!!(set.sync&&!set.sync.off);
let syncBusy=null,syncAgain=false,syncTimer=0,syncLast=0,syncSay='',syncBad=false,adopting=false;
function adopt(o){ // put synced settings into use
  if(pack(set)===pack(o)&&set.mode===o.mode){keep();return}
  const was=set.mode;Object.assign(set,o);const p=set.places.find(p=>p.id===set.mode);
  if(p)set.place={g:p.g,n:p.n};else if(was!=='auto'){set.place=null;located=false}
  if(!set.size)pickSize='';
  adopting=true;keep();drawFonts();drawApprox();drawSkin();dress();if($('settings').open){drawSettings();switches();counts()}render();if(typeof drawStubs==='function'&&!stubForm)drawStubs();adopting=false}
function runSync(){
  if(syncBusy){syncAgain=true;return syncBusy}
  clearTimeout(syncTimer);syncTimer=0;
  return syncBusy=(async()=>{try{do{syncAgain=false;await once()}while(syncAgain&&syncing());syncBad=false}
    catch(e){syncBad=true;syncSay=/permission/.test(e.code)?'Not syncing: the database refused the request (permission-denied).':'Not synced yet. It will try again by itself'+(e.code?' ('+e.code+').':'.')}
    finally{syncBusy=null;syncLast=Date.now();drawSync()}})()}
async function once(){
  if(!syncing())return;const c=await cloud();
  if(!syncing())return;const u=c.user();
  if(!u||u.uid!==set.sync.uid){set.sync.off=true;keep();syncSay='You have been signed out here. Your settings are still on this device.';return}
  const base=set.sync.base,sent=pack(set);let got,gone=false;
  await c.change(s=>{gone=s==null&&!!base;if(gone)return null; // deleted from another device: do not put it back
    got=s==null?sent:JSON.stringify(join(base?unpack(base):null,unpack(sent),unpack(s)));return s!=null&&got===pack(unpack(s))?null:got});
  if(!syncing())return;
  if(gone){set.sync=null;keep();await c.signOut();syncSay='Your synced data was deleted, so syncing is off. Your settings are still on this device.';return}
  const now=join(unpack(sent),cleanSet(set),unpack(got));set.sync.base=got;adopt(now);syncSay='';
  if(pack(set)!==got)syncAgain=true}
function syncSoon(){if(adopting||!syncing()||pack(set)===set.sync.base)return;clearTimeout(syncTimer);syncTimer=setTimeout(runSync,1500)}
/* Changes from other devices are fetched on opening the app, coming back to it or opening settings, and every half minute while it is on screen */
const pull=gap=>{if(syncing()&&!document.hidden&&Date.now()-syncLast>gap)runSync()};
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(syncing()&&syncTimer)runSync()}else pull(2e3)});
addEventListener('focus',()=>pull(2e3));addEventListener('pageshow',()=>pull(2e3));setInterval(()=>pull(28e3),3e4);
addEventListener('online',()=>{if(syncing())runSync()});

/* The sync screen */
const WHY={'auth/popup-blocked':'Your browser blocked the Google window. Allow pop-ups for this site, then try again.','auth/network-request-failed':'Google could not be reached. Check your connection and try again.'};
const quit=e=>/popup-closed|cancelled-popup|user-cancelled/.test(e.code)?'':WHY[e.code]||'That did not work. Try again in a moment.';
let sureWipe=false,syncWait=false;
function drawSync(){
  if(!$('syncbox'))return;const on=syncing(),b=(t,c,fn,off)=>el('button',{type:'button',className:c,textContent:t,onclick:fn,disabled:!!off});$('nsync').textContent=on?syncBad?'Not working':'On':'';
  if(!$('p-sync').hidden&&!cloudReady)cloud().then(drawSync,()=>{syncSay='Google sign-in did not load. Check your connection, then open this screen again.';paint(false)});
  const paint=ready=>{const u=ready&&ready.user(),kids=on?[
      el('p',{},'Syncing is on',...(u&&u.email?[' for ',el('b',{textContent:u.email})]:[]),'.'),
      ...(sureWipe?[el('p',{textContent:'Delete your synced settings, ticket stubs and sign-in from Which Screen? This cannot be undone. The settings on this device stay.'}),
        el('div',{className:'btns'},b('Yes, delete','main',doWipe,!ready||syncWait),b('Cancel','plain',()=>{sureWipe=false;drawSync()},syncWait))]
        :[el('div',{className:'btns'},b('Sync now','plain',()=>{syncSay='';runSync();drawSync()},!ready||syncWait||!!syncBusy),b('Sign out','plain',doOut,!ready||syncWait),b('Delete my synced data','link',()=>{sureWipe=true;drawSync()},!ready||syncWait))])]
    :[b(ready?'Sign in with Google':'Getting ready…','main',doIn,!ready||syncWait)];
    $('syncbox').replaceChildren(...kids);$('syncsay').textContent=syncSay||(on?syncBusy||!syncLast?'Syncing…':`Synced at ${fTime.format(syncLast)}: ${plural(set.places.length,'place')}, ${plural(set.favs.length,'favourite')}, ${plural(Object.keys(set.mem).length,'membership')} and ${plural((set.stubs||[]).length,'ticket stub')}.`:'')};
  paint(null);if(cloudReady)cloudReady.then(paint,()=>{})}
async function act(fn){syncWait=true;syncSay='';try{const p=fn();drawSync();await p}catch(e){syncSay=quit(e)}finally{syncWait=false;drawSync()}}
/* the Google window has to open straight from the tap, so nothing may be waited for before it */
const doIn=()=>liveCloud&&act(async()=>{
  const{user}=await liveCloud.signIn(),old=set.sync;
  if(old&&old.uid!==user.uid){
    if(!confirm('This browser has settings from another account. Add them to this one? Choose Cancel to leave them out.')){
      const d=cleanSet();set.sync={uid:user.uid,base:''};adopt(d)}
    else set.sync={uid:user.uid,base:''}}
  else set.sync={uid:user.uid,base:old?old.base:''};
  keep();await runSync();if(pendingMail&&syncing())pane('stubs')}); // go back to the booking that was waiting for this
const doOut=()=>liveCloud&&act(async()=>{await runSync();if(set.sync){set.sync.off=true;keep()}await liveCloud.signOut()});
const doWipe=()=>liveCloud&&act(async()=>{await liveCloud.fresh();const s=set.sync;set.sync=null; // stop syncing first, so nothing is put back
  try{await syncBusy;await liveCloud.wipe();sureWipe=false;keep();syncSay='Deleted. Your settings are still on this device.'}catch(e){set.sync=s;throw e}});
