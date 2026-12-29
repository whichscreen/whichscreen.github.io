/* Your Letterboxd: a watchlist from the ZIP people can export from Letterboxd. Everything is read on the device. Only the watchlist's
   titles and years are kept, as '1999|Title', newest first, in set.boxd={at,list}. null means never loaded, an empty list means removed. */
const BOXD_MAX=3000,BOXD_CHARS=90000; // it syncs inside one small document, so it cannot be endless
function cleanBoxd(o){
  if(!o||typeof o!=='object'||!Array.isArray(o.list))return null;
  const list=[];let n=0;for(const x of new Set(o.list)){if(typeof x!=='string'||!/^(\d{4})?\|./.test(x)||x.length>160)continue;n+=x.length+3;if(list.length>=BOXD_MAX||n>BOXD_CHARS)break;list.push(x)}
  return{at:/^\d{4}-\d\d-\d\d$/.test(o.at)?o.at:'',list}}
const boxdOn=()=>!!(set.boxd&&set.boxd.list.length);

/* ---------- Reading the export ---------- */
const oops=t=>Object.assign(Error(t),{plain:t});
async function unzipped(file){ // finds watchlist.csv in the ZIP and unpacks that file only
  const bytes=async(a,b)=>new DataView(await file.slice(a,b).arrayBuffer()),from=Math.max(0,file.size-65557),tail=await bytes(from,file.size);
  let e=tail.byteLength-22;while(e>=0&&tail.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw oops('That ZIP could not be read. Try downloading it from Letterboxd again.');
  const size=tail.getUint32(e+12,true),at=tail.getUint32(e+16,true),dir=await bytes(at,at+size);let hit=null;
  for(let i=0;i+46<=dir.byteLength&&dir.getUint32(i,true)===0x02014b50;){
    const nl=dir.getUint16(i+28,true),name=new TextDecoder().decode(new Uint8Array(dir.buffer,i+46,Math.min(nl,dir.byteLength-i-46)));
    // Letterboxd also keeps deleted films in folders of their own, so the least nested one is the real one
    if(/(^|\/)watchlist\.csv$/i.test(name)&&!/(^|\/)(deleted|orphaned|__MACOSX)\//i.test(name)&&(!hit||name.length<hit.name.length))
      hit={name,how:dir.getUint16(i+10,true),locked:dir.getUint16(i+8,true)&1,len:dir.getUint32(i+20,true),at:dir.getUint32(i+42,true)};
    i+=46+nl+dir.getUint16(i+30,true)+dir.getUint16(i+32,true)}
  if(!hit)throw oops('There is no watchlist in that ZIP. Choose the one Letterboxd gives you when you export your data.');
  if(hit.locked||![0,8].includes(hit.how))throw oops('That ZIP is packed in a way this page cannot open. Unzip it, then choose watchlist.csv.');
  const head=await bytes(hit.at,hit.at+30),start=hit.at+30+head.getUint16(26,true)+head.getUint16(28,true),body=file.slice(start,start+hit.len);
  if(!hit.how)return body.text();
  let open;try{open=new DecompressionStream('deflate-raw')}catch{throw oops('This browser cannot open ZIPs. Unzip it, then choose watchlist.csv.')}
  const r=body.stream().pipeThrough(open).getReader(),parts=[];let n=0;
  for(;;){const{done,value}=await r.read();if(done)break;n+=value.length;if(n>8e6){r.cancel();throw oops('That watchlist is too big to read.')}parts.push(value)}
  return new Blob(parts).text()}
function csv(t){ // quoted cells can hold commas, quotes and new lines
  const rows=[];let row=[],cell='',q=false;t=t.replace(/^\uFEFF/,'');
  for(let i=0;i<t.length;i++){const c=t[i];
    if(q){if(c!=='"')cell+=c;else if(t[i+1]==='"'){cell+='"';i++}else q=false}
    else if(c==='"')q=true;else if(c===','){row.push(cell);cell=''}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell=''}else cell+=c}
  if(cell||row.length){row.push(cell);rows.push(row)}
  return rows}
function watchlist(t){
  const rows=csv(t),head=(rows[0]||[]).map(x=>x.trim().toLowerCase()),n=head.indexOf('name'),y=head.indexOf('year'),d=head.indexOf('date');
  if(n<0||y<0)throw oops('That is not a Letterboxd watchlist. Choose the ZIP from Letterboxd, or the watchlist.csv inside it.');
  if(head.includes('rating')||head.includes('watched date'))throw oops('That is a different list from Letterboxd. Choose the ZIP, or the watchlist.csv inside it.');
  const out=rows.slice(1).filter(r=>(r[n]||'').trim()).map((r,i)=>({i,d:d<0?'':r[d]||'',x:(/^\d{4}$/.test((r[y]||'').trim())?r[y].trim():'')+'|'+r[n].replace(/\s+/g,' ').trim().slice(0,150)}));
  if(!out.length)throw oops('That watchlist is empty.');
  return out.sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:b.i-a.i).map(o=>o.x)}

/* ---------- Finding those films in the listings ---------- */
let boxdFor=null,boxdBy=new Map();
const boxdKey=t=>norm(t).replace(/^(the|an?) (?=.)/,'');
function boxdNames(f){ // every way a cinema has written the title: whole, without extras such as "+ Q&A", and without a season's name in front
  if(f.boxd)return f.boxd;const whole=new Set(),cut=new Set(),late=new Set();
  for(const t of f.votes.keys()){whole.add(boxdKey(t));const s=t.replace(/\s+(?:\+|[-–|]|with\b|w\/)\s.*$/i,'').replace(/\s*[(\[].*$/,'');cut.add(boxdKey(s));const c=s.indexOf(': ');if(c>0)late.add(boxdKey(s.slice(c+2)))}
  return f.boxd={whole,cut,late}}
function onBoxd(f){ // the entry in the list that this film is, or ''
  if(boxdFor!==set.boxd){boxdFor=set.boxd;boxdBy=new Map();for(const x of set.boxd?.list||[]){const k=boxdKey(x.slice(x.indexOf('|')+1));if(k)boxdBy.has(k)?boxdBy.get(k).push(x):boxdBy.set(k,[x])}}
  const year=yearOf(f),names=boxdNames(f),find=(keys,ok)=>{for(const k of keys){const x=(boxdBy.get(k)||[]).filter(ok).sort((a,b)=>Math.abs(a.slice(0,4)-year)-Math.abs(b.slice(0,4)-year))[0];if(x)return x}return''};
  const off=(x,n)=>year&&x[0]!=='|'&&Math.abs(x.slice(0,4)-year)<=n; // festivals and cinemas can differ by a year
  // With no year on one side, the title has to be the only one of its name in the list
  return find(names.whole,x=>off(x,1)||(!year||x[0]==='|')&&boxdBy.get(boxdKey(x.slice(x.indexOf('|')+1))).length===1)||find(names.cut,x=>off(x,1))||find(names.late,x=>off(x,0))}
const boxdFilms=list=>!boxdOn()?[]:list.filter(x=>onBoxd(x.f)).sort((a,b)=>(day||a.first===b.first?0:a.first<b.first?-1:1)||a.n-b.n||a.f.title.localeCompare(b.f.title));
function boxdNone(){ // what the row says when nothing on the list is showing
  return el('section',{className:'row'},el('h2',{textContent:HOMEROWS.boxd}),el('p',{className:'nothing',textContent:`Nothing on your watchlist is showing in London ${day?'on '+longDay(day):'at the moment'}.`}))}

/* ---------- Settings ---------- */
let boxdSay='',boxdSure=false;
function drawBoxd(){
  const on=boxdOn(),n=on?set.boxd.list.length:0,out=[];
  if(on){
    const here=new Set();for(const f of films.values())if(daysFor(f).size){const x=onBoxd(f);if(x)here.add(x)}
    out.push(el('p',{className:'boxdsum'},el('b',{textContent:loading?plural(n,'film'):`${here.size} of ${plural(n,'film')}`}),loading?' on your watchlist.':` on your watchlist ${here.size===1?'is':'are'} on in London.`,
      ...(set.boxd.at?[el('small',{textContent:'Loaded '+say(set.boxd.at,{day:'numeric',month:'long',year:'numeric'})+'. Load a new ZIP to bring it up to date.'})]:[])));
    if(!loading&&here.size<n){const ul=el('ul',{className:'boxdmiss'}),d=el('details',{className:'how',ontoggle:()=>{if(d.open&&!ul.firstChild)ul.append(...set.boxd.list.filter(x=>!here.has(x)).map(x=>el('li',{textContent:x.slice(x.indexOf('|')+1)+(x[0]==='|'?'':` (${x.slice(0,4)})`)})))}},
      el('summary',{textContent:`Not on at the moment (${n-here.size})`}),ul);out.push(d)}
  }
  const btn=(t,c,fn)=>el('button',{type:'button',className:c,textContent:t,onclick:fn}),pick=()=>document.getElementById('bx-file').click();
  if(!boxdSure)out.push(el('div',{className:'btns'},el('a',{className:'plain out',href:'https://letterboxd.com/settings/data/',target:'_blank',rel:'noopener noreferrer',textContent:'Export watchlist ↗'})));
  out.push(el('div',{className:'btns'},...(boxdSure?[el('span',{textContent:'Remove your watchlist from Which Screen?'}),btn('Remove','main',()=>{boxdSure=false;set.boxd={at:'',list:[]};keep();boxdSay='Removed.';drawBoxd();counts();render()}),btn('Cancel','plain',()=>{boxdSure=false;drawBoxd()})]
    :[btn(on?'Load a new ZIP':'Choose your ZIP',on?'plain':'main',pick),...(on?[btn('Remove','link',()=>{boxdSure=true;boxdSay='';drawBoxd()})]:[])])));
  document.getElementById('boxdbox').replaceChildren(...out);document.getElementById('boxdsay').textContent=boxdSay}
async function readBoxd(file){
  boxdSure=false;boxdSay='Reading your watchlist…';drawBoxd();
  try{
    const zip=new Uint8Array(await file.slice(0,2).arrayBuffer()),isZip=zip[0]===0x50&&zip[1]===0x4b;
    if(!isZip&&file.size>8e6)throw oops('That is not a Letterboxd export. Choose the ZIP from Letterboxd.');
    const all=watchlist(isZip?await unzipped(file):await file.text()),count=new Set(all).size;
    set.boxd=cleanBoxd({at:today(),list:all});keep();const left=count-set.boxd.list.length;
    boxdSay='Your watchlist is on the front page.'+(left>0?` It is a long one, so the oldest ${plural(left,'film')} were left out.`:'');render()}
  catch(e){boxdSay=e.plain||'That file could not be read. Try downloading it from Letterboxd again.'}
  drawBoxd();counts()}
document.getElementById('bx-file').onchange=async e=>{const f=e.target.files[0];if(f)await readBoxd(f);e.target.value=''};
