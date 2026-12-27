// Secure and Investigate stages of the homepage hero, drawn in the same glass and gold as glass-globe.js.
// draw(progress, time): 0 = globe, 1 = shield, 2 = fingerprint. Between stages the gold dots travel from one shape to the next.
export function createHeroStages(c, earth, paintGlobe){
const TAU=Math.PI*2, gold='#dfbf89', ivory='#fff2cb'
function frame(ctx){
  ctx.setTransform(ctx.canvas.width*.45,0,0,ctx.canvas.width*.45,ctx.canvas.width/2,ctx.canvas.width/2)
  ctx.clearRect(-2,-2,4,4)
}
function layer(){
  const el=document.createElement('canvas'), ctx=el.getContext('2d')
  return {el,c:ctx,begin(){
    if(el.width!==c.canvas.width) el.width=el.height=c.canvas.width
    frame(ctx)
  }}
}
const disc=(c,x,y,r,fill)=>{c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()}
function glow(c,x,y,r,color){
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  disc(c,x,y,r,g)
}
function orbit(c,t,front){
  c.save();c.rotate(-.32);c.strokeStyle='#e9bc77aa';c.lineWidth=.004
  c.beginPath();c.ellipse(0,0,1.03,.24,0,front?0:Math.PI,front?Math.PI:TAU);c.stroke()
  const a=t*.55, x=1.03*Math.cos(a), y=.24*Math.sin(a)
  if((Math.sin(a)>0)===front){glow(c,x,y,.07,'#ffc86699');disc(c,x,y,.015,ivory)}
  c.restore()
}
function words(c,text,x,y,size,color){
  c.save();c.translate(x,y);c.scale(size/100,size/100)
  c.font='100px monospace';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(text,0,0);c.restore()
}

/* Shared glass, lighting and projection, matched to assets/glass-globe.js */
function light(c,x,y,r,stops){
  const g=c.createRadialGradient(x,y,0,x,y,r)
  stops.forEach(([n,col])=>g.addColorStop(n,col))
  disc(c,x,y,r,g)
}
function camera(yaw,pitch){
  const a=Math.cos(yaw),b=Math.sin(yaw),ct=Math.cos(pitch),st=Math.sin(pitch)
  return (x,y,z)=>{
    const X=x*a+z*b, depth=z*a-x*b
    const front=depth*ct-y*st, Y=y*ct+depth*st
    const k=1/(1-.16*front)
    return [X*k,Y*k,front]
  }
}
function goldFill(c){
  const g=c.createLinearGradient(-.75,-.73,.65,.56)
  g.addColorStop(0,'#ffe9b9');g.addColorStop(.38,'#c49355');g.addColorStop(.67,'#ffdb99');g.addColorStop(1,'#966532')
  return g
}
const BODY=[[0,'#435266'],[.24,'#182636'],[.57,'#08101c'],[.8,'#040914'],[1,'#314054']]
function trace(c,pts,close){
  c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));if(close)c.closePath()
}

/* Secure: a domed glass shield */
const S=layer()
const edge=(()=>{
  const out=[]
  const quad=(p0,p1,p2)=>{for(let i=0;i<24;i++){const t=i/24,u=1-t;out.push([u*u*p0[0]+2*u*t*p1[0]+t*t*p2[0],u*u*p0[1]+2*u*t*p1[1]+t*t*p2[1]])}}
  const cube=(p0,p1,p2,p3)=>{for(let i=0;i<60;i++){const t=i/60,u=1-t;out.push([0,1].map(d=>u*u*u*p0[d]+3*u*u*t*p1[d]+3*u*t*t*p2[d]+t*t*t*p3[d]))}}
  quad([0,-.94],[.38,-.74],[.73,-.67]);cube([.73,-.67],[.73,.3],[.54,.62],[0,.95])
  cube([0,.95],[-.54,.62],[-.73,.3],[-.73,-.67]);quad([-.73,-.67],[-.38,-.74],[0,-.94])
  return out
})()
const dome=(x,y)=>.34*Math.max(0,1-(x/.76)**2)-.07*y*y
const inside=(x,y)=>{
  let hit=false
  for(let i=0,j=edge.length-1;i<edge.length;j=i++){
    const [a,b]=edge[i],[d,e]=edge[j]
    if((b>y)!==(e>y) && x<(d-a)*(y-b)/(e-b)+a)hit=!hit
  }
  return hit
}
const shieldDots=[]
for(let y=-.9;y<.92;y+=.027)for(let x=-.72;x<.72;x+=.027){
  if(!inside(x*1.09,y*1.07))continue
  const rim=Math.hypot(x*1.3,y*.95)
  let band=1
  while(band>.3 && inside(x/(band-.035),y/(band-.035)))band-=.035
  const ring=Math.round((1-band)/.035)
  shieldDots.push([x,y,dome(x,y),ring<5||(ring>=7&&ring<10)?1.25:Math.min(.8,Math.max(.28,rim-.15))])
}
const mail=[[-1.2,-.5,true],[1.22,-.28,false],[-1.18,.34,false],[1.1,.55,true],[-.95,-.85,true],[1.0,-.82,false]]
function shield(t){
  const c=S.c;S.begin()
  const cam=camera(Math.sin(t*.45)*.34,.08)
  const surface=(scale,z=0)=>edge.map(([x,y])=>cam(x*scale,y*scale,dome(x*scale,y*scale)+z))
  c.save();c.translate(0,-.08)
  light(c,0,0,1.02,[[0,'#bb914400'],[.6,'#d6ae6722'],[.82,'#d6ae6710'],[1,'#c9a67200']])
  orbit(c,t,false)

  // thickness: stacked outlines behind the face
  const gold=goldFill(c)
  for(let i=6;i>0;i--){
    trace(c,surface(1,-i*.022),true)
    c.fillStyle=i===6?'#8a6433':'#0a111d';c.fill()
    c.strokeStyle=i===6?'#e9bc77':'#8a643355';c.lineWidth=.006;c.stroke()
  }
  const face=surface(1)
  trace(c,face,true)
  c.save();c.clip()
  light(c,-.4,-.67,2.1,BODY)
  c.strokeStyle='#c1cdeb27';c.lineWidth=.0016
  for(let i=-4;i<=4;i++){
    trace(c,[...Array(41)].map((_,n)=>{const y=-1+n*.05,x=i*.17*(1-Math.max(0,y)**2*.6);return cam(x,y,dome(x,y))}));c.stroke()
    trace(c,[...Array(41)].map((_,n)=>{const x=-.8+n*.04,y=i*.22+.06*Math.cos(x*2.2);return cam(x,y,dome(x,y))}));c.stroke()
  }
  c.fillStyle=gold;c.beginPath()
  for(const [x,y,z,w] of shieldDots){
    const [X,Y,d]=cam(x,y,z), r=(.0028+.0042*Math.max(0,d+.15))*w
    c.rect(X-r,Y-r,r*2,r*2)
  }
  c.fill()
  trace(c,face,true)
  c.strokeStyle='#00061766';c.lineWidth=.09;c.stroke()
  c.strokeStyle='#8097ad45';c.lineWidth=.05;c.stroke()
  light(c,.43,-.74,.6,[[0,'#fff4dba8'],[.21,'#f1d1a943'],[1,'#ffeac900']])
  light(c,-.55,-.45,.6,[[0,'#c5ddff44'],[1,'#aaceff00']])
  c.restore()
  c.lineJoin='round'
  trace(c,face,true);c.strokeStyle=gold;c.lineWidth=.022;c.stroke()
  trace(c,surface(.915,.004),true);c.strokeStyle='#fad19688';c.lineWidth=.0045;c.stroke()

  // envelope floating above the face
  const W=.27,H=.18
  const at=(x,y,z=.52)=>cam(x,y+Math.sin(t*1.3)*.012,z)
  const quad=(pts,fill)=>{trace(c,pts,true);c.fillStyle=fill;c.fill()}
  light(c,...cam(0,0,.36).slice(0,2),.5,[[0,'#ffc86640'],[1,'#ffc86600']])
  quad([at(-W,-H,.36),at(W,-H,.36),at(W,H,.36),at(-W,H,.36)],'#00000066')
  quad([at(-W,H),at(W,H),at(W,H,.46),at(-W,H,.46)],'#7c5728')
  quad([at(W,-H),at(W,H),at(W,H,.46),at(W,-H,.46)],'#946a34')
  quad([at(-W,-H,.46),at(-W,H,.46),at(-W,H),at(-W,-H)],'#946a34')
  const front=[at(-W,-H),at(W,-H),at(W,H),at(-W,H)]
  quad(front,gold)
  const shade=c.createLinearGradient(0,-H,0,H);shade.addColorStop(0,'#fff6dc55');shade.addColorStop(1,'#3a291255')
  quad(front,shade)
  quad([at(-W,-H),at(W,-H),at(0,.05,.55)],'#ffe9b966')
  c.strokeStyle='#4a3414';c.lineWidth=.009
  trace(c,[at(-W,-H),at(0,.05,.55),at(W,-H)]);c.stroke()
  trace(c,[at(-W,H),at(-.07,-.01)]);c.stroke();trace(c,[at(W,H),at(.07,-.01)]);c.stroke()
  trace(c,front,true);c.strokeStyle='#ffeab4';c.lineWidth=.006;c.stroke()

  // messages: warm ones pass in, cool ones stop at the edge
  mail.forEach(([x,y,ok],i)=>{
    const p=((t*.2+i/mail.length)%1), stop=.76/Math.hypot(x,y)
    if(ok){
      const k=1-p*.8
      c.globalAlpha=Math.min(1,p*5,(1-p)*4)
      for(let n=0;n<9;n++){const q=Math.min(1,k+n*.018);disc(c,x*q,y*q,.016-n*.0015,'#ffe6ad')}
      glow(c,x*k,y*k,.1,'#ffcf7099')
    }else{
      const k=Math.max(stop,1-p*.8), hit=k===stop?(p-(1-stop)/.8)/(1-(1-stop)/.8):0
      c.globalAlpha=Math.min(1,p*5)*(1-hit)
      glow(c,x*k,y*k,.08,'#9db4d477');disc(c,x*k,y*k,.015,'#dbe8ff')
      if(hit>0){c.strokeStyle='#9db4d4';c.lineWidth=.006;c.beginPath();c.arc(x*k,y*k,.03+hit*.14,0,TAU);c.stroke()}
    }
    c.globalAlpha=1
  })
  orbit(c,t,true)
  c.restore()

  const on=Math.floor(t/1.4)%3
  ;['SPF','DKIM','DMARC'].forEach((label,i)=>{
    const x=(i-1)*.44, y=1.02, lit=i===on
    disc(c,x,y-.075,lit?.018:.012,lit?ivory:'#dfbf8960')
    if(lit)glow(c,x,y-.075,.09,'#ffc86699')
    words(c,label,x,y+.02,.078,lit?ivory:'#dfbf8980')
  })
}

/* Investigate: the fingerprint on the same glass sphere as the globe */
const L=layer()
const rnd=(a,b)=>{const v=Math.sin(a*127.1+b*311.7)*43758.5453;return v-Math.floor(v)}
// A loop pattern: ridges arch over a core and both legs sweep down to one side.
const strokes=[]
function line(pts,seed){
  let run=[]
  const end=()=>{if(run.length>1)strokes.push(run);run=[]}
  pts.forEach(([x,y],n)=>{
    const X=x+.011*Math.sin(9*y+seed), Y=y+.009*Math.sin(11*x+2*seed)
    if(rnd(seed,Math.floor(n/4))<.05 || (X/.7)**2+(Y/.86)**2>1){end();return}
    run.push([X,Y,Math.sqrt(.81-X*X-Y*Y)])
  })
  end()
}
for(let k=1;k<=18;k++){
  const r=k*.051, cy=-.04, pts=[]
  const bend=y=>-.42*Math.pow(Math.max(0,y-cy),1.6)*Math.max(0,1.15-r)
  for(let y=1;y>cy;y-=.018)pts.push([-r*.86+bend(y),y])
  for(let a=Math.PI;a<=TAU;a+=.018/r)pts.push([Math.cos(a)*r*.86,cy+Math.sin(a)*r])
  for(let y=cy;y<=1;y+=.018)pts.push([r*.86+bend(y),y])
  line(pts,k)
  if(k%3===0){const a=4+rnd(k,1)*1.5;line([...Array(11)].map((_,n)=>[Math.cos(a+n*.03)*(r+n*.0027)*.86,cy+Math.sin(a+n*.03)*(r+n*.0027)]),k+40)}
}
line([...Array(18)].map((_,n)=>[-.006*Math.sin(n),-.02+n*.02]),90)
const points=[[-.3,-.34],[.27,.02],[-.14,.42]].map(([x,y])=>[x,y,Math.sqrt(.81-x*x-y*y)])
const stops=[[0,[.42,-.5]],[1.6,points[0]],[2.6,points[0]],[4,points[1]],[5,points[1]],[6.4,points[2]],[7.4,points[2]],[9.6,[.55,.5]],[11,[.42,-.5]]]
function lensAt(t){
  let i=1;while(stops[i][0]<t)i++
  const [t0,a]=stops[i-1],[t1,b]=stops[i];let k=(t-t0)/(t1-t0);k=k*k*(3-2*k)
  return [a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k]
}
function ridgeDots(c,cam,fill,size){
  c.strokeStyle='#fad19650';c.lineWidth=.0035
  const flat=strokes.map(s=>s.map(p=>cam(...p)))
  flat.forEach(s=>{trace(c,s);c.stroke()})
  c.fillStyle=fill;c.beginPath()
  for(const s of flat)for(const [X,Y,d] of s){
    const r=size*(.35+.65*Math.max(0,d))
    c.rect(X-r,Y-r,r*2,r*2)
  }
  c.fill()
}
function orb(c){
  c.save();c.beginPath();c.arc(0,0,.903,0,TAU);c.clip()
  light(c,-.4,-.67,1.95,BODY)
  c.lineWidth=.0014;c.strokeStyle='#c1cdeb27'
  for(let i=-3;i<=3;i++){
    if(i>0){c.beginPath();c.ellipse(0,0,.9,.9*Math.cos(i*.42),Math.PI/2,0,TAU);c.stroke()}
    c.beginPath();c.ellipse(0,i*.253,.9,.16,0,0,TAU);c.stroke()
  }
  c.restore()
}
function lens(time){
  const t=time%11, c=L.c;L.begin()
  const cam=camera(Math.sin(t/11*TAU)*.16,.04)
  c.save();c.translate(0,-.06)
  light(c,0,0,1.02,[[0,'#bb914400'],[.825,'#d6ae6730'],[.87,'#d6ae6711'],[1,'#c9a67200']])
  orbit(c,time,false)
  orb(c)
  const gold=goldFill(c)
  ridgeDots(c,cam,gold,.0068)
  light(c,0,0,.904,[[0,'#00000000'],[.74,'#00000000'],[.945,'#00061799'],[.986,'#8097ad50'],[1,'#fae0afad']])
  light(c,.43,-.62,.5,[[0,'#fff4dba8'],[.21,'#f1d1a943'],[1,'#ffeac900']])
  light(c,-.55,-.5,.55,[[0,'#c5ddff44'],[1,'#aaceff00']])

  const seen=[2,4.4,6.8].map(s=>t>s&&t<10.4), P=points.map(p=>cam(...p))
  if(seen[1]){
    const k=Math.min(1,(t-4.4)/.8), q=Math.max(0,Math.min(1,(t-6.8)/.8))
    const mix=(a,b,n)=>[a[0]+(b[0]-a[0])*n,a[1]+(b[1]-a[1])*n]
    const path=[P[0],mix(P[0],P[1],k)];if(q)path.push(mix(P[1],P[2],q))
    c.strokeStyle='#fff2cbcc';c.lineWidth=.006;trace(c,path);c.stroke()
  }
  const mark=(i)=>{const [x,y]=P[i];glow(c,x,y,.13,'#ffcf70aa');disc(c,x,y,.02,ivory);c.strokeStyle=ivory;c.lineWidth=.005;c.beginPath();c.arc(x,y,.052,0,TAU);c.stroke()}
  P.forEach((_,i)=>{if(seen[i])mark(i)})

  const target=lensAt(t), x=target[0], y=target[1], R=.3
  c.save();c.translate(x,y);c.rotate(.72)
  c.fillStyle='#00000055';c.fillRect(R+.06,-.005,.34,.11)
  const grip=c.createLinearGradient(0,-.055,0,.055)
  grip.addColorStop(0,'#ffe9b9');grip.addColorStop(.3,'#c49355');grip.addColorStop(1,'#4a3414')
  c.fillStyle=grip;c.beginPath();c.roundRect(R+.02,-.035,.1,.07,.012);c.fill()
  c.beginPath();c.roundRect(R+.1,-.055,.3,.11,.05);c.fill()
  c.restore()
  disc(c,x+.035,y+.05,R+.02,'#00000055')
  c.save();c.beginPath();c.arc(x,y,R,0,TAU);c.clip()
  light(c,x-.15,y-.2,R*2,BODY)
  c.translate(x,y);c.scale(1.5,1.5);c.translate(-x,-y)
  ridgeDots(c,cam,'#ffeac0',.0058)
  P.forEach((_,i)=>{if(seen[i])mark(i)})
  c.restore()
  light(c,x,y,R,[[0,'#00000000'],[.72,'#00000000'],[.94,'#00061788'],[1,'#dbe8ff66']])
  light(c,x-.13,y-.15,.17,[[0,'#ffffff66'],[1,'#ffffff00']])
  const rim=c.createLinearGradient(x-R,y-R,x+R,y+R)
  rim.addColorStop(0,'#fff0c8');rim.addColorStop(.3,'#c49355');rim.addColorStop(.6,'#ffdb99');rim.addColorStop(1,'#6d4a22')
  const ring=(r,w,s)=>{c.strokeStyle=s;c.lineWidth=w;c.beginPath();c.arc(x,y,r,0,TAU);c.stroke()}
  ring(R+.018,.05,rim);ring(R-.012,.007,'#2a1c0a');ring(R+.046,.004,'#ffeab4aa')
  c.strokeStyle='#ffffffaa';c.lineWidth=.012;c.lineCap='round';c.beginPath();c.arc(x,y,R-.04,3.5,4.4);c.stroke()
  orbit(c,time,true)
  c.restore()

  ;['COLLECT','PRESERVE','REPORT'].forEach((label,i)=>{
    const X=(i-1)*.6, lit=seen[i], Y=1.02
    disc(c,X,Y-.075,lit?.018:.012,lit?ivory:'#dfbf8960')
    if(lit)glow(c,X,Y-.075,.09,'#ffc86699')
    words(c,label,X,Y+.02,.078,lit?ivory:'#dfbf8980')
  })
}


/* Travelling dots between stages */
const N=1500
const pick=list=>[...Array(N)].map((_,i)=>list[Math.floor(i*list.length/N)]).sort((a,b)=>a[1]-b[1]||a[0]-b[0])
const still3=camera(0,.04), still2=camera(0,.08)
const shapes=[
  pick([...Array(N)].map((_,i)=>{const y=1-2*(i+.5)/N,r=Math.sqrt(1-y*y),a=i*2.39996;return [Math.cos(a)*r*.89,y*.89]})),
  pick(shieldDots.map(([x,y,z])=>{const [X,Y]=still2(x,y,z);return [X,Y-.08]})),
  pick(strokes.flat().map(p=>{const [X,Y]=still3(...p);return [X,Y-.1]}))
]
let printStart=null
function scene(index,alpha,time,turn,still){
  if(alpha<=0)return
  if(index===0){earth(turn,alpha);return}
  const target=index===1?S:L
  if(index===1)shield(still?3.1:time);else lens(still?8.5:time-printStart)
  c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=alpha;c.drawImage(target.el,0,0);c.restore()
}
return function draw(scroll,time,still=false){
  // Rest briefly on each finished shape and spread the change over the rest of the scroll.
  const base=Math.min(1,Math.floor(scroll)), progress=base+Math.max(0,Math.min(1,(scroll-base-.08)/.84))
  if(progress<1.5)printStart=null;else if(printStart===null)printStart=time
  if(progress<.002){paintGlobe(0);return}
  const el=c.canvas
  const pixels=Math.min(1800,Math.ceil(Math.min(el.clientWidth,el.clientHeight)*Math.max(2,devicePixelRatio)))
  if(pixels && pixels!==el.width)el.width=el.height=pixels
  const index=Math.min(1,Math.floor(progress)), f=Math.min(1,progress-index), k=f*f*(3-2*f)
  frame(c)
  // The two shapes overlap, so one dissolves into the next without an empty moment.
  const ease=v=>{const n=Math.max(0,Math.min(1,v));return n*n*(3-2*n)}
  scene(index,ease(1-f/.65),time,k*TAU,still)
  scene(index+1,ease((f-.35)/.65),time,k*TAU,still)
  const travel=ease(Math.min(f*3.5,(1-f)*3.5))
  if(travel>0){
    c.save();c.globalAlpha=travel*.9;c.fillStyle='#f3d5a0';c.beginPath()
    for(let i=0;i<N;i++){
      const a=shapes[index][i], b=shapes[index+1][i], swirl=Math.sin(k*Math.PI)*.16
      const x=a[0]+(b[0]-a[0])*k+Math.sin(i*12.9898)*swirl, y=a[1]+(b[1]-a[1])*k+Math.sin(i*78.233)*swirl
      c.rect(x-.004,y-.004,.008,.008)
    }
    c.fill();c.restore()
  }
}
}
