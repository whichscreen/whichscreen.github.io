'use strict';
/* Settings for the whole site, changed from /dev/. Only plain text, switches and prices: nothing here can add code or links.
   The config is meant to be public. firestore.rules is what protects the data. If the settings cannot be reached, the last ones are used. */
const FIREBASE='https://www.gstatic.com/firebasejs/13.5.1/firebase-',FIREBASE_CONFIG={apiKey:'AIzaSyD1FWSXblI9yj6LXB2nk5tepDPlrv9sVqU',authDomain:'which-screen.firebaseapp.com',projectId:'which-screen',appId:'1:733322128098:web:7b38d9cab6eaea7c43ccbb'};
const FIX_WHEN={all:'Any time',wd:'Weekday daytime',we:'Weekday evening',end:'Weekend or bank holiday'};
function cleanSite(o){o=o&&typeof o==='object'?o:{};const str=(x,n)=>typeof x==='string'?x.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g,' ').trim().slice(0,n):'',list=(x,n)=>[...new Set((Array.isArray(x)?x:[]).map(i=>str(i,n)).filter(Boolean))].slice(0,60);
  return{notice:str(o.notice,200),sharing:o.sharing!==false,stubs:o.stubs!==false,sync:o.sync!==false,cinemas:list(o.cinemas,120),films:list(o.films,120),
    fixes:(Array.isArray(o.fixes)?o.fixes:[]).filter(f=>f&&str(f.v,120)&&f.p>=0&&f.p<=100&&Object.hasOwn(FIX_WHEN,f.w)&&/^\d{4}-\d\d-\d\d$/.test(f.to)).slice(0,60).map(f=>({v:str(f.v,120),p:Math.round(f.p*100)/100,w:f.w,to:f.to}))}}
const readSite=s=>{try{return cleanSite(JSON.parse(s))}catch{return cleanSite()}};
