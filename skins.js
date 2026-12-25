'use strict';
/* Extras for the genre colour schemes. Fetched only when one is switched on. Every texture is drawn here on a canvas, so there are no
   pictures to download: each is one small overlay, made once and shared by all the posters. */
const skinFx=(()=>{
  const W=240,H=360,TAU=Math.PI*2;let seed=1,made=new Map(),now='';
  const rnd=()=>{seed=seed*16807%2147483647;return seed/2147483647},to=(a,b)=>a+rnd()*(b-a);
  const edge=()=>{const s=Math.floor(rnd()*4);return s===0?[to(0,W),0,Math.PI/2]:s===1?[W,to(0,H),Math.PI]:s===2?[to(0,W),H,-Math.PI/2]:[0,to(0,H),0]}; // a point on the rim, and the way in
  const dot=(c,x,y,r)=>{c.beginPath();c.arc(x,y,r,0,TAU);c.fill()};
  function grain(c,strength,size=1){const w=Math.ceil(W/size),h=Math.ceil(H/size),t=Object.assign(document.createElement('canvas'),{width:w,height:h}),x=t.getContext('2d'),d=x.createImageData(w,h);
    for(let i=0;i<d.data.length;i+=4){const v=rnd()>.5?255:0;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=rnd()*rnd()*strength}
    x.putImageData(d,0,0);c.drawImage(t,0,0,W,H)}
  function rim(c,rgb,alpha,depth){for(const[x0,y0,x1,y1]of[[0,0,depth,0],[W,0,W-depth,0],[0,0,0,depth],[0,H,0,H-depth]]){const g=c.createLinearGradient(x0,y0,x1,y1);g.addColorStop(0,`rgba(${rgb},${alpha})`);g.addColorStop(1,`rgba(${rgb},0)`);c.fillStyle=g;c.fillRect(0,0,W,H)}}
  const draw={
    noir(c){grain(c,52)},
    horror(c,n){
      if(n===3){ // the big poster at the top is laid out by hand: one burst from the top right corner, answered by a little at the bottom left
        const spray=(x,y,r,a,spread,count,far)=>{c.fillStyle='#8a060b';dot(c,x,y,r);for(let k=0;k<12;k++){const b=k*TAU/12+to(-.2,.2);dot(c,x+Math.cos(b)*r*.86,y+Math.sin(b)*r*.86,r*to(.2,.42))}
          for(let k=0;k<count;k++){const t=(k+.5)/count*2-1,b=a+t*spread+to(-.05,.05),d=r*1.25+far*(1-t*t*.55)*to(.12,1),z=Math.max(.5,r*.2*(1-d/(far+r*1.6))+to(0,.8));c.fillStyle=k%3?'#8a060b':'#a50c12';c.save();c.translate(x+Math.cos(b)*d,y+Math.sin(b)*d);c.rotate(b);c.beginPath();c.ellipse(0,0,z*1.9,z,0,0,TAU);c.fill();c.restore()}};
        spray(231,16,17,2.42,.8,34,78);spray(7,343,9,-.8,.75,15,40);
        c.lineCap='round';for(const[x,l,w]of[[226,74,3.4],[211,43,2.4],[196,20,1.8]]){c.strokeStyle=c.fillStyle='#86060b';c.lineWidth=w;c.beginPath();c.moveTo(x,-4);c.lineTo(x,l);c.stroke();dot(c,x,l,w*.95)}
        return}
      for(let i=0;i<9;i++){const[x,y,a]=edge(),r=to(4,12);c.fillStyle=['#6d0307','#8a060b','#a00a10'][i%3];dot(c,x,y,r);
        for(let k=0;k<9;k++)dot(c,x+to(-r,r)*1.3,y+to(-r,r)*1.3,to(1.5,r*.55));
        for(let k=0;k<13;k++){const b=a+to(-.95,.95),d=r+to(2,34)*rnd()+4,s=to(.5,2.6);c.save();c.translate(x+Math.cos(b)*d,y+Math.sin(b)*d);c.rotate(b);c.beginPath();c.ellipse(0,0,s*to(1,2.2),s,0,0,TAU);c.fill();c.restore()}}
      c.lineCap='round';for(let i=0;i<4;i++){const x=to(10,W-10),l=to(16,58),w=to(1.6,3.4);c.strokeStyle=c.fillStyle='#86060b';c.lineWidth=w;c.beginPath();c.moveTo(x,-4);c.lineTo(x,l);c.stroke();dot(c,x,l,w*.95)}
    },
    scifi(c,n){
      if(n===3){for(let i=0;i<26;i++){c.fillStyle=`rgba(200,228,255,${to(.12,.55)})`;dot(c,to(0,W),to(0,H),to(.3,.85))}return} // a few stars, for the background
      c.lineCap='round';
      const branch=(x,y,a,l,w,n)=>{const X=x+Math.cos(a)*l,Y=y+Math.sin(a)*l;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
        if(n)for(let k=.3;k<1;k+=.22)for(const s of[-1,1])branch(x+(X-x)*k,y+(Y-y)*k,a+s*1.05,l*.42*(1.15-k),w*.65,n-1)};
      // Ice takes hold in a few places and creeps out from them, thick in some corners and almost bare elsewhere
      const holds=[[[0,H],[W,0],[W,H*.62]],[[W,H],[0,H*.2],[W*.6,0]],[[0,0],[W,H*.9],[W*.2,H]]][n].map((p,i)=>[...p,[1,.62,.4][i]*to(.85,1.15)]);
      for(const[x,y,s]of holds){for(let i=0;i<5;i++){const X=x+to(-46,46)*s,Y=y+to(-60,60)*s,R=to(46,118)*s,g=c.createRadialGradient(X,Y,0,X,Y,R);g.addColorStop(0,`rgba(218,242,255,${.34*s+.08})`);g.addColorStop(1,'rgba(218,242,255,0)');c.fillStyle=g;c.fillRect(0,0,W,H)}
        for(let i=0;i<46*s;i++){const u=(rnd()+rnd()-1)*150*s,side=x<=0||x>=W?(rnd()<.62):false,px=side?x:Math.min(W,Math.max(0,x+u)),py=side?Math.min(H,Math.max(0,y+u*1.2)):(y<=0||y>=H?y:y<H/2?0:H),a=Math.atan2(H/2-py,W/2-px)+to(-.75,.75);
          c.strokeStyle=`rgba(234,249,255,${to(.22,.78)})`;branch(px,py,a,to(9,30)*(rnd()<.16?2.7:1)*(.6+s*.5),to(.5,1.35),2)}}
      for(let i=0;i<9;i++){const[x,y,a]=edge();c.strokeStyle=`rgba(234,249,255,${to(.15,.4)})`;branch(x,y,a+to(-.6,.6),to(6,17),.6,1)}
      c.fillStyle='rgba(255,255,255,.5)';for(let i=0;i<50;i++)dot(c,to(0,W),to(0,H),to(.3,.9))},
    western(c){rim(c,'58,30,8',.6,46);grain(c,88,1.5);
      for(let i=0;i<9;i++){const[x,y]=edge(),r=to(16,46),g=c.createRadialGradient(x,y,r*.2,x,y,r);g.addColorStop(0,'rgba(66,34,8,.5)');g.addColorStop(1,'rgba(66,34,8,0)');c.fillStyle=g;c.fillRect(0,0,W,H)}
      for(const[x0,y0,x1,y1]of[[0,H*.5,W,H*.505],[W*.5,0,W*.495,H]])for(const[o,s]of[[0,'rgba(255,236,200,.34)'],[1.2,'rgba(40,20,4,.34)']]){c.strokeStyle=s;c.lineWidth=1;c.beginPath();c.moveTo(x0+(x0===x1?o:0),y0+o);for(let k=1;k<=12;k++)c.lineTo(x0+(x1-x0)*k/12+to(-.7,.7)+(y0===0?o:0),y0+(y1-y0)*k/12+to(-.7,.7)+(x0===0?o:0));c.stroke()}
      c.fillStyle='rgba(255,238,205,.5)';for(let i=0;i<46;i++){const[x,y]=edge();dot(c,x+to(-3,3),y+to(-3,3),to(.6,2.8))}},
    romance(c,n){ // a lipstick kiss, in a different corner each time
      c.translate(...[[W*.77,H*.83],[W*.24,H*.14],[W*.76,H*.17]][n]);c.rotate([-.35,.3,.42][n]);c.scale(.92,.92);
      const top=new Path2D('M-40 0C-30-9-20-24-9-22C-4-21-2-17 0-16C2-17 4-21 9-22C20-24 30-9 40 0C26-3 14-5 0-2C-14-5-26-3-40 0Z'),low=new Path2D('M-37 4C-24 3-12 3 0 5C12 3 24 3 37 4C28 18 14 25 0 25C-14 25-28 18-37 4Z');
      c.fillStyle='rgba(214,20,72,.86)';c.fill(top);c.fill(low);c.globalCompositeOperation='destination-out';c.lineCap='round';
      for(let i=0;i<58;i++){const x=to(-38,38),y=rnd()>.5?to(-20,-4):to(6,23);c.strokeStyle=`rgba(0,0,0,${to(.25,.8)})`;c.lineWidth=to(.5,1.5);c.beginPath();c.moveTo(x,y);c.lineTo(x*1.05+to(-1,1),y+to(3,9));c.stroke()}},
    fantasy(c){for(let i=0;i<34;i++){const near=rnd()<.72,[a,b]=near?edge():[to(0,W),to(0,H)],x=a+(near?to(-22,22):0),y=b+(near?to(-26,26):0),r=rnd()<.25?to(5,10):to(1.5,4),g=c.createRadialGradient(x,y,0,x,y,r*1.6);
      g.addColorStop(0,'rgba(255,244,190,.75)');g.addColorStop(1,'rgba(255,214,110,0)');c.fillStyle=g;dot(c,x,y,r*1.6);c.fillStyle='rgba(255,252,230,.95)';
      c.beginPath();for(let k=0;k<8;k++){const t=k*Math.PI/4,q=k%2?r*.16:r;c.lineTo(x+Math.cos(t)*q,y+Math.sin(t)*q)}c.fill()}}
  };
  const HEART="url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 92'%3E%3Cpath d='M50 90C18 66 2 48 2 27 2 12 13 2 26 2c10 0 19 6 24 15C55 8 64 2 74 2c13 0 24 10 24 25 0 21-16 39-48 63z' fill='%23d02f68'/%3E%3C/svg%3E\")";
  const over=(tint='none')=>`.poster{isolation:isolate}.poster::before{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;background:var(--fx1) 0 0/100% 100%${tint==='none'?'':','+tint}}`;
  const vary='li:nth-child(3n+2) .poster::before{background-image:var(--fx2),var(--tint)}li:nth-child(3n) .poster::before{background-image:var(--fx3),var(--tint)}';
  const CSS={
    noir:over(),
    horror:':root{--tint:linear-gradient(rgba(120,0,6,.26),rgba(90,0,4,.34))}'+over('var(--tint)')+vary+'.hero .poster::before,.big li:first-child .poster::before{background-image:var(--fx4),var(--tint)}',
    scifi:':root{--tint:linear-gradient(160deg,rgba(120,200,255,.26),rgba(20,90,170,.34))}'+over('var(--tint)')+vary+`.card .poster{box-shadow:0 0 0 1px rgba(190,232,255,.22)}
      /* Behind everything: a dark world rising at the foot of the screen, and something red far off, watching */
      body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:
        radial-gradient(circle at 50% calc(100% + 64vmax),#010205 0 84vmax,rgba(120,215,255,.5) calc(84vmax + 1px),rgba(40,130,200,.24) calc(84vmax + 12px),rgba(14,60,110,.12) calc(84vmax + 60px),transparent calc(84vmax + 170px)),
        radial-gradient(circle at 84% 34%,rgba(255,70,50,.5) 0 2px,rgba(210,24,20,.2) 9px,rgba(150,10,14,.1) 60px,transparent 190px),
        linear-gradient(rgba(0,0,0,.55),transparent 45%),var(--fx4) 0 0/240px 360px}
      .move body::before{animation:loom 9s ease-in-out infinite alternate}@keyframes loom{from{opacity:.55}to{opacity:1}}`,
    cyberpunk:`.poster{isolation:isolate}.poster::before{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;background:repeating-linear-gradient(rgba(5,0,20,.2) 0 1px,transparent 1px 4px),linear-gradient(155deg,rgba(255,20,160,.42),rgba(110,30,220,.22) 48%,rgba(0,235,225,.36))}
      .brand{text-shadow:0 0 7px rgba(255,40,170,.75),0 0 20px rgba(255,40,170,.45)}.ranked .card>i{text-shadow:0 0 14px rgba(255,40,170,.7),0 0 34px rgba(255,40,170,.38)}
      .main{box-shadow:0 0 16px rgba(255,40,170,.55)}:is(.day,.chip)[aria-pressed=true]{box-shadow:0 0 14px rgba(69,239,224,.5)}.wand{box-shadow:0 0 10px rgba(255,228,92,.28)}.stub b{text-shadow:0 0 9px rgba(69,239,224,.55)}
      .stub:not(.lit),.day,.chip,.arrow{border-color:#6a3fae}.hero h1,.row h2{text-shadow:0 0 16px rgba(190,120,255,.55)}.search{box-shadow:0 0 12px rgba(69,239,224,.35)}`,
    western:over()+'.poster{border-radius:2px}',
    romance:':root{--tint:linear-gradient(rgba(255,120,180,.3),rgba(255,45,130,.36))}'+over('var(--tint)')+vary+`.ranked .card>i{position:relative;z-index:0}.ranked .card>i::before{content:"";position:absolute;z-index:-1;left:57%;top:50%;width:.68em;height:.64em;transform:translate(-50%,-50%) rotate(-8deg);background:${HEART} center/contain no-repeat}`,
    fantasy:':root{--tint:linear-gradient(165deg,rgba(255,214,120,.2),rgba(120,90,220,.2) 60%,rgba(40,190,140,.2))}'+over('var(--tint)')+vary+`.card .poster,.hero .poster{box-shadow:0 0 0 1px rgba(255,226,150,.5),0 0 12px 2px rgba(255,205,100,.5),0 0 24px 5px rgba(140,110,255,.34)}
      .strip,.grid{padding-top:22px;margin-top:-22px}.brand,.row h2{text-shadow:0 0 14px rgba(255,214,120,.4)}.move .hero .poster::before{animation:twinkle 3.2s ease-in-out infinite alternate}@keyframes twinkle{from{opacity:.45}to{opacity:1}}`
  };
  const style=document.head.appendChild(document.createElement('style'));
  return async skin=>{if(skin===now)return;now=skin;if(!Object.hasOwn(CSS,skin)){style.textContent='';return}
    if(!made.has(skin)){const n=!draw[skin]?0:/var\(--fx4\)/.test(CSS[skin])?4:/var\(--fx3\)/.test(CSS[skin])?3:1,urls=[];
      for(let i=0;i<n;i++){seed=4711+i*977;const v=Object.assign(document.createElement('canvas'),{width:W,height:H});draw[skin](v.getContext('2d'),i);const b=await new Promise(r=>v.toBlob(r));urls.push(b?`url(${URL.createObjectURL(b)})`:'none')}
      made.set(skin,`:root{${urls.map((u,i)=>`--fx${i+1}:${u}`).join(';')}}`)}
    if(now===skin)style.textContent=made.get(skin)+CSS[skin]};
})();
if(typeof drawSkin==='function')drawSkin();
