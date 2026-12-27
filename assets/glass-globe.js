import rings from './earth-land.js';

// Rasterise the coastline once. Sample at equal surface spacing towards the poles.
export function glassGlobe(c,visitor){
  const mask=document.createElement('canvas')
  mask.width=1440; mask.height=720
  const m=mask.getContext('2d')
  m.beginPath()
  const rad=Math.PI/180, tau=2*Math.PI
  function sphere(lon,lat){
    const a=(lon-49)*rad, b=lat*rad
    return [Math.cos(b)*Math.sin(a),Math.sin(b),Math.cos(b)*Math.cos(a)]
  }
  const shores=rings.map(r=>{
    const path=[]
    for(let i=0;i<r.length;i+=2){
      const x=r[i]/100,y=r[i+1]/100
      if(i)m.lineTo(720+x*4,360-y*4);else m.moveTo(720+x*4,360-y*4)
      path.push(sphere(x,y))
    }
    m.closePath()
    return path
  })
  m.fill('evenodd')
  const pixels=m.getImageData(0,0,1440,720).data
  const dots=[]
  for(let lat=-85;lat<85;lat+=.92){
    for(let lon=-180;lon<180;lon+=.98/Math.cos(lat*rad)){
      const i=Math.floor(360-lat*4)*1440+Math.floor(720+lon*4)
      if(pixels[4*i+3]>100)dots.push(sphere(lon,lat))
    }
  }
  const disc=(x,y,r)=>{c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
  function light(x,y,r,stops){
    const g=c.createRadialGradient(x,y,0,x,y,r)
    stops.forEach(([n,color])=>g.addColorStop(n,color))
    c.fillStyle=g
    disc(x,y,r)
  }
  return (turn,alpha)=>{
    c.save()
    c.globalAlpha=alpha
    const rotation=turn+visitor.rotation
    const a=Math.cos(rotation),b=Math.sin(rotation)
    const cosTilt=Math.cos(visitor.tilt*rad),sinTilt=Math.sin(visitor.tilt*rad)
    function project(x,y,z){
      const depth=z*a+x*b
      const front=depth*cosTilt+y*sinTilt
      const scale=.891/(1-.16*front)
      return [(x*a-z*b)*scale,(depth*sinTilt-y*cosTilt)*scale,front]
    }
    function orbit(front){
      c.save();c.rotate(-.39)
      c.beginPath();c.ellipse(0,0,1.15,.239,0,front?0:Math.PI,front?Math.PI:tau)
      c.lineWidth=.003;c.strokeStyle='#e9bc77ed';c.stroke()
      const t=(front?2.52:5.7)+Math.sin(turn)*.22
      const x=1.15*Math.cos(t),y=.239*Math.sin(t)
      light(x,y,.08,[[0,'#ffdb94'],[.23,'#ffac4255'],[1,'#ffab3600']])
      c.fillStyle='#fff2cb';disc(x,y,.013)
      c.restore()
    }
    orbit(false)
    c.rotate(-.135)
    light(0,0,1.09,[[0,'#bb914400'],[.825,'#d6ae6730'],[.87,'#d6ae6711'],[1,'#c9a67200']])
    c.save()
    c.beginPath();c.arc(0,0,.903,0,tau);c.clip()
    light(-.4,-.67,1.95,[[0,'#435266'],[.24,'#182636'],[.57,'#08101c'],[.8,'#040914'],[1,'#314054']])
    c.lineWidth=.0014;c.strokeStyle='#c1cdeb27'
    for(let i=-3;i<=3;i++){
      if(i>0){c.beginPath();c.ellipse(0,0,.9,.9*Math.cos(i*.42),Math.PI/2,0,tau);c.stroke()}
      c.beginPath();c.ellipse(0,i*.253,.9,.16,0,0,tau);c.stroke()
    }
    c.beginPath()
    for(const path of shores){
      let pen=false
      for(const p of path){
        const [x,y,d]=project(...p)
        if(d<.16){pen=false;continue}
        if(pen)c.lineTo(x,y);else c.moveTo(x,y)
        pen=true
      }
    }
    c.strokeStyle='#fad196ad';c.lineWidth=.0021;c.stroke()
    const gold=c.createLinearGradient(-.75,-.73,.65,.56)
    gold.addColorStop(0,'#ffe9b9');gold.addColorStop(.38,'#c49355')
    gold.addColorStop(.67,'#ffdb99');gold.addColorStop(1,'#966532')
    c.fillStyle=gold;c.beginPath()
    for(const p of dots){
      const [x,y,d]=project(...p)
      if(d<.16)continue
      const size=.0016+.0031*d
      c.rect(x-size,y-size,size*2,size*2)
    }
    c.fill()
    light(0,0,.904,[[0,'#00000000'],[.78,'#00000000'],[.945,'#00061788'],[.986,'#8097ad50'],[1,'#fae0afad']])
    light(.43,-.79,.56,[[0,'#fff4dba8'],[.21,'#f1d1a943'],[1,'#ffeac900']])
    light(-.63,-.55,.55,[[0,'#c5ddff44'],[1,'#aaceff00']])
    c.restore()
    c.rotate(.135)
    orbit(true)
    if(visitor.pin){
      const [x,y,d]=project(...sphere(visitor.pin.lon,visitor.pin.lat))
      if(d>.16){
        c.rotate(-.135);c.translate(x,y);c.rotate(.135)
        light(0,0,.13,[[0,'#ffcf70'],[.42,'#ffc05455'],[1,'#ffae3200']])
        c.lineWidth=.006;c.strokeStyle='#ffeab4'
        c.beginPath();c.ellipse(0,0,.052,.023,0,0,tau);c.stroke()
        c.fillStyle='#ffda8f';c.strokeStyle='#332313';c.lineWidth=.007
        const marker=new Path2D('M0 0 C-.03 -.047 -.065 -.073 -.065 -.115 A.065 .065 0 1 1 .065 -.115 C.065 -.073 .03 -.047 0 0Z')
        c.fill(marker);c.stroke(marker)
        c.fillStyle='#151b23';disc(0,-.115,.026)
      }
    }
    c.restore()
  }
}
