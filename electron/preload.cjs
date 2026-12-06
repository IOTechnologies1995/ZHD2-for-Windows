const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('zhd2Desktop', {
  toggleFullscreen:()=>ipcRenderer.invoke('zhd2:fullscreen'),
  spotify:query=>ipcRenderer.invoke('zhd2:spotify',query),
  refreshMetadata:()=>ipcRenderer.invoke('zhd2:metadata-refresh'),
  metadataStatus:()=>ipcRenderer.invoke('zhd2:metadata-status'),
  onMetadataStatus:fn=>{const cb=(_e,v)=>fn(v);ipcRenderer.on('zhd2:metadata-status',cb);return ()=>ipcRenderer.removeListener('zhd2:metadata-status',cb)},
  onMetadata: (fn) => {const cb=(_e,value)=>fn(value);ipcRenderer.on('zhd2:metadata',cb);return ()=>ipcRenderer.removeListener('zhd2:metadata',cb)},
  editMetadata:(ids,patch)=>ipcRenderer.invoke('zhd2:edit-metadata',ids,patch),
  devices:()=>ipcRenderer.invoke('zhd2:devices'),
  syncDevice:(id,ids)=>ipcRenderer.invoke('zhd2:sync-device',id,ids),
  library: (folder) => ipcRenderer.invoke('zhd2:library', folder),
  exclude: (id) => ipcRenderer.invoke('zhd2:exclude', id),
  isDesktop: true,
  platform: process.platform,
  selectFolder: (title) => ipcRenderer.invoke('zhd2:select-folder', title),
  saveConfig: (config) => ipcRenderer.invoke('zhd2:save-config', config),
  loadConfig: () => ipcRenderer.invoke('zhd2:load-config'),
  scanMediaFolder: (folderPath) => ipcRenderer.invoke('zhd2:scan-media-folder', folderPath),
});
