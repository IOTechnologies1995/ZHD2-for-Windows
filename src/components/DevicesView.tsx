import {useEffect,useState} from 'react';
import {MediaItem,Zhd2DesktopBridge} from '../types';
type Device=Awaited<ReturnType<Zhd2DesktopBridge['devices']>>[number];
export function DevicesView({items}:{items:MediaItem[]}){
 const [devices,setDevices]=useState<Device[]>([]),[selected,setSelected]=useState(''),[ids,setIds]=useState<string[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[query,setQuery]=useState('');
 const desktop=window.zhd2Desktop;
 useEffect(()=>{if(!desktop)return;let active=true;let running=false;const refresh=async()=>{if(running)return;running=true;try{const list=await desktop.devices();if(active)setDevices(list)}catch(e){if(active)setNotice(String(e))}finally{running=false}};void refresh();const timer=window.setInterval(refresh,5000);return()=>{active=false;window.clearInterval(timer)}},[desktop]);
 const device=devices.find(d=>d.id===selected);
 const tracks=items.filter(i=>i.type==='audio'&&(i.title+' '+i.artist+' '+i.album).toLowerCase().includes(query.toLowerCase()));
 const gb=(n:number)=>(n/1073741824).toFixed(2)+' GiB';
 return <div className="h-full overflow-auto p-8 flex flex-col gap-4"><h1 className="text-5xl font-light">devices</h1><p>Copy music to removable USB storage. MTP and legacy Zune devices are not supported by this transfer engine.</p>
 <select className="bg-[var(--zhd-surface)] p-3" disabled={busy} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select a removable player</option>{devices.map(d=><option key={d.id} value={d.id}>{d.name} ({d.root})</option>)}</select>
 {device&&<p>{gb(device.free)} free of {gb(device.capacity)}</p>}
 <input className="bg-[var(--zhd-surface)] p-3" placeholder="Filter songs, artists or albums" value={query} onChange={e=>setQuery(e.target.value)}/>
 <div className="flex gap-4"><button disabled={busy} onClick={()=>setIds(prev=>Array.from(new Set([...prev,...tracks.map(i=>i.id)])))}>Select visible tracks</button><button disabled={busy} onClick={()=>setIds([])}>Clear selection</button></div>
 <div className="max-h-[45vh] overflow-auto">{tracks.map(i=><label key={i.id} className="flex gap-3 p-2 border-b border-[var(--zhd-border)]"><input type="checkbox" disabled={busy} checked={ids.includes(i.id)} onChange={e=>setIds(prev=>e.target.checked?[...prev,i.id]:prev.filter(id=>id!==i.id))}/><span>{i.title} · {i.artist} · {i.album}</span></label>)}</div>
 <button className="bg-[var(--zhd-accent)] text-[var(--zhd-accent-fg)] p-3" disabled={!device||!ids.length||busy} onClick={async()=>{if(!desktop||!device)return;setBusy(true);setNotice('Copying tracks…');try{const result=await desktop.syncDevice(device.id,ids);setNotice(result.filter(r=>r.status==='copied').length+' copied, '+result.filter(r=>r.status==='duplicate').length+' duplicates, '+result.filter(r=>r.status==='error').length+' errors. '+result.filter(r=>r.status==='error').slice(0,3).map(r=>r.message).join('; '))}catch(e){setNotice(String(e))}finally{setBusy(false)}}}>{busy?'Copying…':'Copy '+ids.length+' selected tracks'}</button><p role="status">{notice}</p><p className="text-xs">Existing files are never overwritten. Original files and their tags are unchanged.</p></div>
}
