'use strict';
/* Guide prices for one adult booking online, read from each cinema's own site on the date below.
   Compulsory booking fees are included. Leave a cinema out rather than guess: the page then says
   its price is not listed. `from: true` means the cheapest seats, as Vue charges by seat.
   w = day of week (0 Sunday), h = hour, hol = bank holiday, s = the showing. */
const PRICES_CHECKED='2026-12-24';
const BANK_HOLIDAYS=new Set(['2026-12-25','2026-12-26','2026-12-28','2027-01-01','2027-03-26','2027-03-29','2027-05-03','2027-05-31','2027-08-30','2027-12-25','2027-12-26','2027-12-27','2027-12-28']);
const flat=p=>()=>p, weekend=(w,hol)=>w===0||w===6||hol;
const PRICES={
  // https://www.myvue.com booking pages, one 19:00-ish showing at each cinema
  ...Object.fromEntries(Object.entries({bromley:9.99,'croydon-purley-way':9.49,dagenham:4.99,eltham:7.49,'finchley-road':7.99,'fulham-broadway':7.49,harrow:8.99,islington:9.99,
    'leicester-square':9.99,'north-finchley':7.49,romford:4.99,westfield:8.49,'westfield-stratford-city':7.49,'wood-green':6.99}).map(([k,p])=>['myvue.com-'+k,{from:true,at:flat(p)}])),
  // https://www.omniplexcinemas.co.uk/cinema/sutton
  'omniplex.co.uk-sutton':{from:true,at:flat(6.95)},
  // https://www.peckhamplex.london/cinema/information (6.99 + 0.60 fee, 3D + 1.00)
  'peckhamplex.london':{at:(w,h,hol,s)=>s.tags.includes('3D')?8.59:7.59,threeD:true},
  // https://princecharlescinema.com/faq/ (non-member, + 0.75 fee)
  'princecharlescinema.com':{at:(w,h,hol)=>weekend(w,hol)||h>=17?15.25:11.75},
  // https://www.genesiscinema.co.uk/pricing (+ 2.00 fee, 3D + 2.50; Studios 4 and 5 cost more)
  'genesiscinema.co.uk':{from:true,threeD:true,at:(w,h,hol,s)=>(w>=1&&w<=3?4.99:w===4?7.75:12)+2+(s.tags.includes('3D')?2.5:0)},
  // https://riocinema.org.uk ticket prices
  'riocinema.org.uk':{at:w=>w===1?8:w>=2&&w<=4?13:15.5},
  // https://actonecinema.co.uk ticket prices (peak hours are not defined there, so weekends are taken as peak; + 0.60 fee)
  'actonecinema.co.uk':{at:(w,h,hol)=>(w===1&&!hol?8:weekend(w,hol)||(w===5&&h>=17)?14:h<17?9.5:11.5)+.6},
  // https://www.arthousecrouchend.co.uk/pricing/ (+ 0.60 fee)
  'arthousecrouchend.co.uk':{at:(w,h,hol)=>(weekend(w,hol)?13:w<=2?8:h<17?9.5:w===5?13:12)+.6},
  // https://castlesidcup.com/info/ (+ 1.00 fee)
  'castlesidcup.com':{at:(w,h)=>(w===1?7:w>=2&&w<=5&&h<17?9.95:11.95)+1},
  // https://forestcinema.co.uk/Pricing (+ 1.50 fee)
  'forestcinema.co.uk':{at:(w,h)=>(w===1?5:(w>=2&&w<=4&&h<17)||(w===0&&h>=17)?6.95:7.95)+1.5},
  // https://www.institut-francais.org.uk/visit-contact-us/ticket-prices/ (+ 1.00 per booking)
  'institut-francais.org.uk':{at:(w,h,hol)=>(w===1&&!hol?10:!weekend(w,hol)&&h<17?11:14)+1},
  // https://www.davidleancinema.org.uk/ticket-prices/
  'davidleancinema.org.uk':{at:flat(10.5)},
  // Booking pages: thegardencinema.co.uk (fee included), thearzner.com, thelexicinema.co.uk (+ 1.00 per booking)
  'thegardencinema.co.uk':{at:flat(15)},
  'thearzner.com':{at:flat(16)},
  'thelexicinema.co.uk':{at:flat(16.5)},
};
