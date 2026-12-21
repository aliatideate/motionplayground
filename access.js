const unlockDialog = document.getElementById('unlock');
const unlockForm = document.getElementById('unlockForm');
const unlockError = document.getElementById('unlockError');
const lockIcon = '<span class="chapter-lock" role="img" aria-label="Locked"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3.5" y="7" width="9" height="7" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg></span>';
let destination = null;

function isLocked(id) {
 return !unlocked && Object.hasOwn(data,id) && !groups[0].ids.includes(id);
}

function requestUnlock(id) {
 trackActivity('locked_lesson_selected',id);
 destination = id;
 document.getElementById('unlockTitle').textContent = 'Unlock all '+all.length+' lessons';
 unlockError.hidden = true;
 if (!unlockDialog.open) unlockDialog.showModal();
}

document.getElementById('dismissUnlock').onclick = () => unlockDialog.close();
unlockDialog.addEventListener('close', () => {
 destination = null;
 history.replaceState(null,'','#'+current);
});
unlockDialog.addEventListener('click', event => {
 if (event.target !== unlockDialog) return;
 const box = unlockDialog.getBoundingClientRect();
 if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) unlockDialog.close();
});
const unlockSlide = document.getElementById('unlockSlide');
const unlockHandle = document.getElementById('unlockHandle');
const unlockSlideLabel = document.getElementById('unlockSlideLabel');
let slidePointer = null, slideOrigin = 0, slideDistance = 0, unlocking = false;
function slideLimit() { return Math.max(0,unlockSlide.clientWidth-64-8); }
function paintUnlock(distance) {
 slideDistance = Math.max(0,Math.min(slideLimit(),distance));
 unlockSlide.style.setProperty('--slide-x',slideDistance+'px');
 const valid=[...unlockForm.querySelectorAll('input')].every(input=>input.value.trim()&&input.validity.valid);
 unlockSlide.classList.toggle('is-ready',valid&&slideDistance>=slideLimit()-8);
 unlockSlideLabel.style.opacity = String(1-Math.min(1,slideDistance/Math.max(1,slideLimit())*2));
}
function resetUnlock() {
 slidePointer = null;
 unlockSlide.classList.remove('is-dragging','is-busy','is-ready');
 unlockSlide.querySelector('.unlock-success-fill')?.remove();
 unlockSlide.removeAttribute('aria-busy');
 unlockHandle.disabled = false;
 unlockSlideLabel.textContent = 'Slide to unlock';
 paintUnlock(0);
}
function validateUnlockField(input) {
 const message = !input.value.trim() ? (input.name==='name'?'Please enter your name.':'Please enter your email address.')
  : input.validity.valid ? '' : 'Please enter a valid email address.';
 const error = document.getElementById(input.name+'Error');
 error.textContent = message;
 error.hidden = !message;
 input.setAttribute('aria-invalid',String(Boolean(message)));
 input.parentElement.classList.toggle('has-error',Boolean(message));

 return !message;
}
function clearUnlockField(input){
 const error=document.getElementById(input.name+'Error');
 error.hidden=true;error.textContent='';
 input.removeAttribute('aria-invalid');
 input.parentElement.classList.remove('has-error');
}
unlockForm.querySelectorAll('input').forEach(input=>{
 input.addEventListener('focus',()=>clearUnlockField(input));
 input.addEventListener('input',()=>clearUnlockField(input));
});
function finishUnlock() {
 unlockForm.requestSubmit();
}
unlockHandle.addEventListener('pointerdown',event=>{
 if(event.button!==0 || unlocking)return;
 slidePointer=event.pointerId;slideOrigin=event.clientX;
 unlockHandle.setPointerCapture(slidePointer);
 unlockSlide.classList.add('is-dragging');
});
unlockHandle.addEventListener('pointermove',event=>{
 if(event.pointerId===slidePointer)paintUnlock(event.clientX-slideOrigin);
});
unlockHandle.addEventListener('pointerup',event=>{
 if(event.pointerId!==slidePointer)return;
 const complete=slideDistance>=slideLimit()-8;
 slidePointer=null;
 unlockSlide.classList.remove('is-dragging');
 if(complete)finishUnlock();else paintUnlock(0);
});
for(const event of ['pointercancel','lostpointercapture']){
 unlockHandle.addEventListener(event,()=>{if(slidePointer!==null)resetUnlock();});
}
unlockHandle.addEventListener('click',event=>{if(event.detail===0&&!unlocking)finishUnlock();});
unlockDialog.addEventListener('close',()=>{if(!unlocking)resetUnlock();});
window.addEventListener('resize',()=>{if(!unlocking)resetUnlock();});

unlockForm.onsubmit = async event => {
 event.preventDefault();
 if (unlocking) return;
 const invalid = [...unlockForm.querySelectorAll('input')].filter(input=>!validateUnlockField(input));
 if(invalid.length){resetUnlock();return;}
 unlocking = true;
 unlockHandle.disabled = true;
 unlockSlide.classList.add('is-busy','is-ready');
 unlockSlide.setAttribute('aria-busy','true');
 paintUnlock(slideLimit());
 unlockSlideLabel.textContent = 'Checking email…';
 unlockSlideLabel.style.opacity = '1';
 unlockError.hidden = true;
 try {
  const response = await activityFetch('/api/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(unlockForm)),lesson:destination||current})});
  if(response.status===422){
   const result=await response.json();
   const input=unlockForm.elements.namedItem('email');
   const error=document.getElementById('emailError');
   error.textContent=result.message;error.hidden=false;
   input.setAttribute('aria-invalid','true');input.parentElement.classList.add('has-error');
   return;
  }
  if (!response.ok) throw new Error(response.status===400?'Enter a name and a valid email address.':'Please try unlocking again.');
  const catalogResponse=await fetch('/api/catalog');
  if(!catalogResponse.ok)throw Object.assign(new Error(catalogResponse.status===401?'Your email was accepted, but this browser could not save your access. Open the playground in a new tab to continue.':'Please try unlocking again.'),{cookieBlocked:catalogResponse.status===401});
  const lessons=await catalogResponse.json();
  await new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src='/course.js';
   script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error('Please try unlocking again.'));};
   document.head.append(script);
  });
  await window.motionAnalytics?.refreshIdentity();
  Object.assign(data,lessons);unlocked=true;
  document.querySelectorAll('.chapter-lock').forEach(icon=>icon.remove());
  open(destination || current);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   const fill=document.createElement('span');
   fill.className='unlock-success-fill';fill.setAttribute('aria-hidden','true');
   unlockSlide.append(fill);
   const width=unlockSlide.clientWidth, height=unlockSlide.clientHeight;
   const origin=width-27;
   const radius=Math.hypot(origin,height/2);
   await fill.animate([
    {clipPath:'circle(23px at '+origin+'px 50%)'},
    {clipPath:'circle('+radius+'px at '+origin+'px 50%)'}
   ],{duration:220,easing:'cubic-bezier(.2,.7,.3,1)',fill:'forwards'}).finished;
   unlockDialog.classList.add('unlock-leaving');
   await unlockDialog.animate([
    {opacity:1,transform:'perspective(900px) rotateX(0deg) translateY(0)'},
    {opacity:0,transform:'perspective(900px) rotateX(-28deg) translateY(28px)'}
   ],{duration:280,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}).finished;
   unlockDialog.classList.add('unlock-backdrop-leaving');
   await new Promise(resolve=>setTimeout(resolve,180));
  }
  unlockDialog.close();unlockDialog.classList.remove('unlock-leaving','unlock-backdrop-leaving');
  unlockDialog.getAnimations().forEach(animation=>animation.cancel());
  unlockHandle.getAnimations().forEach(animation=>animation.cancel());
  document.querySelector('.hero h1')?.setAttribute('tabindex','-1');
  document.querySelector('.hero h1')?.focus({preventScroll:true});
 } catch(error) {
  unlockError.textContent = error instanceof TypeError?'Couldn’t connect. Please try again.':error.message;
  if(error.cookieBlocked){
   const link=document.createElement('a');
   link.href=location.href;link.target='_blank';link.rel='noopener noreferrer';
   link.textContent='Open playground ↗';link.style.display='block';
   unlockError.append(link);
  }
  unlockError.hidden = false;
 } finally { unlocking = false;resetUnlock(); }
};

// A cumulative total per visit makes repeated or out-of-order updates safe.
let visit = null, lastTick = 0, lastInput = 0, counting = false;
const idleLimit = 60_000;
function sampleTime(now=performance.now()) {
 if (visit && counting) {
  const until = playing ? now : Math.min(now,lastInput+idleLimit);
  visit.activeMs += Math.max(0,Math.min(15_000,until-lastTick));
 }
 lastTick = now;
 counting = !document.hidden && document.hasFocus();
}
function sendVisit(){
 if (!visit) return;
 activityFetch('/api/visit',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},
  body:JSON.stringify({...visit,activeMs:Math.round(visit.activeMs)})}).catch(()=>{});
}
function recordLesson(id,keep) {
 if(!keep){window.motionAnalytics?.pageview(id,data[id].title,groupFor(id).name);trackActivity('lesson_viewed',id);}
 if (!unlocked || (keep && visit?.lesson===id)) return;
 sampleTime();sendVisit();
 lastInput=lastTick;
 visit={id:crypto.randomUUID(),lesson:id,activeMs:0};
 sendVisit();
}
{
 for (const event of ['pointerdown','keydown','scroll','pointermove']) {
  document.addEventListener(event,()=>{sampleTime();lastInput=lastTick;},{capture:true,passive:true});
 }
 for (const event of ['blur','focus','pagehide','pageshow']) {
  window.addEventListener(event,()=>{sampleTime();if(event==='focus'||event==='pageshow')lastInput=lastTick;sendVisit();});
 }
 document.addEventListener('visibilitychange',()=>{sampleTime();if(!document.hidden)lastInput=lastTick;sendVisit();});
 setInterval(()=>{if(!document.hidden && document.hasFocus()){sampleTime();if(playing || lastTick-lastInput<idleLimit+15_000)sendVisit();}},10_000);
}

function trackActivity(event,lesson=current){
 activityFetch('/api/event',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({event,lesson})}).catch(()=>{});
}
document.addEventListener('click',event=>{
 const button=event.target.closest('button');
 if(button?.id==='play'&&playing || button?.id==='labPlay'&&button.classList.contains('is-playing'))trackActivity('demo_played');
 if(button?.matches('[data-choice]'))trackActivity('parameter_changed');
});
document.addEventListener('change',event=>{
 if(event.target.matches('[data-param],[data-choice],#labEase,#labTransition,#labDuration,#labStagger,#labReduced'))trackActivity('parameter_changed');
});
document.addEventListener('pointerdown',event=>{
 if(event.target.closest('#stage.drag')&&event.target.tagName.toLowerCase()==='rect')trackActivity('demo_dragged');
});
