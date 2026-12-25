'use strict';
/* Guide prices for one adult booking online, compulsory booking fees included.
   The numbers in r come from the daily log (price-log.js, made by log/collect.py). What is here is each
   cinema's own rule for which rate applies when. Leave a cinema out rather than guess.
   from: true means the cheapest seats. w = day of week (0 Sunday), h = hour, hol = bank holiday, s = showing. */
const BANK_HOLIDAYS=new Set(['2026-12-25','2026-12-26','2026-12-28','2027-01-01','2027-03-26','2027-03-29','2027-05-03','2027-05-31','2027-08-30','2027-12-25','2027-12-26','2027-12-27','2027-12-28']);
const flat=p=>()=>p, weekend=(w,hol)=>w===0||w===6||hol;
const PRICES={
  // Seen on 24 December 2026, one evening showing at each. Not logged automatically: Vue's terms do not allow it.
  // Eight showings at Islington on 25 December: the day and time made no difference, but the EPIC room cost more. No price for EPIC rooms or days not checked.
  ...Object.fromEntries(Object.entries({bromley:9.99,'croydon-purley-way':9.49,dagenham:4.99,eltham:7.49,'finchley-road':7.99,'fulham-broadway':7.49,harrow:8.99,islington:9.99,
    'leicester-square':9.99,'north-finchley':7.49,piccadilly:9.99,romford:4.99,westfield:8.49,'westfield-stratford-city':7.49,'wood-green':6.99}).map(([k,p])=>['myvue.com-'+k,{from:true,at:(w,h,hol,s)=>!/^EPIC\b/.test(s.scr||'')?p:k==='leicester-square'?weekend(w,hol)||w===5?NaN:13.99:k!=='islington'||w===5&&!hol?NaN:weekend(w,hol)?14.99:13.99}])),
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
  if(s.odd)return null; // sold at a price of its own, so the usual one would be wrong
  const part=h>=18||h<5?'e':h>=12?'a':'d',format=s.tags.find(t=>/IMAX|4DX|ScreenX|Dolby|3D|70mm/.test(t))||'';
  if(!s.special)for(const day of hol?['h']:[w]){const l=log.like[v];const hit=l&&(l[[day,part,s.scr,format].join('|')]||l[[day,part,'',format].join('|')]);if(hit)return hit[0]}
  if(!standard&&!(rule.threeD&&format==='3D'&&!s.special))return null;
  const c=rule.at&&rule.at(w,h,hol,s,log.rates[v]||{}); return Number.isFinite(c)?Math.round(c*100)/100:null;
}
/* What a cinema usually charges, from checks by hand on 25 December 2026. Shown as approximate.
   At all but one ODEON checked, an ordinary screen cost the same on a Sunday afternoon as on a Tuesday evening (Islington was 27.50 and 12.49, so its prices come from the log).
   ord = ordinary screens, imax and dolby = those formats, rooms = named bigger screens by number (iSense, XL), null where nobody has checked. */
const USUAL=Object.fromEntries(Object.entries({
  acton:{ord:10.99,rooms:{1:15.99}},greenwich:{ord:12.99,imax:18.99},haymarket:{ord:18.49},holloway:{ord:9.99},kingston:{ord:10.99,imax:16.99,rooms:{13:null}},
  'lee-valley':{ord:12.5,rooms:{7:null}},'leicester-square':{ord:17.5,dolby:27.5},orpington:{ord:8.95,rooms:{4:20.95}},putney:{ord:18.49},richmond:{ord:8.95},
  'south-woodford':{ord:7.95},streatham:{ord:7.95},'swiss-cottage':{ord:18.49,imax:24.49},'tottenham-court-road':{ord:14.49},
  uxbridge:{ord:10.99,imax:16.99,rooms:{1:15.99}},'west-end':{ord:19.5,dolby:24.5},wimbledon:{ord:10.99,imax:16.99,rooms:{7:12.99}},
}).map(([k,x])=>['odeon.co.uk-'+k,x]));
USUAL['lumiereromford.com']={ord:7.49}; // the same at four showings: weekday and weekend, afternoon and evening
USUAL['cineworld.co.uk-enfield']={imax:21.99,imaxFrom:18}; // ordinary screens come from the log. IMAX was only checked in the evening
/* How a chain's price moves through the week, worked out from a weekday evening price (p) at the same cinema. From checks by hand on
   25 December 2026: Cineworld at four cinemas, Picturehouse at Ealing with Mondays at Central and the Ritzy, Everyman at Barnet, Curzon at
   Victoria. Shown as approximate, and only where nobody has checked that part of the week. Nobody has checked a Monday at Curzon, or at
   Picturehouse's cheaper cinemas, where the same £6 off is unlikely. */
const CHAINS=[
  [/^cineworld\./,(p,b)=>b==='peak|d'?p-1:b.endsWith('|d')?p-(p>=16?2.5:p>=12.5?2:1.5):p],
  [/^everymancinema\./,(p,b)=>b.startsWith('peak')?p+1.5:b.endsWith('|d')?p-3:p],
  [/^picturehouses\./,(p,b)=>!b.startsWith('mon')?p:p>=16?p-6:null],
  [/^curzon\./,(p,b)=>b==='mid|d'?p-3.45:b==='peak|e'?p+1:b==='peak|d'?p:null],
];
/* Otherwise the latest hand-checked price at that cinema for the same part of the week, shown with ≈. See log/collect.py. */
function aboutPrice(s,date,time,standard){
  if(s.special||s.odd||s.tags.includes('70mm')||/^EPIC\b/.test(s.scr||''))return null; // Vue's big rooms cost more than its others
  const w=new Date(date+'T12:00:00Z').getUTCDay(),h=+time.slice(0,2),e=h>=18||h<5;
  const band=BANK_HOLIDAYS.has(date)||w===0||w===6||(w===5&&e)?'peak':w===1?'mon':'mid';
  const u=USUAL[s.v]||{};if(standard&&u.rooms&&s.scr in u.rooms)return u.rooms[s.scr];
  const seen=standard&&typeof PRICE_LOG!=='undefined'?PRICE_LOG.about?.[s.v]?.[band+(e?'|e':'|d')]?.[0]:null;if(seen!=null)return seen;
  if(standard){if(u.ord!=null)return u.ord;
    const base=typeof PRICE_LOG!=='undefined'?PRICE_LOG.about?.[s.v]?.['mid|e']?.[0]:null,c=base!=null&&CHAINS.find(([on])=>on.test(s.v))?.[1](base,band+(e?'|e':'|d'));
    return c?Math.round(c*100)/100:null}
  const extra=s.tags.filter(t=>/IMAX|4DX|ScreenX|Dolby|Q&A|Premiere|Live score|conversation|Panel|Multi-film|3D/.test(t));
  return extra.length>1?null:extra[0]==='IMAX'&&h>=(u.imaxFrom||0)?u.imax??null:extra[0]==='Dolby Cinema'?u.dolby??null:null;
}
const priceOf=(...x)=>firmPrice(...x)??aboutPrice(...x);
