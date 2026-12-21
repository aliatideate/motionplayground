import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionCookie} from '../cookies.mjs';
test('production session and visitor cookies support isolated cross-site embedding',()=>{
 for(const name of ['motion_session','motion_visitor']){
  const cookie=sessionCookie(name,'opaque-value',100,true);
  for(const attribute of ['Path=/','HttpOnly','Max-Age=100','SameSite=None','Secure','Partitioned'])assert.ok(cookie.includes(attribute));
  assert.ok(!cookie.includes('Domain='));
 }
 const local=sessionCookie('motion_session','',0,false);
 assert.ok(local.includes('SameSite=Lax'));assert.ok(local.includes('Max-Age=0'));assert.ok(!local.includes('Secure'));
});
