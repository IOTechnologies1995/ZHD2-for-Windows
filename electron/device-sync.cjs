const fs=require('node:fs/promises');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {randomUUID,createHash}=require('node:crypto');
const {createReadStream}=require('node:fs');
const exec=promisify(execFile);
async function devices(){
 if(process.platform!=='win32')return [];
 const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2' | Select-Object DeviceID,VolumeName,VolumeSerialNumber,Size,FreeSpace | ConvertTo-Json -Compress"],{timeout:15000,windowsHide:true});
 const raw=stdout.trim();if(!raw)return [];
 return [].concat(JSON.parse(raw)).filter(d=>/^[A-Z]:$/i.test(d.DeviceID)&&d.VolumeSerialNumber).map(d=>({id:d.DeviceID+'|'+d.VolumeSerialNumber,root:d.DeviceID+'\\',name:d.VolumeName||d.DeviceID,capacity:Number(d.Size),free:Number(d.FreeSpace)}));
}
const safe=s=>{let n=String(s||'Unknown').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,90);if(!n||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(n))n='_'+n;return n};
async function hash(p){const h=createHash('sha256');for await(const chunk of createReadStream(p))h.update(chunk);return h.digest('hex')}
async function directory(root,parts){let dir=root;for(const part of parts){dir=path.join(dir,part);try{await fs.mkdir(dir)}catch(e){if(e.code!=='EEXIST')throw e}const s=await fs.lstat(dir);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Unsafe destination directory');const real=await fs.realpath(dir);if(!real.toLowerCase().startsWith(root.toLowerCase()))throw Error('Destination escaped device')}return dir}
let busy=false;
async function sync(deviceId,ids,items,media){
 if(busy)throw Error('Transfer already running');
 if(!Array.isArray(ids)||!ids.length||ids.length>10000)throw Error('Invalid selection');
 busy=true;const results=[];
 try{for(const id of new Set(ids)){let temp;try{
 const d=(await devices()).find(x=>x.id===deviceId);if(!d)throw Error('Device disconnected');
 const item=items.find(i=>i.id===id&&i.type==='audio');const source=media.get(id);if(!item||!source)throw Error('Track unavailable');
 const stat=await fs.stat(source.path);if(stat.size*2>d.free)throw Error('Insufficient space for verified transfer');
 const root=await fs.realpath(d.root);const dir=await directory(root,['Music',safe(item.artist),safe(item.album)]);
 const dest=path.join(dir,safe(path.basename(source.path,source.ext))+source.ext);
 try{const existing=await fs.lstat(dest);if(existing.isFile()&&!existing.isSymbolicLink()&&existing.size===stat.size&&await hash(dest)===await hash(source.path)){results.push({id,status:'duplicate'});continue}throw Error('Destination exists; not overwritten')}catch(e){if(e.code!=='ENOENT')throw e}
 temp=path.join(dir,'.zhd2-'+randomUUID()+'.partial');await fs.copyFile(source.path,temp,1);
 if(await hash(temp)!==await hash(source.path))throw Error('Verification failed');
 if(!(await devices()).some(x=>x.id===deviceId))throw Error('Device disconnected');
 await fs.copyFile(temp,dest,1);if(await hash(dest)!==await hash(temp))throw Error('Final copy verification failed');await fs.unlink(temp);temp=undefined;results.push({id,status:'copied'});
 }catch(e){if(temp){try{if((await devices()).some(x=>x.id===deviceId))await fs.unlink(temp)}catch{}}results.push({id,status:'error',message:String(e.message||e)})}}return results}finally{busy=false}
}
module.exports={devices,sync};
