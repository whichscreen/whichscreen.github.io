'use strict';
/* Ticket stubs: bookings a person keeps, and prices they choose to share. Stubs are part of the settings, so they sync for someone signed in.
   A booking email is read here and never leaves the device. Both need a sign-in and a booking email. Sharing sends
   the cinema, date, time, screen, format and price of one full-price adult ticket. An email on someone's own device can always be faked,
   so firestore.rules also limits how many prices one account can share. log/collect.py checks shared prices and adds them to the log. */
let stubForm=null,stubNote='',pendingMail='';
const setStubs=l=>{set.stubs=cleanStubs(l);keep()},addStub=x=>setStubs([...(set.stubs||[]),x]); // the same showing again replaces the first
set.stubs=cleanStubs(set.stubs);
try{const old=localStorage.getItem('stubs');if(old){setStubs([...(cleanStubs(JSON.parse(old))||[]),...(set.stubs||[])]);localStorage.removeItem('stubs')}}catch{} // they used to be kept on their own
const stubPrice=x=>{const n=Math.round(parseFloat(String(x).replace(/[£\s]/g,'').replace(',','.'))*100)/100;return n>=2&&n<=60?n:null};

/* ---- Reading an email ---- */
function mailText(raw){ // the readable part of a saved .eml, or the text as it is
  if(!/^[\w-]+:.*$/m.test(raw.slice(0,400))||!/^(content-type|mime-version|received|return-path):/im.test(raw.slice(0,20000)))return raw;
  const split=s=>{const m=/\r?\n\r?\n/.exec(s);return m?[s.slice(0,m.index).replace(/\r?\n[ \t]+/g,' '),s.slice(m.index+m[0].length)]:[s,'']},found=[];
  const bytes=(s,cs)=>{try{return new TextDecoder(cs).decode(Uint8Array.from(s,c=>c.charCodeAt(0)&255))}catch{return s}};
  const walk=(s,deep)=>{const[h,b]=split(s),type=(/^content-type:\s*([^;\s]+)/im.exec(h)||[,'text/plain'])[1].toLowerCase(),edge=/boundary="?([^";\r\n]+)"?/i.exec(h),enc=(/^content-transfer-encoding:\s*(\S+)/im.exec(h)||[,''])[1].toLowerCase(),cs=(/charset="?([\w-]+)/i.exec(h)||[,'utf-8'])[1];
    if(type.startsWith('multipart/')&&edge&&deep<6)return b.split('--'+edge[1]).slice(1,-1).forEach(p=>walk(p.replace(/^\r?\n/,''),deep+1));
    if(!type.startsWith('text/'))return;let t=b;
    if(enc==='base64')try{t=bytes(atob(b.replace(/[^A-Za-z0-9+/=]/g,'')),cs)}catch{}
    if(enc==='quoted-printable')t=bytes(b.replace(/=\r?\n/g,'').replace(/=([0-9A-F]{2})/gi,(_,x)=>String.fromCharCode(parseInt(x,16))),cs);
    found.push([type,type==='text/html'?new DOMParser().parseFromString(t.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi,' ').replace(/<(br|\/p|\/div|\/td|\/tr|\/h\d|\/li)\b[^>]*>/gi,'$&\n'),'text/html').body.textContent:t])};
  walk(raw,0);const[h]=split(raw),get=k=>(new RegExp('^'+k+':\\s*(.*)$','im').exec(h)||[,''])[1];
  const subject=get('subject').replace(/=\?([\w-]+)\?([qb])\?(.*?)\?=\s*/gi,(_,cs,q,s)=>{try{return bytes(q.toLowerCase()==='b'?atob(s):s.replace(/_/g,' ').replace(/=([0-9A-F]{2})/gi,(_,x)=>String.fromCharCode(parseInt(x,16))),cs)}catch{return''}});
  return'Subject: '+subject+'\nX-Sent: '+get('date')+'\n'+(found.find(f=>f[0]==='text/plain'&&f[1].trim().length>80)||found.sort((a,b)=>b[1].length-a[1].length)[0]||[,''])[1]}
const MONTHS='jan feb mar apr may jun jul aug sep oct nov dec'.split(' '),pad=n=>String(n).padStart(2,'0');
function readMail(raw){ // {v,f,d,h,s,p,many}: whatever could be found. The person checks it before anything is kept
  let all=mailText(String(raw).slice(0,3e6)).replace(/[\u00ad\u034f\u200b-\u200f\u2060\ufeff]/g,'').replace(/[ \t\u00a0]+/g,' '),printed='';
  // a printed email also says when it was sent and when it was printed. Neither is the showing
  all=all.replace(/^ ?\d{1,2}[/.]\d{1,2}[/.]\d{2,4},? \d{1,2}:\d\d(?: ?[ap]m)?[^\n]*mail[^\n]*$/gim,'');
  const stamp='(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,? )?(?:\\d{1,2} [a-z]{3,9}|[a-z]{3,9} \\d{1,2}),? 20\\d\\d,? (?:at )?\\d{1,2}:\\d\\d(?: ?[ap]m)?',
    sentAt=new RegExp('()('+stamp+')(?=[^£]{0,160}?\\bTo: ?\\S)','i').exec(all)||new RegExp('(\\bTo: ?\\S+@\\S+\\s{1,4})('+stamp+')','i').exec(all);
  if(sentAt){printed=sentAt[2].replace(/^[a-z]+,? (?=\d)/i,'').replace(' at ',' ').replace(/(\d)([ap]m)/i,'$1 $2');all=all.slice(0,sentAt.index+sentAt[1].length)+' '+all.slice(sentAt.index+sentAt[0].length)}
  const sent=/^X-Sent: (.*)$/m.exec(all),when=Date.parse(sent?sent[1]:printed)||Date.now();
  const text=all.replace(/^X-Sent: .*$/m,'').replace(/https?:\/\/\S+/g,' '),low=' '+norm(text)+' ',plain=/^(luxe|cinemas?|the|london|and)$/,bare=' '+low.split(' ').filter(w=>w&&!plain.test(w)).join(' ')+' ',out={v:'',f:'',d:'',h:'',s:'',p:'',many:false};
  // the cinema: its name without the words every cinema has, along with its chain
  const lines=new Set(text.split('\n').map(l=>norm(l).split(' ').filter(w=>w&&!plain.test(w)).join(' '))); // a line that is only the name beats a name inside an address
  let best=0;const chains=/^(odeon|vue|cineworld|curzon|everyman|picturehouse|omniplex|electric)$/;
  for(const[k,x]of Object.entries(V)){const w=norm(x.n).split(' ').filter(Boolean),chain=w.find(y=>chains.test(y))||(/^picturehouses/.test(k)?'picturehouse':''),own=w.filter(y=>!chains.test(y)&&!plain.test(y)).join(' ');
    if(chain&&!low.includes(chain)||!own||own.length<4&&!chain)continue;const parts=bare.split(' '+own+' ').slice(0,-1),hits=parts.reduce((n,p)=>n+(low.includes((/ \d{1,3}[a-z]?$/.exec(p)||['?'])[0]+' '+own+' ')?.2:1),0); // after a house number it is a street, not the cinema
    if(!hits)continue;
    const score=hits*10+own.length/4+(chain?6:0)+(x.k==='Cinema'?2:0)+(chain&&(bare.includes(' '+chain+' '+own+' ')||bare.includes(' '+own+' '+chain+' '))?60:0)+(lines.has(own)||chain&&(lines.has(chain+' '+own)||lines.has(own+' '+chain))?60:0);if(score>best){best=score;out.v=k}}
  // the date that sits closest to a time
  const times=[...text.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*([ap]\.?m\b)?/gi)].filter(m=>!/£\s?$/.test(text.slice(Math.max(0,m.index-2),m.index))&&(m[0].includes(':')||m[3])).map(m=>{let h=+m[1];if(m[3]){h%=12;if(/p/i.test(m[3]))h+=12}return{at:m.index,h:pad(h)+':'+m[2]}});
  for(const m of text.matchAll(/\b([1-9]|1[0-2])\s*([ap]m)\b/gi))if(!/[:.]\d?$/.test(text.slice(0,m.index)))times.push({at:m.index,h:pad(+m[1]%12+(/p/i.test(m[2])?12:0))+':00'});
  const dates=[],mon='(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*',put=(at,y,m,d)=>{if(m<1||m>12||d<1||d>31)return;
    if(!y){const Y=new Date(when).getFullYear();y=[Y-1,Y,Y+1].sort((a,b)=>Math.abs(Date.UTC(a,m-1,d)-when-6e8)-Math.abs(Date.UTC(b,m-1,d)-when-6e8))[0]}dates.push({at,d:(y<100?2000+y:y)+'-'+pad(m)+'-'+pad(d)})};
  for(const m of text.matchAll(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? '+mon+',?(?: (20\\d\\d))?','gi')))put(m.index,+m[3]||0,MONTHS.indexOf(m[2].toLowerCase())+1,+m[1]);
  for(const m of text.matchAll(new RegExp('\\b'+mon+' (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:\\d),?(?: (20\\d\\d))?','gi')))put(m.index,+m[3]||0,MONTHS.indexOf(m[1].toLowerCase())+1,+m[2]);
  for(const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)\b/g))put(m.index,+m[3],+m[2],+m[1]);
  for(const m of text.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g))put(m.index,+m[1],+m[2],+m[3]);
  let gap=1e9;for(const d of dates)for(const t of times){const g=Math.abs(t.at-d.at);if(g<gap){gap=g;out.d=d.d;out.h=t.h}}
  if(!out.d&&dates[0])out.d=dates[0].d;
  const scr=/\b(?:screen|auditorium)\s*:?\s*(?:screen\s*)?(\d{1,2}|[A-Z][\w ]{0,18}?)(?=\s*(?:\n|,|\||$|area|seats?|row|date|time))/i.exec(text);if(scr&&(/^\d/.test(scr[1])||scr[0].includes(':')))out.s=scr[1].trim();
  // the film: one from the listings, or what the subject says
  let len=0;for(const f of films.values()){const n=norm(f.title);if(n.length>len&&n.length>2&&n!=='london'&&!(out.v&&norm(V[out.v].n+' '+V[out.v].a).includes(n))&&low.includes(' '+n+' ')){len=n.length;out.f=f.title}}
  const rated=/^[^\w\n]*(.{2,80}?)\s*[-–(]\s*(?:U|PG|12A?|15|18|TBC)\)?\s*$/m.exec(text);
  const sub=rated||/ticket(?:s)?\s+(?:for|to)\s+(.+?)\s+at\s/i.exec(text);if(len>=5&&sub&&norm(sub[1]).endsWith(norm(out.f)));else if(sub&&/[a-z]{2}/i.test(sub[1]))out.f=sub[1].trim().slice(0,80);else if(len<5)out.f='';
  // the price: a line for an adult ticket, or the total when there is only one ticket
  const adult=/\b(?:adult|standard|full price)\b[^£\n]{0,40}£\s?(\d+(?:\.\d\d)?)/i.exec(text),seats=/seats?\s*:?\s*([A-Z]{1,2}\s?\d{1,2}(?:\s*,\s*[A-Z]{1,2}\s?\d{1,2})*)/i.exec(text),qty=[...text.matchAll(/\b(\d{1,2})\s*x\s/gi)].reduce((a,m)=>a+ +m[1],0),
    n=seats?seats[1].split(',').length:qty,total=/total[^£]{0,30}£\s?(\d+(?:\.\d\d)?)/i.exec(text);
  out.many=n>1;if(adult&&n<=1)out.p=adult[1];else if(n===1&&total)out.p=total[1];
  out.total=total?+total[1]:null;out.count=n;out.k=(/\b(IMAX|4DX|ScreenX|Dolby|3D)\b/i.exec(text)||[''])[0];
  out.booking=/\b(booking|booked|order|tickets?|e-ticket)\b/i.test(text)&&!!(seats||scr||/£\s?\d/.test(text));return out}

/* ---- Printed emails: a PDF saved from a Print button. The reader (Mozilla's PDF.js, about 500 KB) is only fetched for the first PDF,
   and only runs if it is exactly the version checked here. The PDF itself stays on the device. ---- */
let pdfReader=null;
const PDFJS='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/',PDF_SUMS={'pdf.min.mjs':'sha384-z/XbAtvhBXJoK+yvYimnFuTCF6/2wTCDSIFD09/HtIfwFtvDKOMdAe5Z3wOChkmW','pdf.worker.min.mjs':'sha384-vbNBYP03jHFPlgtK4qSXtazEmGfmpTWlSsfq9OiU20MroW/Q9TbaEXiM7PpeWg+6'};
function loadPdf(){return pdfReader||(pdfReader=(async()=>{const get=async f=>{const r=await fetch(PDFJS+f,{integrity:PDF_SUMS[f],referrerPolicy:'no-referrer'});if(!r.ok)throw Error('pdf reader');return URL.createObjectURL(new Blob([await r.arrayBuffer()],{type:'text/javascript'}))};
  const[a,b]=await Promise.all([get('pdf.min.mjs'),get('pdf.worker.min.mjs')]),m=await import(a);m.GlobalWorkerOptions.workerSrc=b;return m})().catch(e=>{pdfReader=null;throw e}))}
async function pdfText(bytes){const m=await loadPdf(),task=m.getDocument({data:bytes,isEvalSupported:false,disableFontFace:true,useSystemFonts:false,verbosity:0});
  try{const doc=await task.promise;let out='';for(let i=1;i<=Math.min(doc.numPages,8);i++){let y=null;for(const t of(await(await doc.getPage(i)).getTextContent()).items){if(y!=null&&Math.abs(t.transform[5]-y)>3&&!out.endsWith('\n'))out+='\n';y=t.transform[5];out+=t.str+(t.hasEOL?'\n':'')}out+='\n'}return out}finally{task.destroy()}}
async function readFile(f){
  if(f.size>15e6)return void(stubNote='That file is too big to be a booking email.',drawStubs());
  const u=new Uint8Array(await f.arrayBuffer());
  if(String.fromCharCode(...u.subarray(0,1024)).includes('%PDF-')){stubNote='Reading the PDF…';drawStubs();let t='';
    try{t=await pdfText(u)}catch(e){stubNote=e.name==='PasswordException'?'That PDF has a password, so it cannot be read.':/InvalidPDF/.test(e.name)?'That PDF is damaged and cannot be read.':'The PDF could not be read. Check your connection and try again, or paste the email.';return drawStubs()}
    if(t.trim().length<20){stubNote='That PDF is a picture with no text in it. Try pasting the email instead.';return drawStubs()}return gotMail(t)}
  if(!/\.(eml|txt)$/i.test(f.name)&&!/^(text\/|message\/)/.test(f.type)){stubNote='Choose a PDF or a saved email.';return drawStubs()}
  let t='';for(let i=0;i<u.length;i+=32768)t+=String.fromCharCode(...u.subarray(i,i+32768)); // one character for each byte, as the email parts name their own alphabets
  gotMail(/\.eml$/i.test(f.name)?t:new TextDecoder().decode(u))}
const showStubs=()=>{if(!SITE.stubs)return toast('Ticket stubs are off for now.');if($('settings').open)pane('stubs');else openSettings('stubs')};
const listingsIn=async()=>{for(let i=0;i<100&&(loading||!films.size);i++)await new Promise(r=>setTimeout(r,150))}; // cinema and film names come from the listings
/* The share shortcut on an iPhone opens this page with the email after #stub=. That part of an address is never sent to a website,
   and it is cleared straight away. It only fills in the form: nothing is saved or shared until the person says so. */
async function fromLink(){if(!location.hash.startsWith('#stub='))return;let t=location.hash.slice(6);history.replaceState(null,'',location.pathname);
  try{t=decodeURIComponent(t.replace(/\+/g,'%20'))}catch{t=''}showStubs();stubNote='Reading your booking…';drawStubs();await listingsIn();if(!$('p-stubs').hidden)gotMail(t)}

/* ---- Sharing ---- */
async function sharePrice(x){const c=await cloud();if(!c.user())throw Object.assign(Error('signed out'),{code:'signed-out'});await c.share({c:x.v,d:x.d,h:x.h,s:(x.s||'').trim().slice(0,30),f:x.k||'',p:x.p})}
/* Why a form cannot be shared, or nothing if it can. The booking has to be as the email had it, and the price has to fit its total */
function whyNot(x){const m=x.mail,p=stubPrice(x.p),old=(set.stubs||[]).find(y=>stubKey(y)===stubKey(x));
  if(!SITE.sharing)return'Sharing is paused for now.';if(x.type!=='adult')return'Only full-price adult tickets are shared.';if(old&&old.sent)return'You have already shared the price of this one.';
  if(!m.v||!m.d||!m.h||m.v!==x.v||m.d!==x.d||m.h!==x.h)return'The cinema, date and time have to come from the email to be shared.';
  if(p!=null&&m.total&&String(m.p)!==String(x.p)&&(p>m.total+.005||m.count&&p<m.total/m.count-.005))return'That price does not fit the total in the email, so it can be kept but not shared.';return''}
const shareFail=e=>/permission/.test(e.code)?'The price could not be shared (permission-denied).':e.code==='daily-limit'?'You have shared 10 prices today, which is the most for one day.':e.code==='signed-out'?'Sign in again to share it.':'The price could not be shared. Check your connection and try again.';

/* ---- The stubs screen ---- */
function openStub(x,note){stubForm={type:'adult',...x,mail:{...x}};stubNote=note||'';drawStubs();$('p-stubs').querySelector('#sb-v')?.scrollIntoView({block:'nearest'})}
function gotMail(raw){if(!raw.trim())return void(stubNote='There was no text to read. Copy the whole email first.',drawStubs());
  if(!syncing()){pendingMail=raw;stubNote='Sign in and your booking will be added.';return drawStubs()}
  const x=readMail(raw),missing=[['v','cinema'],['d','date'],['h','time']].filter(([k])=>!x[k]).map(k=>k[1]);
  if(!x.booking||missing.length>1){stubForm=null;stubNote='That does not look like a cinema booking email. Copy the whole email, from top to bottom.';return drawStubs()}
  openStub(x,(missing.length?'The '+missing[0]+' was not found, so please fill it in.':'Check this is right.')+(x.p?'':x.many?' The email has more than one ticket, so please add the full price of one.':' Please add the price of one ticket.'))}
async function pasteMail(){let t='';try{t=await navigator.clipboard.readText()}catch{stubNote='Your browser did not allow that. Hold down in the box below and choose Paste.';stubForm=null;drawStubs();$('sb-paste').hidden=false;return $('sb-paste').focus()}gotMail(t)}
async function saveStub(share){const x=stubForm,p=stubPrice(x.p);stubNote='';if(!syncing())return drawStubs();
  if(!x.v||!/^\d{4}-\d\d-\d\d$/.test(x.d)||!/^\d\d:\d\d$/.test(x.h))stubNote='A stub needs the cinema, date and time.';else if(String(x.p).trim()&&p==null||share&&p==null)stubNote='Enter the price of one ticket, between £2 and £60.';else if(share)stubNote=whyNot(x);
  if(stubNote)return drawStubs();
  let sent=!!(set.stubs||[]).find(y=>stubKey(y)===stubKey(x))?.sent,bad='';if(share){for(const n of $('stubform').querySelectorAll('button'))n.disabled=true;try{await sharePrice({...x,p});sent=true}catch(e){bad=shareFail(e)}}
  addStub({v:x.v,n:V[x.v]?.n||x.v,f:x.f.trim().slice(0,80),d:x.d,h:x.h,s:x.s.trim().slice(0,30),p,sent});stubForm=null;stubNote=bad?'Saved. '+bad:share?'Saved, and the price is shared. Thank you.':'Saved.';drawStubs();counts()}
function drawStubs(){ // fields stay in place while they are used: only what is around them changes
  if($('p-stubs').hidden)return;const b=(t,c,fn)=>el('button',{type:'button',className:c,textContent:t,onclick:fn}),on=syncing();if(on&&pendingMail){const m=pendingMail;pendingMail='';return gotMail(m)}if(!on)stubForm=null;const x=stubForm;$('stubsay').textContent=stubNote;
  if(!on)$('stubform').replaceChildren(el('div',{className:'btns'},b('Sign in to add stubs','main',()=>pane('sync',true))));
  else if(!x)$('stubform').replaceChildren(el('div',{className:'btns'},b('Paste a booking email','main',pasteMail),b('Open a PDF or email file','plain',()=>$('sb-file').click())));
  else{const field=(k,label,props,wide)=>{const i=el('input',{id:'sb-'+k,value:x[k],...props,oninput:()=>{x[k]=i.value;buttons()}});return el('div',{className:wide?'wide':''},el('label',{className:'lab',htmlFor:i.id,textContent:label}),i)};
    const pick=(k,label,opts)=>{const s=el('select',{id:'sb-'+k,onchange:()=>{x[k]=s.value;buttons()}},...opts);s.value=x[k];return el('div',{className:'wide'},el('label',{className:'lab',htmlFor:s.id,textContent:label}),s)};
    const opt=([v,n])=>el('option',{value:v,textContent:n}),names=Object.entries(V).filter(([k,v])=>v.k==='Cinema'||k===x.v||isFav(k)).map(([k,v])=>[k,v.n]).sort((a,c)=>a[1].localeCompare(c[1])),fav=names.filter(n=>isFav(n[0]));
    const row=el('div',{className:'btns wide'}),why=el('p',{className:'hint wide'}),buttons=()=>{why.textContent=whyNot(x);row.replaceChildren(...(!why.textContent?[b('Save and share the price','main',()=>saveStub(true)),b('Just save it','plain',()=>saveStub(false))]:[b('Save','main',()=>saveStub(false))]),b('Cancel','link',()=>{stubForm=null;stubNote='';drawStubs()}))};buttons();
    $('stubform').replaceChildren(el('div',{className:'stubgrid'},pick('v','Cinema',[opt(['','Choose a cinema']),...(fav.length?[el('optgroup',{label:'Favourites'},...fav.map(opt))]:[]),el('optgroup',{label:'All cinemas'},...names.filter(n=>!isFav(n[0])).map(opt))]),
      field('f','Film',{type:'text',maxLength:80,autocomplete:'off'},true),field('d','Date',{type:'date'}),field('h','Time',{type:'time'}),field('s','Screen',{type:'text',maxLength:30,autocomplete:'off'}),field('p','One ticket (£)',{type:'text',inputMode:'decimal',maxLength:7,autocomplete:'off',placeholder:'14.50'}),
      pick('type','Ticket',[opt(['adult','Full-price adult']),opt(['other','Member, concession or offer'])]),why,row))}
  $('stubshare').textContent='Sharing sends only the cinema, date, time, screen, format and price. It is public and cannot be taken back. Your name and email are not included. To stop spam, one account can share 10 prices a day.';
  $('stubwhere').textContent=syncing()?'Your stubs sync with your account, so they are on every device you sign in on.':'';
  $('stublist').replaceChildren(...(set.stubs||[]).map(y=>el('li',{className:'keep'},el('div',{},el('b',{textContent:y.f||'Film not given'}),el('span',{textContent:y.n}),el('small',{textContent:[say(y.d,{weekday:'short',day:'numeric',month:'short',year:'numeric'}),y.h,y.s&&(/^\d+$/.test(y.s)?'Screen '+y.s:y.s)].filter(Boolean).join(' · ')})),
    el('div',{className:'end'},...(y.p!=null?[el('b',{textContent:'£'+(+y.p).toFixed(2)})]:[]),cross('Remove '+(y.f||y.n),()=>{setStubs(set.stubs.filter(z=>stubKey(z)!==stubKey(y)));stubNote='Removed.';drawStubs();counts()})))))}
$('sb-file').onchange=async e=>{const f=e.target.files[0];if(f)await readFile(f);e.target.value=''};
addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault()});
addEventListener('drop',async e=>{const f=e.dataTransfer.files[0];if(!f)return;e.preventDefault();if(/\.(zip|csv)$/i.test(f.name)){if($('settings').open)pane('boxd');else openSettings('boxd');return readBoxd(f)}showStubs();stubNote='Reading the file…';drawStubs();await listingsIn();readFile(f)});
$('sb-paste').oninput=e=>{const t=e.target.value;if(t.length>40){e.target.value='';e.target.hidden=true;gotMail(t)}};
$('p-stubs').onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('input'))e.preventDefault()};
addEventListener('hashchange',fromLink);fromLink();
