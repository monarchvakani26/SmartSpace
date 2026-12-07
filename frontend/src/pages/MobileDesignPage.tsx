import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Check,
  Copy,
  Eye,
  Glasses,
  Loader2,
  Plus,
  RefreshCw,
  Redo2,
  RotateCw,
  Save,
  Smartphone,
  Square,
  Trash2,
  Undo2,
  Wand2,
  X,
  RotateCcw,
} from 'lucide-react';
import { apiService } from '../services/api';
import { useLayoutStore } from '../stores/useLayoutStore';
import { useDataModeStore } from '../stores/useDataModeStore';
import { useAuthStore } from '../stores/useAuthStore';
import { FurnitureCatalogItem, FurnitureCategory, LayoutItem } from '../types';
import { analyzeLayout, wallPlacement } from '../utils/layout3d';
import { clampInsideRoom, findFreeSpot, normalizeDegrees, placementIssues } from '../utils/mobilePlacement';
import { CatalogSheet } from '../components/studio/mobile/CatalogSheet';
import type { MobileViewMode, PlacementPatch } from '../components/studio/mobile/MobileScene';

// The 3D engine is the heaviest part of the app; load it only when this page opens.
const MobileScene = React.lazy(() => import('../components/studio/mobile/MobileScene').then((m) => ({ default: m.MobileScene })));

type LoadState = 'loading' | 'ready' | 'missing' | 'error';
type Draft = { id: string; patch: PlacementPatch };

const toastOpts = { position: 'top-center' as const };

/** One-hand-friendly 44px+ button used in the bottom toolbars. */
const ToolButton: React.FC<{
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
}> = ({ label, icon, onClick, active, danger, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl py-2 min-h-[52px] text-[10px] font-semibold transition-colors disabled:opacity-35 ${
      active ? 'bg-primary text-white' : danger ? 'text-red-300 active:bg-red-500/20' : 'text-slate-200 active:bg-white/10'
    }`}
  >
    {icon}
    <span className="truncate max-w-full px-0.5">{label}</span>
  </button>
);

export const MobileDesignPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();
  const projectId = id || 'proj-1';

  const {
    lengthFt, widthFt, heightFt, roomName, items, selectedItemId, history, historyIndex,
    addItem, updateItem, removeItem, selectItem, undo, redo, loadRoomState,
  } = useLayoutStore();
  const isFallback = useDataModeStore((s) => s.isFallback);

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [categories, setCategories] = useState<FurnitureCategory[]>([]);
  const [catalog, setCatalog] = useState<FurnitureCatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState<FurnitureCatalogItem | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [viewMode, setViewMode] = useState<MobileViewMode>('3d');
  const [gyroActive, setGyroActive] = useState(false);
  const [vr, setVr] = useState(false);
  const [gaze, setGaze] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedSig, setSavedSig] = useState<string>('');

  const sigOf = (list: LayoutItem[]) => JSON.stringify(list);

  const load = useCallback(async (force: boolean) => {
    setLoadState('loading');
    setCatalogLoading(true);
    try {
      const state = useLayoutStore.getState();
      // Same rule as the desktop studio: keep what is already in memory for this project (unsaved edits survive
      // switching between desktop and mobile), otherwise fetch the saved layout.
      const needsLoad = force || state.projectId !== projectId || state.roomId === 'room-101';
      const [cats, furniture, res] = await Promise.all([
        apiService.getFurnitureCategories(),
        apiService.getFurnitureItems(),
        needsLoad ? apiService.getProjectRoomLayout(projectId) : Promise.resolve(null),
      ]);
      setCategories(cats);
      setCatalog(furniture);
      setCatalogLoading(false);
      if (needsLoad) {
        if (!res?.layout) {
          // The API client flags fallback mode on any failed request: that means "server unreachable", not "no such room".
          setLoadState(useDataModeStore.getState().isFallback ? 'error' : 'missing');
          return;
        }
        loadRoomState(res.layout);
        setSavedSig(sigOf(res.layout.items));
      } else {
        setSavedSig(sigOf(useLayoutStore.getState().items));
      }
      setLoadState('ready');
    } catch {
      setCatalogLoading(false);
      setLoadState('error');
    }
  }, [projectId, loadRoomState]);

  useEffect(() => {
    // A fresh browser starts with a placeholder session ('demo-token') that the server rejects. Send it to the real
    // login (which returns here afterwards) instead of showing a misleading "Room not found".
    // TEMPORARY: login redirect disabled for the demo (backend AUTH_DISABLED=true). Re-enable afterwards.
    if (false && useAuthStore.getState().token === 'demo-token') {
      useAuthStore.getState().logout();
      navigate('/login', { replace: true, state: { from: location.pathname } });
      return;
    }
    void load(false);
  }, [load, navigate, location.pathname]);

  // The in-progress gesture is merged on top of the store so analysis and outlines update live while dragging.
  const effectiveItems = useMemo(
    () => (draft ? items.map((i) => (i.id === draft.id ? { ...i, ...draft.patch } : i)) : items),
    [items, draft]
  );
  const analysis = useMemo(() => analyzeLayout(effectiveItems, lengthFt, widthFt), [effectiveItems, lengthFt, widthFt]);
  const issues = useMemo(() => placementIssues(analysis, effectiveItems), [analysis, effectiveItems]);
  const selected = effectiveItems.find((i) => i.id === selectedItemId) || null;
  const selectedIssues = selected ? issues.byItem.get(selected.id) || [] : [];
  const dirty = useMemo(() => sigOf(items) !== savedSig, [items, savedSig]);
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  // ─── Gesture callbacks (called by the 3D scene) ───
  const onPreview = useCallback((itemId: string, patch: PlacementPatch) => setDraft({ id: itemId, patch }), []);
  const onCancelPreview = useCallback(() => setDraft(null), []);
  const onCommit = useCallback((itemId: string, patch: PlacementPatch) => {
    setDraft(null);
    const current = useLayoutStore.getState().items.find((i) => i.id === itemId);
    if (!current) return;
    const changed = current.x !== patch.x || current.y !== patch.y || (patch.rotation !== undefined && current.rotation !== patch.rotation);
    if (changed) updateItem(itemId, patch); // one history entry per gesture
  }, [updateItem]);

  const placeCatalogItem = useCallback((c: FurnitureCatalogItem, at?: { x: number; y: number }) => {
    const state = useLayoutStore.getState();
    const category = c.categoryName || categories.find((cat) => cat.id === c.categoryId)?.name || '';
    const base: Omit<LayoutItem, 'id' | 'x' | 'y'> = {
      furnitureItemId: c.id, name: c.name, category, rotation: 0,
      widthFt: c.defaultWidthFt, heightFt: c.defaultHeightFt, verticalHeightFt: c.defaultHeightM, basePrice: c.basePrice,
    };
    // Doors and windows always snap to a wall slot; everything else goes where the user tapped (or room centre).
    const wall = wallPlacement(category, c.name, c.defaultWidthFt, c.defaultHeightFt, state.items, state.lengthFt, state.widthFt);
    const centre = at ?? { x: state.lengthFt / 2, y: state.widthFt / 2 };
    const pos = wall ?? clampInsideRoom({ ...base, id: 'new', x: 0, y: 0 }, centre.x - c.defaultWidthFt / 2, centre.y - c.defaultHeightFt / 2, state.lengthFt, state.widthFt);
    addItem({ ...base, ...pos });
    setPending(null);
    toast.success(`Placed ${c.name}`, toastOpts);
  }, [addItem, categories]);

  const onTapFloor = useCallback((point: { x: number; y: number } | null) => {
    if (pending && point) { placeCatalogItem(pending, point); return; }
    selectItem(null);
  }, [pending, placeCatalogItem, selectItem]);

  const onSelect = useCallback((itemId: string | null) => selectItem(itemId), [selectItem]);

  // ─── Toolbar actions ───
  const rotateSelected = () => {
    if (!selected) return;
    const rotation = normalizeDegrees(selected.rotation + 90);
    updateItem(selected.id, { rotation, ...clampInsideRoom({ ...selected, rotation }, selected.x, selected.y, lengthFt, widthFt) });
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const { id: _id, ...copy } = selected;
    const pos = clampInsideRoom(selected, selected.x + 1, selected.y + 1, lengthFt, widthFt);
    addItem({ ...copy, ...pos });
    toast.success(`Duplicated ${selected.name}`, toastOpts);
  };

  const deleteSelected = () => {
    if (!selected) return;
    removeItem(selected.id);
    toast.success(`Removed ${selected.name}`, toastOpts);
  };

  const applyFix = () => {
    if (!selected) return;
    const spot = findFreeSpot(effectiveItems, selected, lengthFt, widthFt);
    if (!spot) { toast.error('No free spot found. Try removing or resizing something.', toastOpts); return; }
    updateItem(selected.id, spot);
    toast.success(`Moved ${selected.name} to a clear spot`, toastOpts);
  };

  const saveLayout = async () => {
    if (analysis.collisionPairs.length) { toast.error('Resolve overlapping furniture before saving', toastOpts); return; }
    setSaving(true);
    try {
      const state = useLayoutStore.getState();
      const result = await apiService.saveRoomLayout(state.roomId, {
        projectId: projectId || state.projectId,
        roomName: state.roomName,
        roomType: state.roomType,
        length: state.lengthFt,
        width: state.widthFt,
        height: state.heightFt,
        items: state.items,
      });
      setSavedSig(sigOf(state.items));
      toast.success(result.persistedTo === 'server' ? 'Layout saved to server' : 'Layout saved on this device only', toastOpts);
    } catch {
      toast.error('Could not save layout', toastOpts);
    } finally {
      setSaving(false);
    }
  };

  const resetLayout = async () => {
    if (!window.confirm('Discard unsaved changes and reload the last saved layout?')) return;
    setDraft(null);
    setPending(null);
    await load(true);
    toast.success('Layout reset to last saved version', toastOpts);
  };

  const goBack = () => {
    if (dirty && !window.confirm('You have unsaved changes. Leave without saving?')) return;
    navigate('/projects');
  };

  const toggleGyro = async () => {
    if (gyroActive) { setGyroActive(false); return; }
    const OrientationEvent = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    const fallback = () => toast('Motion sensors are not available here. Drag the room to look around.', { ...toastOpts, icon: '👆' });
    if (!OrientationEvent) { fallback(); return; }
    try {
      // iOS only allows this call from a user tap, so it lives here and nowhere else.
      if (typeof OrientationEvent.requestPermission === 'function' && (await OrientationEvent.requestPermission()) !== 'granted') { fallback(); return; }
    } catch { fallback(); return; }
    let received = false;
    const probe = (e: DeviceOrientationEvent) => { if (e.alpha != null) received = true; };
    window.addEventListener('deviceorientation', probe);
    setGyroActive(true);
    window.setTimeout(() => {
      window.removeEventListener('deviceorientation', probe);
      if (!received) { setGyroActive(false); fallback(); }
    }, 1500);
  };

  const exitVr = useCallback(() => {
    setVr(false);
    setGaze(0);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    try { screen.orientation?.unlock?.(); } catch { /* not supported */ }
  }, []);

  const enterVr = async () => {
    setViewMode('walk');
    selectItem(null);
    setPending(null);
    try { await document.documentElement.requestFullscreen?.(); } catch { /* iOS Safari: stays in-page */ }
    try { await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape'); } catch { /* needs fullscreen; user can rotate manually */ }
    setVr(true);
    if (!gyroActive) await toggleGyro();
    toast('Put the phone in your headset. Look at furniture for 1.5 s to select it, at the floor for 2 s to walk.', { ...toastOpts, duration: 5000, icon: '🥽' });
  };

  // Leaving fullscreen (back gesture, Esc) also leaves VR.
  useEffect(() => {
    if (!vr) return;
    const onFs = () => { if (!document.fullscreenElement) exitVr(); };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, [vr, exitVr]);

  // ─── Render ───
  if (loadState === 'loading') {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950 text-slate-200">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-sm">Loading your room…</p>
      </div>
    );
  }

  if (loadState === 'missing' || loadState === 'error') {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-slate-950 px-8 text-center text-slate-200">
        <AlertTriangle className="w-10 h-10 text-amber-400" />
        <div>
          <h1 className="text-base font-bold text-white">{loadState === 'missing' ? 'Room not found' : 'Could not load the room'}</h1>
          <p className="mt-1 text-sm text-slate-400">
            {loadState === 'missing' ? 'This project has no room layout yet. Create one from the desktop wizard first.' : 'The server could not be reached or you are not signed in. Check your Wi-Fi and that the API address is set, then retry.'}
          </p>
        </div>
        <div className="flex gap-3">
          <button type="button" onClick={() => void load(true)} className="btn-primary flex items-center gap-2 !py-3 px-5 text-sm">
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
          <button type="button" onClick={() => navigate('/projects')} className="btn-outline !py-3 px-5 text-sm bg-slate-800 text-white border-slate-700">
            Projects
          </button>
        </div>
      </div>
    );
  }

  const gazeColor = gaze >= 1 ? '#22c55e' : '#ffffff';
  const reticle = (leftPct: string) => (
    <div className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: leftPct }}>
      <div className="h-7 w-7 rounded-full" style={{ background: `conic-gradient(${gazeColor} ${gaze * 360}deg, rgba(255,255,255,0.25) 0deg)`, WebkitMask: 'radial-gradient(circle, transparent 9px, #000 10px)', mask: 'radial-gradient(circle, transparent 9px, #000 10px)' }} />
      <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
    </div>
  );

  const scoreColor = analysis.score >= 80 ? 'bg-emerald-500' : analysis.score >= 50 ? 'bg-amber-500' : 'bg-red-500';

  return (
    <div className="fixed inset-0 flex flex-col bg-slate-950 text-white overscroll-none select-none" style={{ height: '100dvh' }}>
      {/* Header */}
      {!vr && <header className="flex items-center gap-1 px-1.5 h-14 shrink-0 bg-slate-900 border-b border-white/10 pt-[env(safe-area-inset-top)] box-content">
        <button type="button" onClick={goBack} aria-label="Back to projects" className="w-11 h-11 flex items-center justify-center rounded-xl active:bg-white/10">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0 px-1">
          <p className="truncate text-sm font-bold leading-tight">{roomName}</p>
          <p className="text-[10px] text-slate-400 leading-tight">{lengthFt} × {widthFt} ft{dirty ? ' · unsaved' : ''}</p>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${scoreColor}`} aria-label={`Layout score ${analysis.score}`}>{analysis.score}</span>
        <button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo" className="w-11 h-11 flex items-center justify-center rounded-xl active:bg-white/10 disabled:opacity-30">
          <Undo2 className="w-5 h-5" />
        </button>
        <button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo" className="w-11 h-11 flex items-center justify-center rounded-xl active:bg-white/10 disabled:opacity-30">
          <Redo2 className="w-5 h-5" />
        </button>
        <button type="button" onClick={() => void saveLayout()} disabled={saving} aria-label="Save layout" className={`w-11 h-11 flex items-center justify-center rounded-xl ${dirty ? 'bg-primary' : 'bg-white/10'} disabled:opacity-60`}>
          {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : dirty ? <Save className="w-5 h-5" /> : <Check className="w-5 h-5" />}
        </button>
      </header>}

      {/* 3D scene + overlays */}
      <div className="relative flex-1 min-h-0">
        <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>}>
          <MobileScene
            lengthFt={lengthFt}
            widthFt={widthFt}
            heightFt={heightFt}
            items={effectiveItems}
            selectedItemId={selectedItemId}
            invalidIds={issues.invalidIds}
            viewMode={viewMode}
            gyroActive={gyroActive}
            vr={vr}
            onGaze={setGaze}
            placing={!!pending}
            onSelect={onSelect}
            onPreview={onPreview}
            onCommit={onCommit}
            onCancelPreview={onCancelPreview}
            onTapFloor={onTapFloor}
          />
        </Suspense>

        {vr && (
          <>
            {reticle('25%')}
            {reticle('75%')}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-black" />
            <button type="button" onClick={exitVr} aria-label="Exit VR" className="absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-black/60 p-2 text-white"><X className="w-4 h-4" /></button>
          </>
        )}

        {!vr && isFallback && (
          <div className="absolute left-2 top-2 right-2 rounded-lg bg-amber-500/90 px-3 py-1.5 text-[11px] font-semibold text-slate-900">
            Offline mode: changes are kept on this device and not sent to the server.
          </div>
        )}

        {!vr && pending && (
          <div className="absolute left-2 right-2 top-2 z-10 flex items-center gap-2 rounded-xl bg-primary px-3 py-2 shadow-lg" style={{ top: isFallback ? 44 : 8 }}>
            <p className="flex-1 text-xs font-semibold leading-snug">Tap the floor to place <span className="font-bold">{pending.name}</span></p>
            <button type="button" onClick={() => placeCatalogItem(pending)} className="rounded-lg bg-white/20 px-2.5 py-2 text-[11px] font-bold active:bg-white/30">Centre</button>
            <button type="button" onClick={() => setPending(null)} aria-label="Cancel placing" className="p-2 rounded-lg active:bg-white/20"><X className="w-4 h-4" /></button>
          </div>
        )}

        {!vr && items.length === 0 && !pending && (
          <div className="absolute inset-x-6 top-1/3 flex flex-col items-center gap-3 rounded-2xl bg-slate-900/85 p-5 text-center backdrop-blur">
            <Box className="w-8 h-8 text-slate-400" />
            <p className="text-sm text-slate-200">This room is empty. Add your first piece of furniture.</p>
            <button type="button" onClick={() => setSheetOpen(true)} className="btn-primary flex items-center gap-2 !py-3 px-5 text-sm">
              <Plus className="w-4 h-4" /> Add furniture
            </button>
          </div>
        )}

        {/* Placement feedback */}
        {!vr && <div className="absolute inset-x-2 bottom-2 z-10">
          {selected ? (
            <div className={`rounded-xl px-3 py-2.5 shadow-lg backdrop-blur ${selectedIssues.length ? 'bg-red-600/90' : 'bg-emerald-600/90'}`} role="status">
              <div className="flex items-start gap-2">
                {selectedIssues.length ? <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> : <Check className="w-4 h-4 mt-0.5 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{selected.name} · {selected.widthFt} × {selected.heightFt} ft · {Math.round(selected.rotation)}°</p>
                  <p className="text-[11px] leading-snug opacity-95">{selectedIssues.length ? selectedIssues.join(' · ') : 'Valid placement'}</p>
                </div>
                {selectedIssues.length > 0 && (
                  <button type="button" onClick={applyFix} className="flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-2 text-[11px] font-bold text-red-700 active:bg-red-50">
                    <Wand2 className="w-3.5 h-3.5" /> Apply fix
                  </button>
                )}
              </div>
            </div>
          ) : issues.invalidIds.size > 0 ? (
            <div className="rounded-xl bg-amber-500/90 px-3 py-2 text-[11px] font-semibold text-slate-900 shadow-lg" role="status">
              {issues.invalidIds.size} item{issues.invalidIds.size > 1 ? 's' : ''} need attention (shown in red). Tap one to see why.
            </div>
          ) : (
            <div className="rounded-xl bg-slate-900/80 px-3 py-2 text-[11px] text-slate-300 shadow-lg backdrop-blur" role="status">
              {items.length ? 'Layout is valid. Tap furniture to edit it, drag to move, twist two fingers to rotate.' : 'Empty room'}
            </div>
          )}
        </div>}
      </div>

      {/* Toolbars */}
      {!vr && <footer className="shrink-0 bg-slate-900 border-t border-white/10 px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-1">
        {selected && (
          <div className="flex gap-1 rounded-xl bg-white/5 p-0.5">
            <ToolButton label="Rotate 90°" icon={<RotateCw className="w-5 h-5" />} onClick={rotateSelected} />
            <ToolButton label="Duplicate" icon={<Copy className="w-5 h-5" />} onClick={duplicateSelected} />
            <ToolButton label="Delete" icon={<Trash2 className="w-5 h-5" />} onClick={deleteSelected} danger />
            <ToolButton label="Done" icon={<X className="w-5 h-5" />} onClick={() => selectItem(null)} />
          </div>
        )}
        <div className="flex gap-1">
          <ToolButton label="Add" icon={<Plus className="w-5 h-5" />} onClick={() => setSheetOpen(true)} active />
          <ToolButton label={viewMode === '3d' ? '2D view' : '3D view'} icon={viewMode === '3d' ? <Square className="w-5 h-5" /> : <Box className="w-5 h-5" />} onClick={() => setViewMode((v) => (v === '3d' ? '2d' : '3d'))} />
          <ToolButton label="Walk-in" icon={<Eye className="w-5 h-5" />} onClick={() => setViewMode((v) => (v === 'walk' ? '3d' : 'walk'))} active={viewMode === 'walk'} />
          <ToolButton label="VR" icon={<Glasses className="w-5 h-5" />} onClick={() => void enterVr()} />
          <ToolButton label="Gyro view" icon={<Smartphone className="w-5 h-5" />} onClick={() => void toggleGyro()} active={gyroActive} />
          <ToolButton label="Reset" icon={<RotateCcw className="w-5 h-5" />} onClick={() => void resetLayout()} />
        </div>
      </footer>}

      <CatalogSheet
        open={sheetOpen}
        categories={categories}
        items={catalog}
        loading={catalogLoading}
        onClose={() => setSheetOpen(false)}
        onPick={(c) => {
          setSheetOpen(false);
          setPending(c);
          selectItem(null);
          toast(`Tap the floor to place ${c.name}`, { ...toastOpts, icon: '👇' });
        }}
      />
    </div>
  );
};

export default MobileDesignPage;
