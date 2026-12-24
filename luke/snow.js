'use strict';
/* The Christmas greeting. index.html loads this only for someone arriving from /luke/. */
(()=>{
const live=typeof moving==='function'?moving():!matchMedia('(prefers-reduced-motion:reduce)').matches;
const css=document.createElement('style');css.textContent=`
#xmas{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:20px;border:0;background:rgba(8,10,24,.62);color:#fff;overflow:hidden;touch-action:none;opacity:1;transform:none;transition:opacity .5s}
#xmas[open]{display:grid;place-items:center}#xmas::backdrop{background:none}
#xmas canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#xmas .tick{position:relative;width:min(100%,430px);padding:34px 30px 28px;text-align:center;background:#c4152c;
  -webkit-mask:radial-gradient(circle 13px at 0 66%,#0000 98%,#000) left/51% 100% no-repeat,radial-gradient(circle 13px at 100% 66%,#0000 98%,#000) right/51% 100% no-repeat;mask:radial-gradient(circle 13px at 0 66%,#0000 98%,#000) left/51% 100% no-repeat,radial-gradient(circle 13px at 100% 66%,#0000 98%,#000) right/51% 100% no-repeat;border-radius:10px}
#xmas .tick::after{content:"";position:absolute;left:24px;right:24px;top:66%;border-top:2px dashed rgba(255,255,255,.45)}
#xmas h2{margin:0;font:800 clamp(2.3rem,11.5vw,3.5rem)/1.02 var(--display);letter-spacing:-.02em;color:#fff}
#xmas h2 span{display:block}#xmas h2 .who{color:#ffd574}#xmas i{display:inline-block;font-style:normal}
#xmas button{margin-top:52px;min-height:48px;padding:10px 26px;border:0;border-radius:8px;background:#fff;color:#8f0d1f;font:700 1.05rem system-ui,sans-serif;cursor:pointer}
#xmas button:focus-visible{outline:3px solid #ffd574;outline-offset:3px}
#xmas.bye{opacity:0;pointer-events:none}
#xmas.live .tick{animation:xin .9s cubic-bezier(.2,1.35,.4,1) both}#xmas.live i{animation:xlet .6s cubic-bezier(.3,1.7,.5,1) calc(.45s + var(--n)*42ms) both}
#xmas.live button{animation:xup .5s ease-out 1.55s both}#xmas.live .who i{animation:xlet .6s cubic-bezier(.3,1.7,.5,1) calc(.45s + var(--n)*42ms) both,xhop 2.6s ease-in-out calc(2.4s + var(--n)*90ms) infinite}
#xmas.live.bye .tick{transition:transform .5s cubic-bezier(.5,0,.9,.4);animation:none;transform:translateY(-70vh) rotate(-7deg)}
@keyframes xin{from{transform:translateY(-90vh) rotate(9deg)}}@keyframes xlet{from{opacity:0;transform:translateY(-34px) scale(.4) rotate(-16deg)}}@keyframes xup{from{opacity:0;transform:translateY(14px)}}
@keyframes xhop{0%,22%,100%{transform:none}11%{transform:translateY(-9px) rotate(4deg)}}`;
document.head.append(css);
const make=(t,p,...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k);return e};
let n=0;const word=w=>{const s=make('span',{});for(const c of w){const i=make('i',{textContent:c});i.style.setProperty('--n',n++);s.append(i)}s.setAttribute('aria-hidden','true');return s};
const who=word('Luke!');who.className='who';
const h=make('h2',{id:'xmash'},word('Merry'),word('Christmas'),who);h.setAttribute('aria-label','Merry Christmas Luke!');
const button=make('button',{type:'button',textContent:"See what's on"}),card=make('div',{className:'tick'},h,button),sky=document.createElement('canvas');
const box=make('dialog',{id:'xmas',className:live?'live':''},card,sky);box.setAttribute('aria-labelledby','xmash');document.body.append(box);

const g=sky.getContext('2d');let W,H,flakes=[],drift=[],edge=null,gone=false,last=0,raf=0;
const flake=top=>{const z=Math.random();return{x:Math.random()*W,y:top?-10:Math.random()*H,r:1.1+z*z*3.9,v:28+z*72,s:Math.random()*6.3,w:8+Math.random()*22,o:.45+z*.5}};
function size(){const d=Math.min(devicePixelRatio||1,2);W=box.clientWidth;H=box.clientHeight;sky.width=W*d;sky.height=H*d;g.setTransform(d,0,0,d,0,0);
  const many=Math.round(Math.min(380,Math.max(150,W*H/2000)));flakes=Array.from({length:many},()=>flake(false));edge=null;drift=[]}
function settle(){ // where the top of the ticket is, once it has landed
  const b=card.getBoundingClientRect();edge={l:b.left+7,r:b.right-7,y:b.top+1};drift=new Float32Array(Math.ceil((edge.r-edge.l)/4)+1)}
function draw(t){
  const dt=Math.min(.05,(t-last)/1000||0);last=t;g.clearRect(0,0,W,H);g.fillStyle='#fff';
  for(const f of flakes){const y0=f.y;f.y+=f.v*dt;f.s+=dt;f.x+=Math.sin(f.s)*f.w*dt;
    if(edge&&!gone&&f.r>1.6&&f.x>edge.l&&f.x<edge.r){const k=Math.round((f.x-edge.l)/4),top=edge.y-drift[k];
      if(y0<=top&&f.y>=top&&Math.random()<.75){const room=15*Math.min(1,Math.min(k,drift.length-1-k)/9);
        for(let i=-3;i<=3;i++)if(drift[k+i]!=null)drift[k+i]=Math.min(room,drift[k+i]+f.r*.34*(1-Math.abs(i)/4));Object.assign(f,flake(true));continue}}
    if(f.y>H+8||f.x<-30||f.x>W+30)Object.assign(f,flake(true));
    g.globalAlpha=f.o;g.beginPath();g.arc(f.x,f.y,f.r,0,6.3);g.fill()}
  if(edge&&!gone){g.globalAlpha=1;g.beginPath();g.moveTo(edge.l,edge.y+2);drift.forEach((d,i)=>g.lineTo(edge.l+i*4,edge.y+1-d));g.lineTo(edge.r,edge.y+2);g.fill()}
  if(live)raf=requestAnimationFrame(draw)}
function bye(){if(gone)return;gone=true;box.classList.add('bye');setTimeout(()=>{cancelAnimationFrame(raf);removeEventListener('resize',size2);box.close();box.remove();css.remove()},live?520:0)}
const size2=()=>{size();if(live)settle();else draw(0)};
button.onclick=bye;box.onclick=e=>{if(e.target===box)bye()};box.oncancel=e=>{e.preventDefault();bye()};
box.showModal();size();addEventListener('resize',size2);
if(live){raf=requestAnimationFrame(draw);setTimeout(()=>{if(!gone)settle()},950)}else draw(0);
})();
