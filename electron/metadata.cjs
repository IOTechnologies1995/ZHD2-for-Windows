const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const known=s=>s&&!/^unknown( artist| album)?$/i.test(s);
const quote=s=>'"'+String(s).replace(/[\\"]/g,'\\$&')+'"';
const agent='ZHD2/2.2.0 ( https://github.com/IOTechnologies1995/ZHD2-for-Windows )';
let nextRequest=0;
async function lookup(item,dir,force=false){
 if(item.type!=='audio'||!known(item.artist)||!item.title)return {};
 if(item.artwork&&known(item.album)&&known(item.genre)&&item.year)return {};
 const key=crypto.createHash('sha256').update(JSON.stringify([item.title,item.artist,item.album])).digest('hex');
 const file=path.join(dir,key+'.json');
 try{const cached=JSON.parse(await fs.promises.readFile(file,'utf8'));if((!force||cached.patch.artwork)&&Date.now()-cached.time< (Object.keys(cached.patch).length?90:7)*86400000)return cached.patch}catch{}
 await new Promise(r=>setTimeout(r,Math.max(0,nextRequest-Date.now())));nextRequest=Date.now()+1150;
 const q='recording:'+quote(item.title)+' AND artist:'+quote(item.artist)+(known(item.album)?' AND release:'+quote(item.album):'');
 const response=await fetch('https://musicbrainz.org/ws/2/recording?fmt=json&limit=10&query='+encodeURIComponent(q),{headers:{'User-Agent':agent},signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('MusicBrainz '+response.status);
 const data=await response.json();
 const candidates=(data.recordings||[]).filter(r=>r.score>=95&&normalize(r.title)===normalize(item.title)&&normalize((r['artist-credit']||[]).map(a=>a.name+(a.joinphrase||'')).join(''))===normalize(item.artist)&&(!item.duration||!r.length||Math.abs(r.length/1000-item.duration)<8));
 const releases=candidates.flatMap(r=>(r.releases||[]).map(rel=>({r,rel}))).filter(({rel})=>known(item.album)?normalize(rel.title)===normalize(item.album):rel.status==='Official');
 const albums=new Set(releases.map(({rel})=>normalize(rel.title)));
 const patch={};
 if(releases.length&&(known(item.album)||albums.size===1)){
 const {r,rel}=releases[0];if(!known(item.album))patch.album=rel.title;
 if(!item.year&&/^\d{4}/.test(rel.date||''))patch.year=Number(rel.date.slice(0,4));
 if(!known(item.genre)&&r.tags?.length)patch.genre=r.tags.sort((a,b)=>b.count-a.count)[0].name;
 if(!item.artwork&&/^[a-f0-9-]{36}$/i.test(rel.id)){
 let art=await fetch('https://coverartarchive.org/release/'+rel.id+'/front-500',{headers:{'User-Agent':agent},signal:AbortSignal.timeout(15000)});
 if(art.status===404&&/^[a-f0-9-]{36}$/i.test(rel['release-group']?.id||''))art=await fetch('https://coverartarchive.org/release-group/'+rel['release-group'].id+'/front-500',{headers:{'User-Agent':agent},signal:AbortSignal.timeout(15000)});
 if(art.ok&&/^image\/(jpeg|png|webp)$/.test(art.headers.get('content-type')||'')){
 const bytes=Buffer.from(await art.arrayBuffer());if(bytes.length<3000000)patch.artwork='data:'+art.headers.get('content-type')+';base64,'+bytes.toString('base64');
 }else if(art.status!==404)throw Error('Cover art '+art.status);
 }
 }
 await fs.promises.mkdir(dir,{recursive:true});await fs.promises.writeFile(file,JSON.stringify({time:Date.now(),patch}));return patch;
}
module.exports={lookup};
