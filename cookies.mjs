// Production sessions must survive inside an approved cross-site iframe.
// Partitioning isolates each embedding site's cookies; no Domain shares them.
export function sessionCookie(name,value,maxAge,deployed){
 return name+'='+value+'; Path=/; HttpOnly; Max-Age='+maxAge+(deployed?'; SameSite=None; Secure; Partitioned':'; SameSite=Lax');
}
