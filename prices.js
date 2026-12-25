'use strict';
/* Guide prices for one adult booking online, compulsory booking fees included.
   The numbers in r come from the daily log (price-log.js, made by log/collect.py). What is here is each
   cinema's own rule for which rate applies when. Leave a cinema out rather than guess.
   from: true means the cheapest seats. w = day of week (0 Sunday), h = hour, hol = bank holiday, s = showing. */
const BANK_HOLIDAYS=new Set(['2026-12-25','2026-12-26','2026-12-28','2027-01-01','2027-03-26','2027-03-29','2027-05-03','2027-05-31','2027-08-30','2027-12-25','2027-12-26','2027-12-27','2027-12-28']);
const flat=p=>()=>p, weekend=(w,hol)=>w===0||w===6||hol;
const PRICES={
  // Seen on 24 December 2026, one evening showing at each. Not logged automatically: Vue's terms do not allow it.
  ...Object.fromEntries(Object.entries({bromley:9.99,'croydon-purley-way':9.49,dagenham:4.99,eltham:7.49,'finchley-road':7.99,'fulham-broadway':7.49,harrow:8.99,islington:9.99,
    'leicester-square':9.99,'north-finchley':7.49,romford:4.99,westfield:8.49,'westfield-stratford-city':7.49,'wood-green':6.99}).map(([k,p])=>['myvue.com-'+k,{from:true,at:flat(p)}])),
  // From the daily log. Garden, Arzner, Phoenix and Barbican need no rule: the log has the price of each showing
  'thegardencinema.co.uk':{},'thearzner.com':{},'barbican.org.uk':{},
  'thelexicinema.co.uk':{at:(w,h,hol,s,r)=>{const next=r.peak2027&&dayOf(s.t)>='2027'; // no rate is published for Tuesday to Thursday daytime, or Friday 5 to 6pm
    return(weekend(w,hol)||(w===5&&h>=18)?next?r.peak2027:r.peak:w===1?r.mon:w<=4&&h>=17?r.evening:h<17&&next&&(w===3||w===5)?r.matinee2027:h<17&&w===5?r.friMatinee:NaN)+r.fee}},
  'richmix.org.uk':{at:(w,h,hol,s,r)=>(weekend(w,hol)||h>=17&&w>1?r.peak:w===1?r.mon:r.matinee)+1.5}, // 1.50 fee is in its terms
  'peckhamplex.london':{threeD:true,at:(w,h,hol,s,r)=>r.all+(s.tags.includes('3D')?r.threeD:0)},
  'princecharlescinema.com':{at:(w,h,hol,s,r)=>(weekend(w,hol)||h>=17?r.peak:r.matinee)+r.fee},
  'genesiscinema.co.uk':{from:true,threeD:true,at:(w,h,hol,s,r)=>(w>=1&&w<=3?r.monWed:w===4?r.thu:r.friSun)+2+(s.tags.includes('3D')?r.threeD:0)}, // 2.00 fee is on the booking page
  'riocinema.org.uk':{at:(w,h,hol,s,r)=>w===1?r.mon:w>=2&&w<=4?r.tueThu:r.friSun},
  'actonecinema.co.uk':{at:(w,h,hol,s,r)=>(w===1&&!hol?r.mon:weekend(w,hol)||(w===5&&h>=17)?r.peak:h<17?r.matinee:r.evening)+r.fee}, // peak is not defined there: taken as Friday evening on
  'arthousecrouchend.co.uk':{at:(w,h,hol,s,r)=>(weekend(w,hol)?r.weekend:w<=2?r.monTue:h<17?r.matinee:w===5?r.weekend:r.evening)+r.fee},
  'castlesidcup.com':{at:(w,h,hol,s,r)=>(w===1?r.mon:w>=2&&w<=5&&h<17?r.matinee:r.peak)+1}, // 1.00 fee is on the booking page
  'forestcinema.co.uk':{at:(w,h,hol,s,r)=>(w===1?r.mon:(w>=2&&w<=4&&h<17)||(w===0&&h>=17)?r.offPeak:r.peak)+1.5}, // 1.50 fee is on the booking page
  'institut-francais.org.uk':{at:(w,h,hol,s,r)=>(w===1&&!hol?r.mon:!weekend(w,hol)&&h<17?r.matinee:r.peak)+r.fee},
  'davidleancinema.org.uk':{at:(w,h,hol,s,r)=>r.all},
  'omniplex.co.uk-sutton':{from:true},
};
/* Best firm price we have for a showing: this very showing, then the latest one like it, then the cinema's published rate. */
function firmPrice(s,date,time,standard){
  const log=typeof PRICE_LOG==='undefined'?{exact:{},like:{},rates:{}}:PRICE_LOG,v=s.v,rule=PRICES[v]||{},w=new Date(date+'T12:00:00Z').getUTCDay(),h=+time.slice(0,2),hol=BANK_HOLIDAYS.has(date);
  const exact=log.exact[v]?.[[date,time,s.scr].join('|')]; if(exact!=null)return exact;
  const part=h>=18||h<5?'e':h>=12?'a':'d',format=s.tags.find(t=>/IMAX|4DX|ScreenX|Dolby|3D/.test(t))||'';
  if(!s.special)for(const day of hol?['h']:[w]){const l=log.like[v];const hit=l&&(l[[day,part,s.scr,format].join('|')]||l[[day,part,'',format].join('|')]);if(hit)return hit[0]}
  if(!standard&&!(rule.threeD&&format==='3D'&&!s.special))return null;
  const c=rule.at&&rule.at(w,h,hol,s,log.rates[v]||{}); return Number.isFinite(c)?Math.round(c*100)/100:null;
}
/* The usual price in a cinema's Dolby room, where a regular has told us it. Shown as approximate, on any day.
   Other premium formats and one-off events there still have no price. */
const DOLBY={'odeon.co.uk-west-end':24.5}; // told to us 25 December 2026
/* Otherwise the latest hand-checked price at that cinema for the same part of the week, shown with ≈. See log/collect.py. */
function aboutPrice(s,date,time,standard){
  if(DOLBY[s.v]&&!s.special&&s.tags.includes('Dolby Cinema')&&!s.tags.some(t=>/IMAX|4DX|ScreenX|Q&A|Premiere|Live score|conversation|Panel|Multi-film|3D/.test(t)))return DOLBY[s.v];
  if(!standard||s.special||typeof PRICE_LOG==='undefined')return null;
  const w=new Date(date+'T12:00:00Z').getUTCDay(),h=+time.slice(0,2),e=h>=18||h<5;
  const band=BANK_HOLIDAYS.has(date)||w===0||w===6||(w===5&&e)?'peak':w===1?'mon':'mid';
  return PRICE_LOG.about?.[s.v]?.[band+(e?'|e':'|d')]?.[0]??null;
}
const priceOf=(...x)=>firmPrice(...x)??aboutPrice(...x);
