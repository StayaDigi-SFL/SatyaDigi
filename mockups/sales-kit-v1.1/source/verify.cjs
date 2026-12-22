const fs=require('fs'),assert=require('assert/strict'),{execFileSync:run}=require('child_process')
const jsQR=require('jsqr'),{PNG}=require('pngjs')
process.chdir(require('path').resolve(__dirname,'..'))
const index=fs.readFileSync('index.html','utf8')
for(const [,file] of index.matchAll(/href="([^"]+)"/g))assert(fs.existsSync(file),file)
let count=0,total=0,codes=0,links=0
for(const f of fs.readdirSync('.').filter(f=>f.endsWith('.pdf'))){
 assert(index.includes('href="'+f+'"'),f)
 const html=fs.readFileSync(f.replace(/(-Print)?\.pdf$/,'.html'),'utf8')
 const info=run('pdfinfo',[f],{encoding:'utf8'}),n=+info.match(/Pages:\s+(\d+)/)[1]
 assert.equal(n,html.split('<article>').length-1,f)
 if(f.startsWith('02'))assert.match(info,/960 x 540/)
 const text=run('pdftotext',[f,'-'],{encoding:'utf8'})
 assert.doesNotMatch(text,/₹4,999\b|10 seconds|30-point|30 checks|CHFI|verified outcome/i)
 if(f.includes('-Int'))assert(!text.includes('₹'),f)
 if(f.includes('-IND'))assert(text.includes('₹')&&!text.includes('$'),f)
 const urls=run('pdfinfo',['-url',f],{encoding:'utf8'})
 for(const [,url] of html.matchAll(/href="((?:https:|mailto:)[^"]+)"/g)){assert(urls.includes(url),url);links++}
 count++;total+=n
 for(const [index,content] of html.split('<article>').slice(1).entries()){
  const m=content.match(/href="([^"]+)"><img [^>]*src="media\/qr/)
  if(!m)continue
  const png=PNG.sync.read(run('pdftoppm',['-scale-to','1350','-png','-singlefile','-f',String(index+1),f],{maxBuffer:10000000}))
  const result=jsQR(new Uint8ClampedArray(png.data),png.width,png.height,{inversionAttempts:'dontInvert'})
  if(result?.data!==m[1])throw Error(f+' page '+(index+1)+' QR '+result?.data)
  codes++
 }
}
console.log({count,total,codes,links})
