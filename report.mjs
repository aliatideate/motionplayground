const escape=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const date=ms=>new Date(ms).toISOString().slice(0,16).replace('T',' ');
function duration(ms){
 if(!ms)return '—';
 if(ms<60_000)return '<1 min';
 return Math.round(ms/60_000)+' min';
}
export function ownerReport(db,data){
 const people=db.prepare('SELECT * FROM learners ORDER BY created DESC').all();
 const lessons=db.prepare('SELECT lesson,count(*) visits,sum(active_ms) ms,max(last_seen) last FROM visits WHERE learner=? GROUP BY lesson ORDER BY ms DESC');
 const files=db.prepare('SELECT resource,at FROM downloads WHERE learner=? ORDER BY at DESC');
 const rows=people.map(person=>{
  const activity=lessons.all(person.id), downloads=files.all(person.id);
  const seen=Math.max(person.created,...activity.map(v=>v.last),downloads[0]?.at||0);
  return `<tr><td><details><summary>${escape(person.name)}</summary>
  ${activity.length?'<ul>'+activity.map(v=>'<li>'+escape(data[v.lesson].title)+' · '+v.visits+' visit'+(v.visits===1?'':'s')+' · '+escape(duration(v.ms))+'</li>').join('')+'</ul>':'<p>No lessons viewed yet.</p>'}
  ${downloads.map(d=>'<p>Trip card starter · '+date(d.at)+'</p>').join('')}</details></td>
  <td>${escape(person.email)}<br><small>${escape(person.email_verification||"unverified")}</small></td><td>${date(person.created)}</td><td>${date(seen)}</td><td>${activity.length}</td>
  <td>${escape(duration(activity.reduce((sum,v)=>sum+v.ms,0)))}</td><td>${downloads.length}</td></tr>`;
 }).join('');
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="color-scheme" content="light only"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Learner activity · Motion Playground</title>
 <style>:root{color-scheme:light only}*{box-sizing:border-box}body{margin:0;background:#f7f6f2;color:#211b42;font:14px/1.55 system-ui,sans-serif}main{max-width:1320px;margin:auto;padding:clamp(16px,4vw,54px)}h1{font:600 32px Georgia,serif;margin-bottom:4px}p{margin:6px 0 18px}.scroll{overflow:auto;border:1px solid #d7d8e1;border-radius:12px;background:white}table{width:100%;border-collapse:collapse}th,td{padding:14px;text-align:left;vertical-align:top;border-bottom:1px solid #ecebf0}th{white-space:nowrap;background:#faf9f6}summary{font-weight:650;cursor:pointer}ul{padding-left:18px;min-width:210px}</style>
 <main><h1>Learner activity</h1><p>Expand a name to see lessons and download requests. Times are in UTC.</p><div class="scroll"><table><thead><tr>${['Learner','Email','First seen','Last active','Lessons','Active time','Downloads'].map(v=>'<th>'+v+'</th>').join('')}</tr></thead><tbody>${rows||'<tr><td colspan="7">Activity will appear when someone unlocks the lessons.</td></tr>'}</tbody></table></div></main></html>`;
}
