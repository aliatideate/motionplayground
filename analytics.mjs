import {PostHog} from 'posthog-node';

const token=process.env.POSTHOG_PROJECT_TOKEN;
const host=process.env.POSTHOG_HOST;
if(process.env.NODE_ENV!=='production'&&!process.env.RAILWAY_ENVIRONMENT){
 for(const name of ['POSTHOG_PROJECT_TOKEN','POSTHOG_HOST'])if(!process.env[name])console.warn(name+' variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once '+name+' is configured');
}
export const analyticsEnvironment=process.env.NODE_ENV==='production'||process.env.RAILWAY_ENVIRONMENT?'production':'development';
const client=token&&host?new PostHog(token,{host,flushAt:10,flushInterval:5000,disableGeoip:true,enableExceptionAutocapture:true,logs:{serviceName:'motion-playground',environment:analyticsEnvironment}}):null;
client?.on('error',()=>console.error('PostHog delivery failed.'));

// Dedicated PostHog Logs channel: only lines passed to log() are exported, not console output.
export function log(level,body,attributes={}){
 try{client?.logger[level](body,attributes);}catch{}
}

export function capture(distinctId,event,properties={}){
 client?.capture({distinctId,event,properties:{...properties,app:'motion_playground',environment:analyticsEnvironment,...(distinctId.startsWith('motion:visitor:')?{$process_person_profile:false}:{})}});
}
export function captureError(error,distinctId){
 client?.captureException(error,{distinctId,properties:{app:'motion_playground',environment:analyticsEnvironment}});
}
export function identify(distinctId,person,anonymousId){
 client?.identify({distinctId,properties:{$set:{name:person.name,email:person.email},...(anonymousId?{$anon_distinct_id:anonymousId}:{})}});
}
export async function shutdownAnalytics(){try{await client?.shutdown(3000);}catch{}}
