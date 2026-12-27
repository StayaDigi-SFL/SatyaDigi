export function createArtwork(c, polishedEarth) {
let particle='#f3d5a0',lineColor='#e3c48c',halo='#c39853'
const points=[],pi=Math.PI
for(let j=0;j<64;j++)for(let i=0;i<120;i++){
 const u=i/120,v=(j+.5)/64,t=u*2*pi,r=Math.sin(pi*v),a=Math.cos(t),b=Math.sin(t)
 const globe=[r*a,Math.cos(pi*v),r*b]
 const width=.81*(1-Math.pow(v,3.4))**.78
 const shield=[width*a,1.13-2.1*v-.32*Math.abs(a)*(1-v)**6,.27*b+.15*(1-a*a)]
 const angle=t*120/119,radius=.04+.94*v
 const X=radius*Math.cos(angle),Y=radius*Math.sin(angle)
 const print=[.84*X+.16*Y,1.07*Y+.12*Math.sin(4*X+Y)-.04,.46*(1-radius*radius)]
 points.push([globe,shield,print,j,i])
}
// Simplified coastlines in longitude / latitude for the decorative globe.
const atlas=new Path2D([
'M-17 15L-16 28 -6 36 11 37 12 32 24 31 33 30 43 12 51 12 42 1 40 -13 34 -19 35 -25 26 -34 18 -35 11 -17 13 -5 9 4 1 6 -9 4Z',
'M-10 36L-9 44 -1 44 -5 49 9 54 20 55 13 58 5 58 7 64 25 71 36 68 32 61 42 65 61 69 70 66 83 73 106 77 123 71 142 73 166 68 180 65 174 56 160 62 157 51 150 59 139 54 134 43 128 34 122 37 120 26 108 21 109 12 104 9 100 16 103 2 96 10 93 22 88 22 80 9 77 8 72 21 66 25 57 25 56 28 48 30 55 22 60 22 54 16 43 12 35 31 36 36 26 36 29 41 39 42 34 46 28 45 24 39 23 36 16 44 12 45 18 38 15 37 8 44 3 42 0 38Z',
'M-8 50L1 52 -5 59 -7 56Z M-11 51L-6 52 -7 55 -10 55Z M44 -25L49 -18 50 -12 46 -16Z M112 -22L122 -16 131 -12 138 -17 143 -11 153 -28 146 -39 132 -32 116 -35Z M95 6L107 -6 102 -5Z M109 2L116 7 119 -4 111 -3Z M130 32L141 44 142 39 136 34Z',
'M-81 9L-69 12 -49 0 -35 -7 -42 -22 -52 -32 -68 -55 -75 -47 -70 -25 -81 -6Z M-168 66L-140 70 -93 73 -58 52 -79 34 -81 25 -97 27 -86 16 -78 9 -91 14 -117 31 -126 51 -150 60Z M-52 60L-72 77 -21 83 -25 68Z'
].join(' '))
const land=[]
if(!polishedEarth)for(let lat=-80;lat<80;lat+=1.35){
 const y=lat*pi/180,r=Math.cos(y)
 for(let lon=-180;lon<180;lon+=1.35/r){
  if(atlas && c.isPointInPath(atlas,lon,lat))land.push([r*Math.sin((lon-38)*pi/180),Math.sin(y),r*Math.cos((lon-38)*pi/180)])
 }
}
function earth(turn,opacity){
 const co=Math.cos(turn),si=Math.sin(turn)
 c.save();c.rotate(-.19)
 c.strokeStyle=lineColor;c.fillStyle=particle
 c.globalAlpha=.5*opacity;c.lineWidth=.002
 c.beginPath();c.arc(0,0,.902,0,2*pi);c.stroke()
 for(const [x,y,z] of land){
   const d=z*co+x*si
   if(d<.16)continue
   const scale=.89/(1-.16*d)
   c.globalAlpha=opacity*(.35+.62*d)
   c.fillRect((x*co-z*si)*scale,-y*scale,.009,.009)
 }
 c.restore()
}
return function draw(progress, drift=0) {
 const index=Math.min(1,Math.floor(progress)),f=progress-index,k=f*f*(3-2*f)
 const turn=drift+progress*pi*2+.15*Math.sin(progress*pi/2),cos=Math.cos(turn),sin=Math.sin(turn)
 const pixels=Math.min(1800,Math.ceil(Math.min(c.canvas.clientWidth,c.canvas.clientHeight)*Math.max(2,devicePixelRatio)))
 if(pixels && pixels!==c.canvas.width)c.canvas.width=c.canvas.height=pixels
 const half=c.canvas.width/2
 c.setTransform(half*.9,0,0,half*.9,half,half);c.clearRect(-2,-2,4,4)
 const glow=c.createRadialGradient(0,0,0,0,0,1.1)
 glow.addColorStop(0,halo+'20');glow.addColorStop(1,halo+'00');c.fillStyle=glow;c.fillRect(-2,-2,4,4)
 c.fillStyle=particle
 let lastX,lastY
 for(const point of points){
 const j=point[3],i=point[4]
 const from=point[index],to=point[index+1]
 const x=from[0]+(to[0]-from[0])*k,y=from[1]+(to[1]-from[1])*k,z=from[2]+(to[2]-from[2])*k
 const depth=z*cos+x*sin,scale=.89/(1-.16*depth)
 const X=(x*cos-z*sin)*scale,Y=-y*scale
 const fade=progress>1 && (j%2 || (i+j*7)%119===0)?1-k:1
 c.globalAlpha=Math.max(0,Math.min(1,.49+.42*depth+.14*Math.cos(j*.31+i*.11)))*fade*(index===0?.17+.83*k:1)
 const size=.005+depth*.002
 c.fillRect(X,Y,size,size)
 if(index===1 && k>.01 && i>0 && fade===1){
   c.globalAlpha=k*.78;c.strokeStyle=lineColor;c.lineWidth=.005
   c.beginPath();c.moveTo(lastX,lastY);c.lineTo(X,Y);c.stroke()
 }
 lastX=X;lastY=Y
 }
 if(progress<1)(polishedEarth || earth)(turn,1-k)
 const edge=1-Math.min(1,Math.abs(progress-1)*4)
 if(edge>0){
   c.save();c.globalAlpha=edge*.84;c.strokeStyle=lineColor;c.lineWidth=.005
   const outline=new Path2D('M0 -1.01 Q.38 -.81 .73 -.73 C.73 .36 .56 .64 0 .91 C-.56 .64 -.73 .36 -.73 -.73 Q-.38 -.81 0 -1.01Z')
   c.stroke(outline);c.scale(.93,.93);c.lineWidth=.002;c.stroke(outline);c.restore()
 }
 c.globalAlpha=Math.max(0,1-progress*2)
 c.strokeStyle=lineColor;c.lineWidth=.002
 if(!polishedEarth)for(let i=0;i<3;i++){
 c.beginPath();c.ellipse(0,0,1.08,.29,-.54+i*.27,0,2*pi);c.stroke()
 const t=.6+i*2.4-progress*4,angle=-.54+i*.27
 c.beginPath();c.arc(1.08*Math.cos(t)*Math.cos(angle)-.29*Math.sin(t)*Math.sin(angle),1.08*Math.cos(t)*Math.sin(angle)+.29*Math.sin(t)*Math.cos(angle),.014,0,2*pi);c.fill()
 }
 c.globalAlpha=1
}
}
