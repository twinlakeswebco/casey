export const LOCAL = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
export function cleanServer(value){
  const url=new URL(value.trim()||location.origin);
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Enter a server origin, for example http://localhost:8766.');
  if(url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&location.protocol==='https:')throw Error('From Cloudflare Pages, use HTTPS for a remote server. For LAN HTTP, open the server’s local app directly.');
  return url.origin;
}
export async function request(server,token,path,options={}){
  const headers=new Headers(options.headers);
  if(token)headers.set('Authorization','Bearer '+token);
  let res;
  try{res=await fetch(server+path,{...options,headers,cache:'no-store',credentials:'omit'});}
  catch(e){if(e.name==='AbortError')throw e;throw Error('Cannot reach your PlayPart server. Start the local service, verify the address/token, and allow local-network access if prompted.')}
  if(!res.ok){
    const data=await res.json().catch(()=>({}));
    throw Error(data.detail||'Server returned HTTP '+res.status);
  }
  return res;
}
