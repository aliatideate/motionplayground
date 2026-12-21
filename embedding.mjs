// Allow only explicitly configured HTTPS parent origins; keep owner access unframed.
export function embeddingHeaders(value='') {
 const origins=[...new Set(value.split(/[,\s]+/).filter(Boolean).map(origin=>{
  const url=new URL(origin);
  if(origin.includes('*') || url.protocol!=='https:' || url.origin!==origin || url.username || url.password)throw new Error('EMBED_ORIGINS must contain exact HTTPS origins without paths or wildcards.');
  return url.origin;
 }))];
 return origins.length
  ? {'Content-Security-Policy':"frame-ancestors 'self' "+origins.join(' ')}
  : {'Content-Security-Policy':"frame-ancestors 'none'",'X-Frame-Options':'DENY'};
}
