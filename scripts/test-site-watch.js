const test=require('node:test'), assert=require('node:assert/strict');
const {check,inspect}=require('../netlify/functions/site-watch');
const meta={finalUrl:'https://example.com/',headers:{}};
const status=(html,id)=>inspect(html,meta).find(c=>c.id===id)?.status;
test('finds forms, trackers and indexing blocks',()=>{
  assert.equal(status('<form><input type="email"><textarea></textarea></form>','form'),'pass');
  assert.equal(status('<form action="http://example.com/s"><textarea></textarea></form>','form-https'),'fail');
  assert.equal(status('<textarea></textarea>','form'),'warn');
  assert.equal(status('<script src="https://connect.facebook.net/x.js"></script>','consent'),'fail');
  assert.equal(status('<meta name="robots" content="noindex">','index'),'fail');
});
test('rejects bad input and applies the limit before fetching',async()=>{
  let fetched=false; const fetchPage=async()=>{fetched=true;};
  const post=body=>({httpMethod:'POST',body,headers:{}});
  assert.equal((await check(post('{"url":""}'))).statusCode,400);
  assert.equal((await check(post('{"url":"example.com"}'),{fetchPage,limit:async()=>({allowed:false})})).statusCode,429);
  assert.equal((await check(post('{"url":"example.com"}'),{fetchPage,limit:async()=>{throw Error();}})).statusCode,503);
  assert.equal(fetched,false);
});
