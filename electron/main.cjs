const { shell, app, BrowserWindow, dialog, ipcMain } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { randomBytes, createHash } = require('crypto');
const { pipeline } = require('stream');
const media = new Map();
const token = randomBytes(24).toString('hex');
let baseURL;


const CONFIG_DIR = path.join(app.getPath('appData'), 'ZHD2');
const libraryFile=path.join(CONFIG_DIR,'library.json');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');
const DIST_DIR = path.join(__dirname, '..', 'dist');
const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.m4a', '.aac']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mkv', '.mov', '.avi', '.m4v']);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

let mainWindow = null;
let staticServer = null;

function ensureConfigDir() {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
}

function startDistServer() {
  return new Promise((resolve) => {
    staticServer = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if(reqUrl.pathname.startsWith('/media/')){
 const entry=media.get(reqUrl.pathname.split('/').pop());
 if(reqUrl.searchParams.get('token')!==token||!entry){res.writeHead(404);return res.end()}
 try{const size=fs.statSync(entry.path).size;const range=req.headers.range;let start=0,end=size-1;
 if(range){const m=/^bytes=(\d+)-(\d*)$/.exec(range);if(!m){res.writeHead(416);return res.end()}start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end;if(start>end){res.writeHead(416);return res.end()}}
 const types={'.mp3':'audio/mpeg','.flac':'audio/flac','.wav':'audio/wav','.ogg':'audio/ogg','.opus':'audio/ogg','.m4a':'audio/mp4','.aac':'audio/aac','.mp4':'video/mp4','.webm':'video/webm','.mkv':'video/x-matroska','.mov':'video/quicktime'};
 res.writeHead(range?206:200,{'Content-Type':types[entry.ext]||'application/octet-stream','Accept-Ranges':'bytes','Content-Length':end-start+1,...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})});pipeline(fs.createReadStream(entry.path,{start,end}),res,()=>{});return;
 }catch{res.writeHead(404);return res.end()}
 }
 const relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      let filePath = path.join(DIST_DIR, relPath || 'index.html');

      if (!path.resolve(filePath).startsWith(path.resolve(DIST_DIR)+path.sep) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });

    staticServer.listen(0, '127.0.0.1', () => {
      const address = staticServer.address();
      baseURL=`http://127.0.0.1:${address.port}`; resolve(baseURL);
    });
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0b0b0d',
    title: 'ZHD2 Media Player',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  const devUrl = process.env.ZHD2_DEV_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    const localUrl = await startDistServer();
    await mainWindow.loadURL(localUrl);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  ensureConfigDir();
  void createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC: Native Windows Folder Picker
ipcMain.handle('zhd2:select-folder', async (_event, title) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: title || 'Select Folder',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

// IPC: Save %APPDATA%\ZHD2\config.json
ipcMain.handle('zhd2:save-config', async (_event, config) => {
  try {
    ensureConfigDir();
    fs.writeFileSync(CONFIG_FILE+'.tmp', JSON.stringify(config, null, 2), 'utf8'); fs.renameSync(CONFIG_FILE+'.tmp',CONFIG_FILE); if(config.onlineMetadata===false){enrichmentGeneration++;publish({...metadataStatus,running:false,current:''})}
    return { ok: true, path: CONFIG_FILE };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
});

// IPC: Load %APPDATA%\ZHD2\config.json
ipcMain.handle('zhd2:load-config', async () => {
  try {
    if (!fs.existsSync(CONFIG_FILE)) return null;
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return null;
  }
});

// IPC: Scan local Windows folder for audio and video files
ipcMain.handle('zhd2:scan-media-folder', async (_event, folderPath) => {
  const found = [];
  function walk(dir, depth) {
    if (depth > 3 || !fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (AUDIO_EXTS.has(ext) || VIDEO_EXTS.has(ext)) {
          const stat = fs.statSync(fullPath);
          found.push({
            name: entry.name,
            path: fullPath,
            size: stat.size,
            ext,
            type: VIDEO_EXTS.has(ext) ? 'video' : 'audio',
          });
        }
      }
    }
  }
  walk(folderPath, 0);
  return found;
});

function readLibrary(){try{return JSON.parse(fs.readFileSync(libraryFile,'utf8'))}catch{return {folders:[app.getPath('music'),app.getPath('videos')],excluded:[]}}}
function writeLibrary(value){ensureConfigDir();fs.writeFileSync(libraryFile+'.tmp',JSON.stringify(value));fs.renameSync(libraryFile+'.tmp',libraryFile)}
let scanQueue=Promise.resolve();
let enrichmentGeneration=0;
const {lookup}=require('./metadata.cjs');
let lastItems=[], metadataQueue=Promise.resolve();
let metadataStatus={running:false,total:0,processed:0,updated:0,incomplete:0,errors:0,current:''};
function publish(status){metadataStatus=status;if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send('zhd2:metadata-status',status)}
function enabled(){try{return JSON.parse(fs.readFileSync(CONFIG_FILE,'utf8')).onlineMetadata!==false}catch{return true}}
function scheduleMetadata(items,force=false){
 const generation=++enrichmentGeneration;
 const overrides=manualEdits();
 const tracks=items.filter(i=>i.type==='audio'&&!overrides[i.id]);
 publish({running:true,total:tracks.length,processed:0,updated:0,incomplete:0,errors:0,current:''});
 metadataQueue=metadataQueue.catch(()=>{}).then(async()=>{
 if(generation!==enrichmentGeneration)return;
 if(!enabled()){publish({...metadataStatus,running:false});return}
 const covers=new Map();
 for(const item of tracks){if(item.artwork&&item.album!=='Unknown album')covers.set(JSON.stringify([item.artist,item.album]),item.artwork)}
 for(const item of tracks){
 if(generation!==enrichmentGeneration||!mainWindow||mainWindow.isDestroyed())return;
 publish({...metadataStatus,current:item.artist+' / '+item.title});
 let patch={},error=false;
 const key=JSON.stringify([item.artist,item.album]);
 if(!item.artwork&&item.album!=='Unknown album'&&covers.has(key))patch.artwork=covers.get(key);
 try{let result;for(let attempt=0;attempt<2;attempt++){try{result=await lookup({...item,...patch},path.join(CONFIG_DIR,'metadata-cache'),force);break}catch(e){if(attempt||generation!==enrichmentGeneration)throw e;await new Promise(r=>setTimeout(r,3000))}}Object.assign(patch,result)}catch{error=true}
 if(generation!==enrichmentGeneration||!mainWindow||mainWindow.isDestroyed())return;
 if(manualEdits()[item.id])continue;
 const merged={...item,...patch};if(merged.artwork&&merged.album!=='Unknown album')covers.set(JSON.stringify([merged.artist,merged.album]),merged.artwork);
 if(Object.keys(patch).length){mainWindow.webContents.send('zhd2:metadata',{id:item.id,patch});Object.assign(item,patch)}
 publish({...metadataStatus,processed:metadataStatus.processed+1,updated:metadataStatus.updated+Number(Object.keys(patch).length>0),incomplete:metadataStatus.incomplete+Number(!merged.artwork||!merged.year||/^Unknown/i.test(merged.album)||/^Unknown/i.test(merged.genre)||/^Unknown/i.test(merged.artist)),errors:metadataStatus.errors+Number(error)});
 }
 if(generation===enrichmentGeneration)publish({...metadataStatus,running:false,current:''});
 });
}
ipcMain.handle('zhd2:metadata-refresh',()=>{if(!enabled()||metadataStatus.running)return false;scheduleMetadata(lastItems,true);return true});
ipcMain.handle('zhd2:metadata-status',()=>metadataStatus);

async function scanLibrary(add){
 const state=readLibrary();if(add&&!state.folders.includes(add))state.folders.push(add);writeLibrary(state);
 const {parseFile}=await import('music-metadata');const found=[];const seen=new Set();
 async function walk(dir){let entries;try{entries=await fs.promises.readdir(dir,{withFileTypes:true})}catch{return}
 for(const e of entries){const file=path.join(dir,e.name);if(e.isSymbolicLink())continue;if(e.isDirectory()){await walk(file);continue}const ext=path.extname(file).toLowerCase();if(!e.isFile()||(!AUDIO_EXTS.has(ext)&&!VIDEO_EXTS.has(ext)&&ext!=='.opus'))continue;
 const id='native-'+createHash('sha256').update(file.toLowerCase()).digest('hex');if(seen.has(id)||state.excluded.includes(id))continue;seen.add(id);
 try{const stat=await fs.promises.stat(file);let m;try{m=await parseFile(file,{duration:true})}catch{}const c=m?.common||{},f=m?.format||{},pic=c.picture?.[0];const type=VIDEO_EXTS.has(ext)?'video':'audio';const name=path.basename(file,ext);const parts=name.split(' - ');media.set(id,{path:file,ext});
 const artwork=pic&&/^image\/(jpeg|png|webp|gif)$/.test(pic.format)&&pic.data.length<3000000?'data:'+pic.format+';base64,'+Buffer.from(pic.data).toString('base64'):'';
 found.push({id,title:c.title|| (parts.length>1?parts.slice(1).join(' - '):name),artist:c.artist||(parts.length>1?parts[0]:'Unknown artist'),album:c.album||'Unknown album',genre:c.genre?.join(', ')||'Unknown',year:c.year||0,duration:f.duration||0,type,format:ext.slice(1).toUpperCase(),bitrate:f.bitrate?Math.round(f.bitrate/1000)+' kbps':'Unknown',artwork,source:'local',objectUrl:baseURL+'/media/'+id+'?token='+token,fileName:e.name,fileSize:stat.size,folderName:path.basename(dir),addedAt:stat.mtimeMs});
 }catch{}
 }}
 for(const dir of state.folders)await walk(dir);const edits=manualEdits();return found.map(item=>({...item,...edits[item.id]}));
}
ipcMain.handle('zhd2:library',(_e,add)=>{const next=scanQueue.then(()=>scanLibrary(typeof add==='string'?add:null));scanQueue=next.catch(()=>{});return next.then(items=>{lastItems=items;setTimeout(()=>{if(lastItems===items&&enabled())scheduleMetadata(items)},1000);return items})});
ipcMain.handle('zhd2:exclude',(_e,id)=>{const state=readLibrary();if(!state.excluded.includes(id))state.excluded.push(id);writeLibrary(state);media.delete(id)});

ipcMain.handle('zhd2:fullscreen',()=>{if(!mainWindow||mainWindow.isDestroyed())return false;mainWindow.setFullScreen(!mainWindow.isFullScreen());return mainWindow.isFullScreen()});
ipcMain.handle('zhd2:spotify',(_e,query)=>{if(typeof query!=='string'||!query.trim()||query.length>500)return;return shell.openExternal('https://open.spotify.com/search/'+encodeURIComponent(query))});

const editsFile=path.join(CONFIG_DIR,'manual-metadata.json');
function manualEdits(){try{return JSON.parse(fs.readFileSync(editsFile,'utf8'))}catch(e){if(e.code==='ENOENT')return {};throw e}}
ipcMain.handle('zhd2:edit-metadata',(_e,ids,patch)=>{
 if(!Array.isArray(ids)||!ids.length||ids.length>10000||!patch||typeof patch!=='object')throw Error('Invalid edit');
 const clean={};for(const key of ['title','artist','album','genre'])if(typeof patch[key]==='string'&&patch[key].length<=500)clean[key]=patch[key].trim();
 if(Number.isInteger(patch.year)&&patch.year>=0&&patch.year<=9999)clean.year=patch.year;
 if(typeof patch.artwork==='string'&&patch.artwork.length<=4000000&&(patch.artwork===''||/^data:image[/](png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(patch.artwork)))clean.artwork=patch.artwork;
 if(!Object.keys(clean).length)throw Error('No valid metadata');
 const targets=ids.map(id=>lastItems.find(i=>i.id===id&&i.type==='audio'));if(targets.some(i=>!i))throw Error('Track unavailable');
 const edits=manualEdits();for(const item of targets)edits[item.id]={...edits[item.id],...clean};
 ensureConfigDir();fs.writeFileSync(editsFile+'.tmp',JSON.stringify(edits));fs.renameSync(editsFile+'.tmp',editsFile);
 for(const item of targets){Object.assign(item,clean);mainWindow?.webContents.send('zhd2:metadata',{id:item.id,patch:clean})}return true;
});

const deviceSync=require('./device-sync.cjs');
ipcMain.handle('zhd2:devices',()=>deviceSync.devices());
ipcMain.handle('zhd2:sync-device',(_e,id,ids)=>deviceSync.sync(id,ids,lastItems,media));
