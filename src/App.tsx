/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioPipeline } from './audio/audioPipeline';
import { getOrGenerateSynthTrackUrl } from './audio/synthEngine';
import { DevicesView } from './components/DevicesView';
import { CustomizeView } from './components/CustomizeView';
import { EqualizerView } from './components/EqualizerView';
import { LibraryView } from './components/LibraryView';
import { NowPlayingView } from './components/NowPlayingView';
import { QuickplayHub } from './components/QuickplayHub';
import { ScreensaverOverlay } from './components/ScreensaverOverlay';
import { TopBar } from './components/TopBar';
import { TransportBar } from './components/TransportBar';
import { BUILTIN_MEDIA, EQ_PRESETS } from './data/library';
import { getColorScheme } from './data/themes';
import {
  deleteLocalMediaItem,
  loadConfig,
  loadLocalMediaItems,
  saveConfig,
  saveLocalMediaFile,
} from './storage/localStore';
import { MediaItem, NavSection, RepeatMode, ZhdConfig } from './types';
import { extractFilesFromFileList, ImportedFileEntry } from './utils/folderImport';

export default function App() {
  const [config, setConfig] = useState<ZhdConfig>(() => loadConfig());
  const [metadataStatus,setMetadataStatus]=useState<import('./types').MetadataStatus>({running:false,total:0,processed:0,updated:0,incomplete:0,errors:0,current:''});
  useEffect(()=>{const d=window.zhd2Desktop;if(!d)return;const off=d.onMetadataStatus(setMetadataStatus);void d.metadataStatus().then(setMetadataStatus);return off},[]);
  const [hydrated,setHydrated]=useState(false);
  const [libraryReady,setLibraryReady]=useState(false);
  const [localItems, setLocalItems] = useState<MediaItem[]>([]);
  const [activeSection, setActiveSection] = useState<NavSection>('quickplay');
  const [editItem,setEditItem]=useState<MediaItem|null>(null);
  const [editAlbum,setEditAlbum]=useState(false);
  const [editError,setEditError]=useState('');
  const [editBusy,setEditBusy]=useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const mediaItems = useMemo(() => [...localItems, ...BUILTIN_MEDIA], [localItems]);

  const [currentId, setCurrentId] = useState<string>(BUILTIN_MEDIA[0].id);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(BUILTIN_MEDIA[0].duration);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');

  // Screensaver state + idle countdown on Now Playing screen
  const [screensaverActive, setScreensaverActive] = useState(false);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const loadedMediaKeyRef = useRef<string>('');
  const noticeTimerRef = useRef<number | null>(null);

  const currentItem = useMemo(
    () => mediaItems.find((m) => m.id === currentId) ?? BUILTIN_MEDIA[0],
    [mediaItems, currentId]
  );

  const scheme = useMemo(() => getColorScheme(config.colorSchemeId), [config.colorSchemeId]);

  const usesVideoElement = currentItem.type === 'video' && currentItem.source === 'local';

  // Ensure webkitdirectory / directory attributes are applied to the hidden folder input
  useEffect(() => {
    const input = folderInputRef.current;
    if (!input) return;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  }, []);

  useEffect(() => {
    const desktop=window.zhd2Desktop;
    if(desktop?.isDesktop){
      void desktop.loadConfig().then(cfg=>{if(cfg)setConfig(prev=>({...prev,...cfg}))}).finally(()=>setHydrated(true));
      void desktop.library().then(setLocalItems).catch(e=>setImportNotice('Library scan failed: '+String(e))).finally(()=>setLibraryReady(true));
    }else{setHydrated(true);void loadLocalMediaItems().then(setLocalItems).finally(()=>setLibraryReady(true))}
  },[]);
  useEffect(()=>{if(hydrated)saveConfig(config)},[config,hydrated]);
  useEffect(()=>window.zhd2Desktop?.onMetadata(({id,patch})=>setLocalItems(prev=>prev.map(item=>item.id===id?{...item,...patch}:item))),[]);

  // Apply Zune/Metro Theme CSS Custom Properties and dark/light class
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.visualStyle=config.visualStyle||'hd';
    if (config.surfaceMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    root.style.setProperty('--zhd-accent', scheme.accent);
    root.style.setProperty('--zhd-accent-hover', scheme.accentHover);
    root.style.setProperty('--zhd-accent-fg', scheme.accentFg);
    root.style.setProperty('--zhd-radius', config.cornerStyle === 'sharp' ? '0px' : '4px');

    if (config.surfaceMode === 'dark' && scheme.darkBgTint && scheme.darkSurfaceTint) {
      root.style.setProperty('--zhd-bg', scheme.darkBgTint);
      root.style.setProperty('--zhd-surface', scheme.darkSurfaceTint);
    } else {
      root.style.removeProperty('--zhd-bg');
      root.style.removeProperty('--zhd-surface');
    }
  }, [config.surfaceMode, config.cornerStyle, config.visualStyle, scheme]);

  // Keep Web Audio 10-Band EQ synced with state
  useEffect(() => {
    audioPipeline.updateEq(
      config.eqEnabled,
      config.eqBands,
      config.preampDb,
      config.stereoBalance
    );
  }, [config.eqEnabled, config.eqBands, config.preampDb, config.stereoBalance]);

  const showImportNotice = useCallback((message: string) => {
    setImportNotice(message);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setImportNotice(null);
    }, 4000);
  }, []);

  const updateConfig = useCallback((patch: Partial<ZhdConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const getActiveMediaElement = useCallback((): HTMLMediaElement | null => {
    return usesVideoElement ? videoRef.current : audioRef.current;
  }, [usesVideoElement]);

  // Sync media source when currentItem changes
  useEffect(() => {
    const key = `${currentItem.id}-${currentItem.source}-${usesVideoElement ? 'vid' : 'aud'}`;
    if (loadedMediaKeyRef.current === key) return;

    // Pause inactive element
    if (usesVideoElement && audioRef.current) {
      audioRef.current.pause();
    } else if (!usesVideoElement && videoRef.current) {
      videoRef.current.pause();
    }

    const targetEl = usesVideoElement ? videoRef.current : audioRef.current;
    if (!targetEl) {
      loadedMediaKeyRef.current = '';
      return;
    }

    let srcUrl = '';
    if (currentItem.source === 'local' && currentItem.objectUrl) {
      srcUrl = currentItem.objectUrl;
    } else {
      srcUrl = getOrGenerateSynthTrackUrl(
        currentItem.synthPreset ?? 0,
        currentItem.duration || 48
      );
    }

    loadedMediaKeyRef.current = key;
    targetEl.src = srcUrl;
    targetEl.volume = isMuted ? 0 : config.volume;
    targetEl.load();
    setCurrentTime(0);
    setDuration(currentItem.duration);

    if (isPlaying) {
      audioPipeline.attachElement(targetEl);
      audioPipeline.ensureContext();
      void targetEl.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, [currentItem, usesVideoElement, activeSection, isPlaying, isMuted, config.volume]);

  // Sync volume & mute to both elements
  useEffect(() => {
    const vol = isMuted ? 0 : config.volume;
    if (audioRef.current) audioRef.current.volume = vol;
    if (videoRef.current) videoRef.current.volume = vol;
  }, [config.volume, isMuted]);

  const handleSelectTrack = useCallback(
    (item: MediaItem, openNowPlaying = false) => {
      setCurrentId(item.id);
      setIsPlaying(true);
      setScreensaverActive(false);
      lastActivityRef.current = Date.now();
      if (openNowPlaying || item.type === 'video') {
        setActiveSection('now-playing');
      }
      setConfig((prev) => ({
        ...prev,
        recentIds: [item.id, ...prev.recentIds.filter((id) => id !== item.id)].slice(0, 8),
      }));
    },
    []
  );

  const handleNext = useCallback(() => {
    if (mediaItems.length === 0) return;
    if (shuffle && mediaItems.length > 1) {
      const candidates = mediaItems.filter((m) => m.id !== currentItem.id);
      const next = candidates[Math.floor(Math.random() * candidates.length)];
      if (next) handleSelectTrack(next, false);
      return;
    }
    const idx = mediaItems.findIndex((m) => m.id === currentItem.id);
    const nextIdx = (idx + 1) % mediaItems.length;
    handleSelectTrack(mediaItems[nextIdx], false);
  }, [mediaItems, currentItem.id, shuffle, handleSelectTrack]);

  const handlePrev = useCallback(() => {
    const el = getActiveMediaElement();
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const idx = mediaItems.findIndex((m) => m.id === currentItem.id);
    const prevIdx = (idx - 1 + mediaItems.length) % mediaItems.length;
    handleSelectTrack(mediaItems[prevIdx], false);
  }, [getActiveMediaElement, mediaItems, currentItem.id, handleSelectTrack]);

  const handleTogglePlay = useCallback(() => {
    const el = getActiveMediaElement();
    if (!el) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      if (!el.src) {
        const srcUrl =
          currentItem.source === 'local' && currentItem.objectUrl
            ? currentItem.objectUrl
            : getOrGenerateSynthTrackUrl(currentItem.synthPreset ?? 0, currentItem.duration || 48);
        el.src = srcUrl;
      }
      audioPipeline.attachElement(el);
      audioPipeline.ensureContext();
      void el
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [getActiveMediaElement, isPlaying, currentItem]);

  const handleSeek = useCallback(
    (time: number) => {
      const el = getActiveMediaElement();
      if (el && Number.isFinite(time)) {
        el.currentTime = time;
      }
      setCurrentTime(time);
    },
    [getActiveMediaElement]
  );

  // Bind timeupdate / loadedmetadata / ended listeners to active media element
  useEffect(() => {
    const el = usesVideoElement ? videoRef.current : audioRef.current;
    if (!el) return;

    const onTimeUpdate = () => setCurrentTime(el.currentTime || 0);
    const onLoadedMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };
    const onEnded = () => {
      if (repeatMode === 'one') {
        el.currentTime = 0;
        void el.play();
      } else if (repeatMode === 'all') {
        handleNext();
      } else {
        setIsPlaying(false);
      }
    };

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('loadedmetadata', onLoadedMeta);
    el.addEventListener('ended', onEnded);

    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('loadedmetadata', onLoadedMeta);
      el.removeEventListener('ended', onEnded);
    };
  }, [usesVideoElement, activeSection, repeatMode, handleNext]);

  // Automatic Idle Screensaver Timer while on the Now Playing screen
  useEffect(() => {
    if (
      activeSection !== 'now-playing' ||
      config.screensaverTimeoutSec <= 0 ||
      (currentItem.type === 'video' && isPlaying) ||
      screensaverActive
    ) {
      setIdleSecondsLeft(null);
      return;
    }

    lastActivityRef.current = Date.now();
    const resetIdle = () => {
      lastActivityRef.current = Date.now();
    };

    window.addEventListener('pointermove', resetIdle);
    window.addEventListener('mousedown', resetIdle);
    window.addEventListener('keydown', resetIdle);
    window.addEventListener('touchstart', resetIdle);

    const interval = window.setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      const remaining = Math.max(0, config.screensaverTimeoutSec - elapsedSec);
      setIdleSecondsLeft(remaining);
      if (remaining === 0) {
        setScreensaverActive(true);
      }
    }, 500);

    return () => {
      window.removeEventListener('pointermove', resetIdle);
      window.removeEventListener('mousedown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
      window.removeEventListener('touchstart', resetIdle);
      window.clearInterval(interval);
    };
  }, [activeSection, config.screensaverTimeoutSec, screensaverActive, currentItem.type, isPlaying]);

  const toggleFullscreen=useCallback(()=>{if(window.zhd2Desktop)void window.zhd2Desktop.toggleFullscreen();else if(document.fullscreenElement)void document.exitFullscreen();else void document.documentElement.requestFullscreen()},[]);
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='F11'){e.preventDefault();toggleFullscreen()}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[toggleFullscreen]);
  const spotifySearch=(query:string)=>{if(window.zhd2Desktop)void window.zhd2Desktop.spotify(query);else window.open('https://open.spotify.com/search/'+encodeURIComponent(query),'_blank','noopener,noreferrer')};
  // Global keyboard shortcuts (Space to play/pause when not typing in an input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handleImportEntries = useCallback(
    async (entries: ImportedFileEntry[]): Promise<number> => {
      if (entries.length === 0) {
        showImportNotice('No supported audio or video files found in the selection.');
        return 0;
      }

      const imported: MediaItem[] = [];
      for (const entry of entries) {
        const item = await saveLocalMediaFile(entry.file, entry.folderName);
        imported.push(item);
      }

      if (imported.length > 0) {
        setLocalItems((prev) => [...imported, ...prev]);
        const uniqueFolders = Array.from(
          new Set(entries.map((e) => e.folderName).filter(Boolean))
        );
        const label =
          uniqueFolders.length === 1
            ? `Imported ${imported.length} media ${imported.length === 1 ? 'file' : 'files'} from "${uniqueFolders[0]}"`
            : uniqueFolders.length > 1
            ? `Imported ${imported.length} media files across ${uniqueFolders.length} folders`
            : `Imported ${imported.length} local media ${imported.length === 1 ? 'file' : 'files'}`;
        showImportNotice(label);
        handleSelectTrack(imported[0], imported[0].type === 'video');
      }

      return imported.length;
    },
    [handleSelectTrack, showImportNotice]
  );

  const handleImportFiles = useCallback(
    async (files: FileList | null): Promise<number> => {
      const entries = extractFilesFromFileList(files);
      return handleImportEntries(entries);
    },
    [handleImportEntries]
  );

  const handleTriggerFolderImport = useCallback(() => {
    const desktop=window.zhd2Desktop;
    if(!desktop?.isDesktop){folderInputRef.current?.click();return}
    void desktop.selectFolder('Add media library folder').then(async folder=>{
      if(!folder)return;showImportNotice('Scanning media library…');const items=await desktop.library(folder);setLocalItems(prev=>[...items,...prev.filter(i=>!i.id.startsWith('native-'))]);showImportNotice('Library contains '+items.length+' indexed media files');
    }).catch(e=>showImportNotice('Folder scan failed: '+String(e)));
  }, [showImportNotice]);

  const handleDeleteLocalItem = useCallback(
    (id: string) => {
      if(id.startsWith('native-'))void window.zhd2Desktop?.exclude(id);else void deleteLocalMediaItem(id);
      setLocalItems((prev) => prev.filter((item) => item.id !== id));
      if (currentId === id) {
        setCurrentId(BUILTIN_MEDIA[0].id);
        setIsPlaying(false);
      }
    },
    [currentId]
  );

  const handleToggleFavorite = useCallback((id: string) => {
    setConfig((prev) => {
      const exists = prev.favoriteIds.includes(id);
      return {
        ...prev,
        favoriteIds: exists
          ? prev.favoriteIds.filter((f) => f !== id)
          : [...prev.favoriteIds, id],
      };
    });
  }, []);

  const handleSelectEqPreset = useCallback((presetId: string) => {
    const preset = EQ_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig((prev) => ({
      ...prev,
      eqEnabled: true,
      eqPresetId: preset.id,
      eqBands: [...preset.gains],
    }));
  }, []);

  const handleChangeEqBand = useCallback((idx: number, gain: number) => {
    setConfig((prev) => {
      const next = [...prev.eqBands];
      next[idx] = gain;
      return {
        ...prev,
        eqPresetId: 'custom',
        eqBands: next,
      };
    });
  }, []);

  return (
    <div className={`zhd-shell h-screen w-screen overflow-hidden flex flex-col bg-[var(--zhd-bg)] text-[var(--zhd-text)] ${config.livingArtwork!==false && isPlaying && currentItem.artwork ? "zhd-living" : ""}`}>
      {config.livingArtwork!==false && isPlaying && currentItem.artwork && <div className="zhd-living-backdrop" aria-hidden="true"><img key={currentItem.artwork} src={currentItem.artwork} alt="" /><div className="zhd-living-shade"/></div>}
      {(!hydrated || !libraryReady) && <div role="status" aria-live="polite" className="fixed inset-0 z-[9999] bg-black text-white flex flex-col items-center justify-center gap-5"><div className="font-display text-7xl font-light tracking-tighter">ZH<span style={{color:'#e6007e'}}>D</span>2</div><div className="w-32 h-1 bg-white/15 overflow-hidden"><div className="h-full w-1/2 bg-[#e6007e] animate-pulse"/></div><div className="text-sm tracking-widest text-white/70">{!hydrated?'restoring preferences':'loading your library'}</div></div>}
      {/* Shared hidden HTMLAudioElement for music and built-in video soundtracks */}
      <audio ref={audioRef} preload="metadata" crossOrigin="anonymous" />

      {/* Shared hidden folder picker supporting nested directories */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleImportFiles(e.target.files);
          e.currentTarget.value = '';
        }}
      />

      {/* Top 3-Zone Navigation Bar */}
      <TopBar
        onFullscreen={toggleFullscreen}
        activeSection={activeSection}
        onNavigate={setActiveSection}
        onTriggerFolderImport={handleTriggerFolderImport}
      />

      {/* Quiet feedback bar after importing files or folders */}
      {importNotice && (
        <div
          role="status"
          className="px-6 py-2 bg-[var(--zhd-surface-2)] border-b border-[var(--zhd-border)] flex items-center justify-between text-xs text-[var(--zhd-text)]"
        >
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="text-[var(--zhd-muted)] hover:text-[var(--zhd-text)] cursor-pointer ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {metadataStatus.running&&<button onClick={()=>setActiveSection('customize')} className="text-left px-6 py-1 text-xs bg-[var(--zhd-surface)]">Retrieving metadata · {metadataStatus.processed}/{metadataStatus.total} tracks</button>}
      {/* Main Viewport Workspace */}
      <main className="flex-1 min-h-0 overflow-hidden"><div key={activeSection} className="zhd-page-enter h-full min-h-0">
        {activeSection === 'quickplay' && (
          <QuickplayHub
            mediaItems={mediaItems}
            currentItem={currentItem}
            isPlaying={isPlaying}
            config={config}
            scheme={scheme}
            onNavigate={setActiveSection}
            onPlayItem={handleSelectTrack}
            onImportFiles={(files) => {
              void handleImportFiles(files);
            }}
            onTriggerFolderImport={handleTriggerFolderImport}
            onLaunchScreensaver={() => setScreensaverActive(true)}
          />
        )}

        {activeSection === 'library' && window.zhd2Desktop && currentItem.source==='local' && currentItem.type==='audio' && <button className="px-6 py-2" onClick={()=>{setEditItem({...currentItem});setEditAlbum(false);setEditError('')}}>Edit current track / album</button>}
        {activeSection === 'library' && (
          <LibraryView
            mediaItems={mediaItems}
            currentItem={currentItem}
            isPlaying={isPlaying}
            favoriteIds={config.favoriteIds}
            onPlayItem={handleSelectTrack}
            onToggleFavorite={handleToggleFavorite}
            onImportFiles={(files) => {
              void handleImportFiles(files);
            }}
            onImportEntries={(entries) => {
              void handleImportEntries(entries);
            }}
            onTriggerFolderImport={handleTriggerFolderImport}
            onDeleteLocalItem={handleDeleteLocalItem}
          />
        )}

        {activeSection === 'about' && <div className="h-full overflow-auto p-12 max-w-4xl"><h1 className="text-6xl font-light">about ZHD2</h1><p className="mt-5 text-xl">ZHD2 Media Player · 1.1 Alpha 1 · 1.1.0-alpha.1</p><p className="mt-3 text-[var(--zhd-muted)]">An independent Windows media player inspired by Zune and Metro. Not affiliated with Microsoft or Spotify.</p><blockquote className="mt-12 text-3xl font-light leading-relaxed">“The Zune was released in 2006 with the hope of creating a ecosystem for likeminded music lovers. Unfortunately that idea was scrapped only five years later. This software was created to show that the love for that hope is still alive! #jointhesocial - IO TechTronix (2026)”</blockquote></div>}
        {activeSection === 'now-playing' && (
          <NowPlayingView
            currentItem={currentItem}
            queue={mediaItems}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            isFavorite={config.favoriteIds.includes(currentItem.id)}
            scheme={scheme}
            screensaverTimeoutSec={config.screensaverTimeoutSec}
            idleSecondsLeft={idleSecondsLeft}
            videoRef={videoRef}
            onTogglePlay={handleTogglePlay}
            onSelectTrack={(item) => handleSelectTrack(item, false)}
            onToggleFavorite={handleToggleFavorite}
            onLaunchScreensaver={() => setScreensaverActive(true)}
            onOpenEqualizer={() => setActiveSection('equalizer')}
          />
        )}

        {activeSection === 'equalizer' && (
          <EqualizerView
            enabled={config.eqEnabled}
            presetId={config.eqPresetId}
            bands={config.eqBands}
            preampDb={config.preampDb}
            stereoBalance={config.stereoBalance}
            isPlaying={isPlaying}
            scheme={scheme}
            onToggleEnabled={() => updateConfig({ eqEnabled: !config.eqEnabled })}
            onSelectPreset={handleSelectEqPreset}
            onChangeBand={handleChangeEqBand}
            onChangePreamp={(preampDb) => updateConfig({ preampDb })}
            onChangeBalance={(stereoBalance) => updateConfig({ stereoBalance })}
            onResetFlat={() => handleSelectEqPreset('flat')}
          />
        )}

        {activeSection === 'devices' && <DevicesView items={localItems}/>}
        {activeSection === 'customize' && (
          <CustomizeView
            metadataStatus={metadataStatus}
            onRefreshMetadata={()=>{void window.zhd2Desktop?.refreshMetadata()}}
            config={config}
            onUpdateConfig={updateConfig}
            onLaunchScreensaver={() => setScreensaverActive(true)}
          />
        )}
      </div></main>

      {activeSection==='now-playing'&&currentItem.type==='audio'&&<div className="flex gap-4 px-6 py-2 text-xs items-center"><span className="text-[var(--zhd-muted)]">Discover on Spotify:</span><button onClick={()=>spotifySearch(currentItem.artist+' '+currentItem.title)}>song</button><button onClick={()=>spotifySearch(currentItem.artist)}>artist</button><button onClick={()=>spotifySearch(currentItem.artist+' '+currentItem.album)}>album</button></div>}
      {/* Persistent Zune HD Transport Bar */}
      <TransportBar
        currentItem={currentItem}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        volume={config.volume}
        isMuted={isMuted}
        shuffle={shuffle}
        repeatMode={repeatMode}
        eqEnabled={config.eqEnabled}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onVolumeChange={(vol) => {
          setIsMuted(false);
          updateConfig({ volume: vol });
        }}
        onToggleMute={() => setIsMuted((m) => !m)}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() =>
          setRepeatMode((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
        }
        onOpenNowPlaying={() => setActiveSection('now-playing')}
        onOpenEqualizer={() => setActiveSection('equalizer')}
      />

      {editItem && <div role="dialog" aria-label="Edit metadata" className="fixed inset-0 z-40 bg-black/70 flex items-center justify-center"><form className="bg-[var(--zhd-surface)] p-6 w-[480px] max-h-[90vh] overflow-auto flex flex-col gap-3" onSubmit={async e=>{e.preventDefault();if(editBusy)return;setEditBusy(true);setEditError('');try{const original=mediaItems.find(i=>i.id===editItem.id);if(!original)throw Error('Track unavailable');const ids=editAlbum?localItems.filter(i=>i.type==='audio'&&i.album===original.album&&i.artist===original.artist).map(i=>i.id):[editItem.id];const {title,artist,album,genre,year,artwork}=editItem;await window.zhd2Desktop!.editMetadata(ids,{...(!editAlbum?{title}:{}),artist,album,genre,year,artwork});setEditItem(null)}catch(err){setEditError(String(err))}finally{setEditBusy(false)}}}>
      <h2 className="text-2xl">Edit music information</h2><label><input type="checkbox" checked={editAlbum} onChange={e=>setEditAlbum(e.target.checked)}/> Apply to matching album and artist</label>
      {(['title','artist','album','genre'] as const).filter(k=>!editAlbum||k!=='title').map(k=><label key={k}>{k}<input className="block w-full bg-[var(--zhd-bg)] p-2" maxLength={500} value={editItem[k]} onChange={e=>setEditItem(prev=>prev?{...prev,[k]:e.target.value}:prev)}/></label>)}
      <label>Year<input type="number" min={0} max={9999} value={editItem.year} onChange={e=>setEditItem(prev=>prev?{...prev,year:Number(e.target.value)}:prev)}/></label>
      <label>Artwork<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>2900000||!['image/png','image/jpeg','image/webp'].includes(file.type)){setEditError('Choose a PNG, JPEG or WebP under 2.9 MB');return}const reader=new FileReader();reader.onload=()=>setEditItem(prev=>prev?{...prev,artwork:String(reader.result)}:prev);reader.readAsDataURL(file)}}/></label>
      <p className="text-xs">Saved in ZHD2 library only; original audio files remain unchanged.</p>{editError&&<p role="alert">{editError}</p>}<button disabled={editBusy} type="submit">Save information</button><button disabled={editBusy} type="button" onClick={()=>setEditItem(null)}>Cancel</button></form></div>}
      {/* Fullscreen Now Playing Screensaver Overlay */}
      {screensaverActive && !(currentItem.type==='video' && isPlaying) && (
        <ScreensaverOverlay
          mode={config.screensaverMode}
          currentItem={currentItem}
          mediaItems={mediaItems}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          scheme={scheme}
          onExit={() => {
            setScreensaverActive(false);
            lastActivityRef.current = Date.now();
          }}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={handleNext}
        />
      )}
    </div>
  );
}
