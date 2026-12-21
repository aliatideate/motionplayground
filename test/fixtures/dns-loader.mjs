import {registerHooks} from 'node:module';
// Keep the integration test independent of external DNS and email services.
registerHooks({resolve(specifier,context,next){
 if(specifier==='node:dns/promises'&&context.parentURL?.endsWith('/email-verification.mjs'))return {url:'data:text/javascript,export async function resolveMx(domain){return domain===%22no-mail.learning.org%22?[]:[{exchange:%22mx.learning.org%22,priority:10}]}',shortCircuit:true};
 return next(specifier,context);
}});
