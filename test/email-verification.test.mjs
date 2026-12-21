import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createEmailVerifier} from '../email-verification.mjs';
const mxLookup=async()=>[{exchange:'mx.learning.org'}];
const response=body=>({ok:true,json:async()=>({success:true,...body})});
function setup(options={}){const db=new DatabaseSync(':memory:');return {db,verify:createEmailVerifier(db,{key:'test-only',mxLookup,...options})};}
test('basic checks reject malformed, nonexistent, null MX, reserved and disposable addresses before API',async()=>{
 let calls=0;
 const {db,verify}=setup({mxLookup:async()=>[],fetcher:async()=>{calls++;}});
 for(const email of ['bad','a@example.com','a@mailinator.com','a@no-mail.learning.org'])assert.equal((await verify(email)).allowed,false);
 assert.equal(calls,0);db.close();
 const nullMX=setup({mxLookup:async()=>[{exchange:'.'}]});assert.equal((await nullMX.verify('a@learning.org')).allowed,false);nullMX.db.close();
});
test('valid results cache, concurrent duplicates share one call, cache expires',async()=>{
 let calls=0,clock=Date.UTC(2026,11,21);
 const {db,verify}=setup({now:()=>clock,fetcher:async()=>{calls++;await new Promise(r=>setTimeout(r,5));return response({result:'valid'});}});
 const results=await Promise.all([verify('A@learning.org'),verify('a@learning.org')]);
 assert.ok(results.every(r=>r.status==='verified'));assert.equal(calls,1);
 await verify('a@learning.org');assert.equal(calls,1);
 clock+=31*86400000;await verify('a@learning.org');assert.equal(calls,2);db.close();
});
test('invalid/disposable blocked; uncertain, catch-all, free and role addresses handled without overblocking',async()=>{
 for(const [body,allowed,status] of [
  [{result:'invalid'},false,'invalid'],[{result:'invalid',success:'true'},false,'invalid'],[{result:'valid',success:'true'},true,'verified'],[{result:'valid',disposable:'true'},false,'invalid'],
  [{result:'unknown'},true,'unverified'],[{result:'valid',accept_all:true},true,'unverified'],
  [{result:'valid',role:true,free:true},true,'verified'],[{},true,'unverified']
 ]){const {db,verify}=setup({fetcher:async()=>response(body)});const result=await verify('a@learning.org');assert.equal(result.allowed,allowed);assert.equal(result.status,status);db.close();}
});
test('no key, outages, malformed responses, credit exhaustion and DNS timeout fail open as unverified',async()=>{
 for(const fetcher of [async()=>{throw Error('timeout');},async()=>({ok:false,status:402}),async()=>({ok:false,status:429}),async()=>({ok:true,json:async()=>{throw Error();}}),async()=>response({success:false})]){
  const {db,verify}=setup({fetcher});assert.equal((await verify('a@learning.org')).status,'unverified');db.close();
 }
 const missing=setup({key:''});assert.equal((await missing.verify('a@learning.org')).reason,'not_configured');missing.db.close();
 const dns=setup({mxLookup:async()=>{throw Object.assign(Error(),{code:'ETIMEOUT'});}});assert.equal((await dns.verify('a@learning.org')).reason,'dns_unavailable');dns.db.close();
});
test('persistent quota caps concurrent API requests at 100 per UTC day and resets next day',async()=>{
 let calls=0,clock=Date.UTC(2026,11,21);
 const db=new DatabaseSync(':memory:');
 const options={key:'test-only',mxLookup,now:()=>clock,fetcher:async()=>{calls++;return response({result:'valid'});}};
 const verify=createEmailVerifier(db,options);
 await Promise.all(Array.from({length:110},(_,i)=>verify('person'+i+'@learning.org')));assert.equal(calls,100);
 const restarted=createEmailVerifier(db,options);assert.equal((await restarted('new@learning.org')).reason,'daily_limit');assert.equal(calls,100);
 clock+=86400000;assert.equal((await restarted('new@learning.org')).status,'verified');assert.equal(calls,101);db.close();
});
