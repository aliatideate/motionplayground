import http from 'node:http';
import {createEmailVerifier} from './email-verification.mjs';
import {embeddingHeaders} from './embedding.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createHash, randomBytes, randomUUID, timingSafeEqual} from 'node:crypto';
import {readFileSync, mkdirSync, existsSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {groups, data} from './catalog.mjs';
import {ownerReport} from './report.mjs';
import {capture,captureError,identify,log,shutdownAnalytics,analyticsEnvironment} from './analytics.mjs';

const frameHeaders=embeddingHeaders(process.env.EMBED_ORIGINS);
const root=dirname(fileURLToPath(import.meta.url));
const deployed=Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV==='production');
const directory=process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || join(root,'.motion-data');
if(deployed && !(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH)) throw new Error('Set DATA_DIR to the persistent volume mount path.');
mkdirSync(directory,{recursive:true,mode:0o700});
let ownerPassword=process.env.OWNER_PASSWORD;
if(!deployed && !ownerPassword){
 const file=join(directory,'owner-password');
 if(!existsSync(file)) writeFileSync(file,randomBytes(24).toString('base64url'),{flag:'wx',mode:0o600});
 ownerPassword=readFileSync(file,'utf8').trim();
}
const db=new DatabaseSync(join(directory,'playground.sqlite'));
db.exec(`
 PRAGMA journal_mode=WAL;
 PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS learners(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,learner INTEGER NOT NULL REFERENCES learners,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY,learner INTEGER NOT NULL REFERENCES learners,lesson TEXT NOT NULL,first_seen INTEGER NOT NULL,last_seen INTEGER NOT NULL,active_ms INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS visit_learner ON visits(learner,lesson);
 CREATE TABLE IF NOT EXISTS downloads(id INTEGER PRIMARY KEY,learner INTEGER NOT NULL REFERENCES learners,lesson TEXT NOT NULL,resource TEXT NOT NULL,at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS download_learner ON downloads(learner,at);
`);
if(!db.prepare('PRAGMA table_info(learners)').all().some(column=>column.name==='analytics_id')){
 db.exec('ALTER TABLE learners ADD COLUMN analytics_id TEXT');
}
for(const row of db.prepare('SELECT id FROM learners WHERE analytics_id IS NULL').all()){
 db.prepare('UPDATE learners SET analytics_id=? WHERE id=?').run(randomUUID(),row.id);
}
if(!db.prepare('PRAGMA table_info(learners)').all().some(column=>column.name==='email_verification'))db.exec("ALTER TABLE learners ADD COLUMN email_verification TEXT NOT NULL DEFAULT 'unverified'");
const verifyEmail=createEmailVerifier(db);
function personIdentity(id){return 'motion:'+analyticsEnvironment+':'+db.prepare('SELECT analytics_id FROM learners WHERE id=?').get(id).analytics_id;}
function anonymousIdentity(req){
 const cookie=(req.headers.cookie||'').split(';').map(value=>value.trim()).find(value=>value.startsWith('motion_visitor='));
 const value=cookie?.slice('motion_visitor='.length);
 return /^[a-f0-9-]{36}$/.test(value||'')?'motion:visitor:'+value:null;
}
function lessonProperties(id){return {lesson_id:id,lesson_title:data[id].title,chapter:groups.find(group=>group.ids.includes(id)).name};}
const hash=value=>createHash('sha256').update(value).digest();
const cookieName='motion_session';
const retention=180*86400;
function learner(req){
 const token=(req.headers.cookie || '').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 if(!token || !/^[\w-]{43}$/.test(token)) return null;
 return db.prepare('SELECT learner FROM sessions WHERE hash=? AND expires>?').get(hash(token).toString('hex'),Date.now())?.learner;
}
function register(name,email){
 const now=Date.now(),token=randomBytes(32).toString('base64url');
 db.exec('BEGIN');
 try {
  db.prepare('INSERT INTO learners(name,email,created,analytics_id) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING').run(name,email,now,randomUUID());
  const id=db.prepare('SELECT id FROM learners WHERE email=?').get(email).id;
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token).toString('hex'),id,now+retention*1000);
  db.exec('COMMIT');
 } catch(error){db.exec('ROLLBACK');throw error;}
 return token;
}

function analyticsConfig(user, anonymousId){
 return {token:process.env.POSTHOG_PROJECT_TOKEN||'',host:process.env.POSTHOG_HOST||'',environment:analyticsEnvironment,distinctId:user?personIdentity(user):anonymousId,identified:Boolean(user)};
}
function eventContext(req,id){
 const session=req.headers['x-posthog-session-id'];
 const valid=/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(session||'');
 return {...(valid?{$session_id:session}:{}),$current_url:(deployed?'https://':'http://')+req.headers.host+'/#'+id,$pathname:'/', $host:req.headers.host};
}
function coursePage(user,anonymousId){
 const unlocked=Boolean(user);
 const lessons=Object.fromEntries(Object.entries(data).map(([id,lesson])=>[id,unlocked || groups[0].ids.includes(id)?lesson:{id,title:lesson.title}]));
 return readFileSync(join(root,'index.html'),'utf8')
  .replace('/*COURSE_CATALOG*/',()=>JSON.stringify({unlocked,groups,data:lessons}).replaceAll('<','\\u003c'))
  .replace('/*ANALYTICS_CONFIG*/',()=>JSON.stringify(analyticsConfig(user,anonymousId)).replaceAll('<','\\u003c'))
  .replace('<!--COURSE_SCRIPT-->',unlocked?'<script src="/course.js"></script>':'');
}
function httpError(status){return Object.assign(new Error(),{status});}
async function payload(req){
 if(req.headers['content-type']?.split(';')[0]!=='application/json')throw httpError(415);
 if(req.headers.origin && !['https://'+req.headers.host,'http://'+req.headers.host].includes(req.headers.origin))throw httpError(403);
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>4096)throw httpError(413);chunks.push(chunk);}
 try{
  const value=JSON.parse(Buffer.concat(chunks).toString());
  if(!value || typeof value!=='object' || Array.isArray(value))throw Error();
  return value;
 }catch{throw httpError(400);}
}
function ownerAllowed(req){
 if(!ownerPassword || !req.headers.authorization?.startsWith('Basic '))return false;
 const credential=Buffer.from(req.headers.authorization.slice(6),'base64').toString();
 return timingSafeEqual(hash(credential),hash('owner:'+ownerPassword));
}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','same-origin');
 for(const [name,value] of Object.entries(req.url.split('?')[0]==='/owner'?embeddingHeaders():frameHeaders))res.setHeader(name,value);
 function send(code,body='',type='text/plain; charset=utf-8'){res.writeHead(code,{'Content-Type':type});res.end(body);}
 try{
  const path=req.url.split('?')[0];
  if(req.method==='GET'){
   if(!deployed && path==='/dev/lock'){
    res.setHeader('Set-Cookie',[cookieName+'=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0','motion_visitor=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0']);
    res.writeHead(303,{Location:'/#why'});res.end();return;
   }
   if(path==='/'||path==='/index.html'){
    let anonymousId=anonymousIdentity(req);
    if(!anonymousId){const visitor=randomUUID();anonymousId='motion:visitor:'+visitor;res.setHeader('Set-Cookie','motion_visitor='+visitor+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+retention+(deployed?'; Secure':''));}
    return send(200,coursePage(learner(req),anonymousId),'text/html; charset=utf-8');
   }
   if(path==='/api/analytics-config')return send(200,JSON.stringify(analyticsConfig(learner(req),anonymousIdentity(req))),'application/json');
   if(path==='/posthog.js')return send(200,readFileSync(join(root,'node_modules/posthog-js/dist/array.full.js')),'text/javascript; charset=utf-8');
   if(path==='/api/catalog'){if(!learner(req))return send(401);return send(200,JSON.stringify(data),'application/json');}
   if(path==='/owner'){
    if(!ownerPassword)return send(503,'Owner access has not been configured.');
    if(!ownerAllowed(req)){res.setHeader('WWW-Authenticate','Basic realm="Motion Playground owner", charset="UTF-8"');return send(401,'Owner sign-in required.');}
    return send(200,ownerReport(db,data),'text/html; charset=utf-8');
   }
   if(['/course.js','/access.js','/access.css','/browser-analytics.js'].includes(path)){
    if(path==='/course.js'&&!learner(req))return send(401);
    return send(200,readFileSync(join(root,path.slice(1))),path.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');
   }
   return send(404);
  }
  if(req.method!=='POST'||!['/api/unlock','/api/visit','/api/download','/api/event'].includes(path))return send(404);
  const body=await payload(req);
  const now=Date.now();
  if(path==='/api/unlock'){
   const name=typeof body.name==='string'?body.name.trim():'';
   const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
   if(!name || name.length>100 || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return send(400);
   const verification=await verifyEmail(email);
   if(!verification.allowed)return send(422,JSON.stringify({field:'email',message:verification.reason==='disposable'?'Please use a permanent email address.':'Please enter an email address that can receive mail.'}),'application/json');
   const token=register(name,email);
   db.prepare('UPDATE learners SET email_verification=? WHERE email=?').run(verification.status,email);
   const person=db.prepare('SELECT * FROM learners WHERE email=?').get(email);
   const distinctId=personIdentity(person.id);
   identify(distinctId,person,anonymousIdentity(req));
   const lesson=typeof body.lesson==='string'&&Object.hasOwn(data,body.lesson)?body.lesson:'why';
   capture(distinctId,'lessons_unlocked',{...lessonProperties(lesson),...eventContext(req,lesson)});
   log('info','Learner unlocked course',{lesson_id:lesson});
   res.setHeader('Set-Cookie',[cookieName+'='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+retention+(deployed?'; Secure':''),'motion_visitor='+randomUUID()+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+retention+(deployed?'; Secure':'')]);
   return send(204);
  }
  const user=learner(req);
  if(path==='/api/event'){
   const allowed=['lesson_viewed','locked_lesson_selected','demo_played','demo_dragged','parameter_changed','prompt_copied'];
   if(!allowed.includes(body.event)||!Object.hasOwn(data,body.lesson||''))return send(400);
   if(!user&&!groups[0].ids.includes(body.lesson)&&body.event!=='locked_lesson_selected')return send(401);
   const identity=user?personIdentity(user):anonymousIdentity(req);
   if(identity)capture(identity,body.event,{...lessonProperties(body.lesson),...eventContext(req,body.lesson)});
   return send(204);
  }
  if(!user)return send(401);
  if(typeof body.lesson!=='string'||!Object.hasOwn(data,body.lesson))return send(400);
  if(path==='/api/download'){
   if(body.lesson!=='recreate'||body.resource!=='trip-starter')return send(400);
   capture(personIdentity(user),'resource_downloaded',{...lessonProperties(body.lesson),resource:'trip-starter',...eventContext(req,body.lesson)});
   log('info','Resource downloaded',{lesson_id:body.lesson,resource:'trip-starter',...eventContext(req,body.lesson)});
   db.prepare('INSERT INTO downloads(learner,lesson,resource,at) VALUES(?,?,?,?)').run(user,body.lesson,body.resource,now);
  }else{
   if(typeof body.id!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(body.id)||!Number.isSafeInteger(body.activeMs)||body.activeMs<0)return send(400);
   const previous=db.prepare('SELECT * FROM visits WHERE id=?').get(body.id);
   db.prepare(`INSERT INTO visits VALUES(?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET active_ms=max(visits.active_ms,min(excluded.active_ms,excluded.last_seen-visits.first_seen+15000)),
    last_seen=max(visits.last_seen,excluded.last_seen) WHERE visits.learner=excluded.learner AND visits.lesson=excluded.lesson`)
    .run(body.id,user,body.lesson,now,now,Math.min(body.activeMs,2147483647));
   const stored=db.prepare('SELECT * FROM visits WHERE id=?').get(body.id);
   const delta=stored.learner===user&&stored.lesson===body.lesson?stored.active_ms-(previous?.active_ms||0):0;
   if(delta>0)capture(personIdentity(user),'lesson_active_time',{...lessonProperties(body.lesson),active_seconds:delta/1000,visit_id:body.id,...eventContext(req,body.lesson)});
  }
  send(204);
 }catch(error){if(!error.status){console.error('Request failed:',error.code||error.name);log('error','Request failed',{error_type:error.code||error.name});captureError(error,anonymousIdentity(req)||'motion:server');}if(!res.headersSent)send(error.status||500);}
});
server.listen(Number(process.env.PORT || 8000),process.env.HOST || (deployed?'0.0.0.0':'127.0.0.1'),()=>{
 console.log('Motion Playground listening on port '+server.address().port);
 log('info','Server started',{port:server.address().port});
});

for(const signal of ['SIGINT','SIGTERM']){
 process.once(signal,()=>{server.close();shutdownAnalytics().finally(()=>process.exit(0));});
}
