import {resolveMx} from 'node:dns/promises';

const DAY=86400000;
const disposable=new Set(['mailinator.com','guerrillamail.com','10minutemail.com','tempmail.com','yopmail.com']);
const rejected=reason=>({status:'invalid',reason,allowed:false});
const fallback=reason=>({status:'unverified',reason,allowed:true});
export function createEmailVerifier(db,{key=process.env.QUICKEMAILVERIFICATION_API_KEY,fetcher=fetch,mxLookup=resolveMx,now=Date.now}={}){
 db.exec(`CREATE TABLE IF NOT EXISTS email_checks(email TEXT PRIMARY KEY,status TEXT NOT NULL,reason TEXT NOT NULL,allowed INTEGER NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS email_check_usage(day TEXT PRIMARY KEY,calls INTEGER NOT NULL);`);
 const pending=new Map();
 function save(email,result,ttl){
  db.prepare('DELETE FROM email_checks WHERE expires<=?').run(now());
  db.prepare('INSERT OR REPLACE INTO email_checks VALUES(?,?,?,?,?)').run(email,result.status,result.reason,Number(result.allowed),now()+ttl);
  return result;
 }
 async function check(email){
  if(email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return rejected('format');
  const domain=email.split('@')[1];
  if(['example.com','example.net','example.org'].includes(domain)|| /\.(invalid|test|localhost|example)$/.test(domain))return rejected('domain');
  if(disposable.has(domain))return rejected('disposable');
  const cached=db.prepare('SELECT * FROM email_checks WHERE email=? AND expires>?').get(email,now());
  if(cached)return {status:cached.status,reason:cached.reason,allowed:Boolean(cached.allowed)};
  let timer;
  try{
   const records=await Promise.race([mxLookup(domain),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('DNS timeout')),2000);})]);
   if(!records.length || records.every(record=>!record.exchange || record.exchange==='.'))return save(email,rejected('domain'),DAY);
  }catch(error){
   if(error.code==='ENOTFOUND'||error.code==='ENODATA')return save(email,rejected('domain'),DAY);
   return save(email,fallback('dns_unavailable'),600000);
  }finally{clearTimeout(timer);}
  if(!key)return save(email,fallback('not_configured'),600000);
  // Reserve before awaiting the API: concurrent requests and restarts share this cap.
  const day=new Date(now()).toISOString().slice(0,10);
  db.prepare('DELETE FROM email_check_usage WHERE day<?').run(day);
  db.prepare('INSERT OR IGNORE INTO email_check_usage VALUES(?,0)').run(day);
  const reserved=db.prepare('UPDATE email_check_usage SET calls=calls+1 WHERE day=? AND calls<100').run(day);
  if(!reserved.changes)return save(email,fallback('daily_limit'),600000);
  try{
   const url=new URL('https://api.quickemailverification.com/v1/verify');
   url.searchParams.set('email',email);url.searchParams.set('apikey',key);
   const response=await fetcher(url,{signal:AbortSignal.timeout(5000)});
   if(!response.ok)return save(email,fallback(response.status===402?'credits_exhausted':'provider_unavailable'),600000);
   const result=await response.json();
   if(result.success!==true && result.success!=='true')return save(email,fallback('provider_unavailable'),600000);
   const flagged=value=>value===true||value==='true';
   if(flagged(result.disposable))return save(email,rejected('disposable'),7*DAY);
   if(result.result==='invalid'&&!flagged(result.accept_all))return save(email,rejected('mailbox'),DAY);
   if(result.result==='valid'&&!flagged(result.accept_all))return save(email,{status:'verified',reason:'mailbox_accepted',allowed:true},30*DAY);
   return save(email,fallback('uncertain'),DAY);
  }catch{return save(email,fallback('provider_unavailable'),600000);}
 }
 return email=>{
  email=email.trim().toLowerCase();
  if(!pending.has(email))pending.set(email,check(email).finally(()=>pending.delete(email)));
  return pending.get(email);
 };
}
