'use strict';
/* Screen widths in metres, as a guide. From the May 2024 archived copy of Wikipedia's "List of premium large format cinema
   screens in the UK" (CC BY-SA 4.0), and only where a size can be tied to one particular screen in the listings.
   {cinema: {screen name in the listings, or a format where the screen is not named: width}}. Leave a screen out rather than guess.
   Do not copy sizes from cinemavanguard.com without their permission: their members measured them. */
const SCREENS={
  'bfi.org.uk-imax':{'BFI IMAX':25.9},
  'bfi.org.uk-southbank':{1:9.2,3:8.2},
  'cineworld.co.uk-enfield':{IMAX:17.2},
  'cineworld.co.uk-leicester-square':{IMAX:26.5},
  'odeon.co.uk-greenwich':{9:15.2},
  'odeon.co.uk-kingston':{2:15.2},
  'odeon.co.uk-leicester-square':{1:13.4},
  'odeon.co.uk-swiss-cottage':{1:17.6},
  'odeon.co.uk-uxbridge':{2:15.2},
  'odeon.co.uk-west-end':{1:13.3},
  'odeon.co.uk-wimbledon':{4:15.2},
  'picturehouses.com-central':{1:13.9},
  'sciencemuseum.org.uk':{'IMAX: The Ronson Theatre':24.3},
};
/* gives the width, 'EPIC' for Vue's big rooms (no published size), or null when it is not known */
function screenSize(s){const v=SCREENS[s.v];
  if(v){if(s.scr&&v[s.scr])return v[s.scr];if(!s.scr)for(const t of s.tags)if(v[t])return v[t]}
  return /^EPIC\b/.test(s.scr||'')?'EPIC':null}
const SIZES=[['','Any screen','All showings'],['big','Big','13 metres or wider, and Vue EPIC'],['huge','Huge','20 metres or wider']];
const sizeFits=(s,k)=>{if(!k)return true;const w=screenSize(s);return k==='huge'?w>=20:w==='EPIC'||w>=13};
