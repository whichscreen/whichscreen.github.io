'use strict';
/* What each cinema membership does to the price of one ticket for the member. Read from the cinemas' own pages on
   24 December 2026 (Picturehouse's 3.00 off is from MoneySavingExpert, September 2026). Leave a scheme out rather than guess.
   deal(x) gets x = {v cinema id, name, w weekday (0 Sunday), h hour, hol bank holiday, std ordinary 2D film, event, tags, base usual price or null, r logged rates}
   and gives {c price if known (0 = included), t short note} or nothing. Rates starting with m come from the daily log. */
const INCLUDED={c:0,t:'Included'},EXTRA={t:'Extra to pay'},off=(b,x)=>b==null?null:Math.max(0,Math.round((b-x)*100)/100),pct=(b,p)=>b==null?null:Math.round(b*(100-p))/100;
const peakDay=x=>x.w===0||x.w===6||x.hol;
const MEMBERSHIPS=[
  {id:'cineworld',n:'Cineworld',on:/^cineworld\.co\.uk-/,tiers:{unlimited:{n:'Unlimited',say:'Ordinary 2D films are included. IMAX, 4DX, ScreenX and cinemas outside your group cost extra.',
    deal:x=>x.event?null:!x.std?EXTRA:x.v.endsWith('leicester-square')?{c:0,t:'If in your group'}:INCLUDED}}},
  {id:'curzon',n:'Curzon',on:/^curzon\.com-/,tiers:{
    under25:{n:'Under 25',say:'Discounted tickets. Curzon does not publish how much.',deal:x=>x.event?null:{t:'Member discount'}},
    classic:{n:'Classic',say:'5 tickets a year, then a discount. Curzon does not publish how much.',deal:x=>x.event?null:{t:'Member discount'}},
    cult:{n:'Cult',say:'Up to 7 free tickets a week.',deal:x=>x.event?null:INCLUDED}}},
  {id:'everyman',n:'Everyman',on:/^everymancinema\.com-/,tiers:{
    everyman:{n:'Everyman',say:'6 tickets a year. A guest comes free on Mondays and Tuesdays.',deal:x=>x.event?null:{t:(x.w===1||x.w===2)&&!x.hol?'Guest free':'Or use 1 of your 6'}},
    everyicon:{n:'Everyicon',say:'24 tickets a year. A guest comes free on Mondays and Tuesdays.',deal:x=>x.event?null:{t:(x.w===1||x.w===2)&&!x.hol?'Guest free':'Or use 1 of your 24'}},
    everywhere:{n:'Everywhere',say:'Every film included, with a free guest. Live events are 25% off.',deal:x=>x.event?{t:'25% off live events'}:INCLUDED}}},
  {id:'odeon',n:'Odeon',on:/^odeon\.co\.uk-/,tiers:{
    extras:{n:'Extras (free)',say:'Cheaper Saver Mondays. The price varies by cinema.',deal:x=>x.w===1&&!x.event?{t:'Saver Monday'}:null},
    extrasplus:{n:'Extras Plus',say:'10% off online, and cheaper Saver Mondays.',deal:x=>x.event?null:{c:pct(x.base,10),t:x.w===1?'Saver Monday':'10% off',from:true}},
    limitless:{n:'Limitless',say:'Films included. Luxe cinemas cost extra, 3D is usually £2 and iSense £4.',
      deal:x=>x.event?null:/luxe/i.test(x.name)?EXTRA:x.std?INCLUDED:x.tags.length&&x.tags.every(t=>!/IMAX|Dolby|4DX|ScreenX/.test(t))&&x.tags.includes('3D')?{c:2,t:'3D upgrade'}:EXTRA},
    limitlessplus:{n:'Limitless Plus',say:'Films included, with Luxe cinemas, 3D and iSense. Some screenings may still cost extra.',
      deal:x=>x.event?null:x.tags.some(t=>/IMAX|Dolby|4DX|ScreenX/.test(t))?{t:'May cost extra'}:INCLUDED}}},
  {id:'picturehouse',n:'Picturehouse',on:/^picturehouses\.com-/,tiers:{
    light:{n:'Light',say:'Monday to Thursday, not Picturehouse Central. One free ticket a month, then £3 off.',deal:x=>x.event||x.hol||x.w===0||x.w>4||x.v.endsWith('-central')?null:{c:off(x.base,3),t:'£3 off',from:true}},
    classic:{n:'Classic',say:'Not Picturehouse Central. One free ticket a month, then £3 off.',deal:x=>x.event||x.v.endsWith('-central')?null:{c:off(x.base,3),t:'£3 off',from:true}},
    westend:{n:'West End',say:'Every Picturehouse. One free ticket a month, then £3 off.',deal:x=>x.event?null:{c:off(x.base,3),t:'£3 off',from:true}}}},
  {id:'actone',n:'ActOne',on:/^actonecinema\.co\.uk$/,tiers:{member:{n:'Annual member',say:'10% off, and no booking fee.',deal:x=>x.std&&x.base!=null&&x.r.fee!=null?{c:pct(x.base-x.r.fee,10),t:'Member'}:null}}},
  {id:'arthouse',n:'ArtHouse Crouch End',on:/^arthousecrouchend\.co\.uk$/,tiers:{member:{n:'Member',say:'25% off standard prices.',deal:x=>x.std&&x.base!=null&&x.r.fee!=null?{c:Math.round((pct(x.base-x.r.fee,25)+x.r.fee)*100)/100,t:'Member'}:null},
    premier:{n:'Executive Premier',say:'Every film included.',deal:x=>x.std?INCLUDED:null}}},
  {id:'bfi',n:'BFI',on:/^bfi\.org\.uk-(imax|southbank)$/,tiers:{member:{n:'Member',say:'Up to £2.50 off at BFI Southbank and BFI IMAX, and no booking fee.',deal:()=>({t:'Up to £2.50 off'})}}},
  {id:'castlehackney',n:'Castle, Hackney',on:/^thecastlecinema\.com$/,tiers:{member:{n:'Member',say:'£6.75 on Mondays, £7 on weekday daytimes, and up to 50% off other tickets.',
    deal:x=>x.event?null:x.std&&x.w===1?{c:6.75,t:'Member'}:x.std&&x.w>1&&x.w<6&&!x.hol&&x.h<17?{c:7,t:'Member'}:{t:'Up to 50% off'}}}},
  {id:'castlesidcup',n:'Castle, Sidcup',on:/^castlesidcup\.com$/,tiers:{member:{n:'Member',say:'Lower prices all week, and no booking fee.',deal:x=>x.std?{c:x.w===1?x.r.mMon:x.w>1&&x.w<6&&x.h<17?x.r.mMatinee:x.r.mPeak,t:'Member'}:null}}},
  {id:'lumiere',n:'Ciné Lumière',on:/^institut-francais\.org\.uk$/,tiers:{member:{n:'Institut français member',say:'Lower prices except Mondays, and no booking fee.',deal:x=>x.std?{c:x.w===1&&!x.hol?x.r.mMon:!peakDay(x)&&x.h<17?x.r.mMatinee:x.r.mPeak,t:'Member'}:null}}},
  {id:'garden',n:'Garden Cinema',on:/^thegardencinema\.co\.uk$/,tiers:{member:{n:'Annual member',say:'£3 off standard tickets for you and a friend, and one free ticket.',deal:x=>x.std?{c:off(x.base,3),t:'Member'}:null}}},
  // Studio screens are not covered by Martini or Student, and the listings do not say which screen a film is in
  {id:'genesis',n:'Genesis',on:/^genesiscinema\.co\.uk$/,tiers:{
    mocha:{n:'Mocha',say:'£1 off, no booking fee, and 4 free tickets a year.',deal:x=>x.std&&x.base!=null?{c:off(x.base,3),t:'Member',from:true}:null}, // 2.00 fee and 1.00 discount
    martini:{n:'Martini',say:'Every film in screens 1 to 3 is included. The studio screens are not.',deal:x=>x.std?{c:0,t:'Screens 1–3'}:null},
    student:{n:'Student (free)',say:'£4 tickets in screens 1 to 3, and no booking fee.',deal:x=>x.std?{c:4,t:'Screens 1–3'}:null}}},
  {id:'ica',n:'ICA',on:/^ica\.art$/,tiers:{member:{n:'Member',say:'50% off tickets.',deal:()=>({t:'50% off'})}}},
  {id:'pcc',n:'Prince Charles',on:/^princecharlescinema\.com$/,tiers:{member:{n:'Annual or lifetime',say:'At least £2.50 off, and cheap weekday matinees.',deal:x=>x.std&&x.r.fee!=null?{c:(peakDay(x)||x.h>=17?x.r.mPeak:x.r.mMatinee)+x.r.fee,t:'Member'}:null}}},
  {id:'rio',n:'Rio, Dalston',on:/^riocinema\.org\.uk$/,tiers:{member:{n:'Member',say:'£3 off, every day.',deal:x=>x.std?{c:x.w===1?x.r.mMon:x.w>1&&x.w<5?x.r.mTueThu:x.r.mFriSun,t:'Member'}:null}}},
];
