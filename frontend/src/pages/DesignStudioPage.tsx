import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { 
  MousePointer, 
  Move, 
  RotateCw, 
  Trash2, 
  Undo2, 
  Redo2, 
  ZoomIn, 
  ZoomOut, 
  Layers, 
  Sliders, 
  Sparkles, 
  ArrowRight, 
  Bed, 
  Armchair, 
  Table, 
  Grid, 
  Square, 
  DoorClosed, 
  Flower2, 
  Box,
  Camera,
  Settings2,
  Copy
} from 'lucide-react';
import { useLayoutStore } from '../stores/useLayoutStore';
import { apiService } from '../services/api';
import { aiService } from '../services/aiService';
import { FurnitureCatalogItem, FurnitureCategory, LayoutItem } from '../types';
import toast from 'react-hot-toast';
import { Scene3D } from '../components/studio/Scene3D';
import { RealisticRenderModal } from '../components/studio/RealisticRenderModal';
import { PhotoReconstructionPanel } from '../components/studio/PhotoReconstructionPanel';
import { StudioAICoach } from '../components/studio/StudioAICoach';
import { analyzeLayout, clampAndSnap, collisionIds, walkabilityCells, wallPlacement, resolvePlacement } from '../utils/layout3d';
import { useDataModeStore } from '../stores/useDataModeStore';

export const DesignStudioPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  
  const { 
    lengthFt, 
    widthFt, 
    heightFt,
    roomName,
    roomType,
    items, 
    selectedItemId, 
    activeTool, 
    zoomLevel,
    is3DView,
    photoBackdropUrl,
    photoBackdropOpacity,
    isLayoutAnimating,
    isImmersive,
    showWalkability,
    addItem, 
    updateItem, 
    removeItem, 
    selectItem, 
    setActiveTool, 
    setZoomLevel,
    toggle3DView,
    undo, 
    redo,
    replaceItems,
    setItemsPositions,
    setRoomDimensions,
    loadRoomState,
    setPhotoBackdrop,
    setImmersive,
    toggleWalkability,
  } = useLayoutStore();

  const [categories, setCategories] = useState<FurnitureCategory[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('cat-all');
  const [catalogItems, setCatalogItems] = useState<FurnitureCatalogItem[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isPhotoWorkflowOpen, setIsPhotoWorkflowOpen] = useState(false);
  const [isRenderModalOpen, setIsRenderModalOpen] = useState(false);
  const [rightTab, setRightTab] = useState<'coach' | 'props'>('coach');
  const [predictedCost, setPredictedCost] = useState<number | null>(null);
  const [costRange, setCostRange] = useState<{ min: number; max: number } | null>(null);
  const [costSource, setCostSource] = useState<'ai' | 'local' | null>(null);
  const isFallback = useDataModeStore((state) => state.isFallback);

  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const selectedItem = items.find((i) => i.id === selectedItemId);
  const invalidItemIds = collisionIds(items);
  const analysis = analyzeLayout(items, lengthFt, widthFt);
  const heatCells = showWalkability ? walkabilityCells(items, lengthFt, widthFt) : [];

  const updatePlacement = (itemId: string, updates: Partial<LayoutItem>) => {
    const item = items.find(candidate => candidate.id === itemId);
    if (!item) return;
    const next = { ...item, ...updates };
    const position = resolvePlacement(items, item, next.x, next.y, lengthFt, widthFt);
    updateItem(itemId, { ...updates, ...position });
  };

  const saveLayout = async () => {
    if (invalidItemIds.size) { 
      toast.error('Resolve furniture collisions before saving'); 
      return; 
    }
    try {
      const state = useLayoutStore.getState();
      const targetProjectId = id || state.projectId || 'proj-1';
      const result = await apiService.saveRoomLayout(state.roomId, {
        projectId: targetProjectId,
        roomName: state.roomName,
        roomType: state.roomType,
        length: lengthFt,
        width: widthFt,
        height: heightFt,
        items,
      });
      toast.success(result.persistedTo === 'server' ? 'Layout saved to server' : 'Layout saved locally');
    } catch { 
      toast.error('Could not save layout'); 
    }
  };

  const applySuggestion = () => {
    const target = analysis.collisionPairs[0]?.[1] || analysis.doorObstructions[0]?.item;
    if (!target) { 
      toast.success('No placement correction is needed'); 
      return; 
    }
    const position = clampAndSnap(target, lengthFt - target.widthFt, widthFt - target.heightFt, lengthFt, widthFt);
    updateItem(target.id, position);
    selectItem(target.id);
    toast.success(`Applied placement suggestion to ${target.name}`);
  };

  useEffect(() => {
    apiService.getFurnitureCategories().then(setCategories);
    apiService.getFurnitureItems().then(setCatalogItems);
  }, []);

  // Load saved room layout when opening a project (or after a full page reload)
  const hydratedProjectRef = useRef<string | null>(null);
  useEffect(() => {
    const targetProjectId = id || 'proj-1';
    const currentState = useLayoutStore.getState();
    const needsLoad =
      currentState.projectId !== targetProjectId ||
      (hydratedProjectRef.current === null && currentState.roomId === 'room-101');
    if (!needsLoad) {
      hydratedProjectRef.current = targetProjectId;
      return;
    }
    hydratedProjectRef.current = targetProjectId;
    apiService.getProjectRoomLayout(targetProjectId).then((res) => {
      if (res?.layout) {
        loadRoomState(res.layout);
      }
    });
  }, [id, loadRoomState]);

  // Live cost prediction — debounced as pieces change
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await aiService.predictCost({
        room_type: roomType || 'BEDROOM',
        length_ft: lengthFt,
        width_ft: widthFt,
        height_ft: heightFt,
        item_count: Math.max(1, items.length),
      });
      if (cancelled) return;
      setPredictedCost(result.predicted_cost_inr);
      setCostRange(result.predicted_range);
      setCostSource(result.source);
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [items.length, lengthFt, widthFt, heightFt, roomType, items.map((i) => i.id).join(',')]);

  useEffect(() => {
    if (selectedItemId) setRightTab('props');
  }, [selectedItemId]);

  // Filter items by category
  const filteredCatalog = activeCategory === 'cat-all'
    ? catalogItems
    : catalogItems.filter((i) => i.categoryId === activeCategory);

  // Drag & drop handlers from palette
  const handleDragStart = (e: React.DragEvent, item: FurnitureCatalogItem) => {
    e.dataTransfer.setData('application/json', JSON.stringify(item));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    
    if (!canvasContainerRef.current) return;
    const rect = canvasContainerRef.current.getBoundingClientRect();
    
    const pixelX = e.clientX - rect.left;
    const pixelY = e.clientY - rect.top;

    try {
      const itemData: FurnitureCatalogItem = JSON.parse(e.dataTransfer.getData('application/json'));
      const dropXFt = (pixelX / rect.width) * lengthFt - itemData.defaultWidthFt / 2;
      const dropYFt = (pixelY / rect.height) * widthFt - itemData.defaultHeightFt / 2;
      const position = clampAndSnap({ furnitureItemId: itemData.id, name: itemData.name, category: itemData.categoryName, x: dropXFt, y: dropYFt, rotation: 0, widthFt: itemData.defaultWidthFt, heightFt: itemData.defaultHeightFt, verticalHeightFt: itemData.defaultHeightM, id: '' }, dropXFt, dropYFt, lengthFt, widthFt);
      const newId = addItem({
        furnitureItemId: itemData.id,
        name: itemData.name,
        category: itemData.categoryName,
        x: position.x,
        y: position.y,
        rotation: 0,
        widthFt: itemData.defaultWidthFt,
        heightFt: itemData.defaultHeightFt,
        verticalHeightFt: itemData.defaultHeightM,
        basePrice: itemData.basePrice,
      });
      toast.success(`Added ${itemData.name} to canvas`);
      selectItem(newId);
    } catch {
      // Ignored
    }
  };

  // Add on click fallback
  const handleAddDirect = (itemData: FurnitureCatalogItem) => {
    const onWall = wallPlacement(itemData.categoryName || '', itemData.name, itemData.defaultWidthFt, itemData.defaultHeightFt, items, lengthFt, widthFt);
    const newId = addItem({
      furnitureItemId: itemData.id,
      name: itemData.name,
      category: itemData.categoryName,
      x: onWall?.x ?? Math.max(0.5, lengthFt / 2 - itemData.defaultWidthFt / 2),
      y: onWall?.y ?? Math.max(0.5, widthFt / 2 - itemData.defaultHeightFt / 2),
      rotation: 0,
      widthFt: itemData.defaultWidthFt,
      heightFt: itemData.defaultHeightFt,
      verticalHeightFt: itemData.defaultHeightM,
      basePrice: itemData.basePrice,
    });
    toast.success(`Placed ${itemData.name}`);
    selectItem(newId);
  };

  // Canvas interaction
  const [draggingCanvasItemId, setDraggingCanvasItemId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleCanvasItemMouseDown = (e: React.MouseEvent, item: LayoutItem) => {
    e.stopPropagation();
    selectItem(item.id);

    if (activeTool === 'delete') {
      removeItem(item.id);
      toast.success(`Removed ${item.name}`);
      return;
    }

    if (activeTool === 'rotate') {
      const newRotation = (item.rotation + 45) % 360;
      updateItem(item.id, { rotation: newRotation });
      return;
    }

    setDraggingCanvasItemId(item.id);
    const rect = canvasContainerRef.current?.getBoundingClientRect();
    setDragOffset({ x: e.clientX - (rect?.left || 0) - item.x * pxScale, y: e.clientY - (rect?.top || 0) - item.y * pxScale });
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (!draggingCanvasItemId) return;
    const rect = canvasContainerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const newXFt = (e.clientX - rect.left - dragOffset.x) / pxScale;
    const newYFt = (e.clientY - rect.top - dragOffset.y) / pxScale;
    
    updatePlacement(draggingCanvasItemId, { x: newXFt, y: newYFt });
  };

  const handleCanvasMouseUp = () => {
    setDraggingCanvasItemId(null);
  };

  const getCategoryIcon = (name: string) => {
    switch (name.toLowerCase()) {
      case 'beds': return <Bed className="w-4 h-4" />;
      case 'wardrobes': return <Layers className="w-4 h-4" />;
      case 'sofas': return <Armchair className="w-4 h-4" />;
      case 'tables': return <Table className="w-4 h-4" />;
      case 'doors': return <DoorClosed className="w-4 h-4" />;
      case 'windows': return <Square className="w-4 h-4" />;
      case 'decor': return <Flower2 className="w-4 h-4" />;
      default: return <Grid className="w-4 h-4" />;
    }
  };

  const pxScale = 36 * zoomLevel;

  return (
    <div className="space-y-4 select-none animate-fade-in" onMouseMove={handleCanvasMouseMove} onMouseUp={handleCanvasMouseUp}>
      
      {/* Top Studio Bar & Toolbar */}
      <div className="card !p-3 flex flex-wrap items-center justify-between gap-3 bg-white shadow-sm border border-slate-200/80">
        
        {/* Left Toolbar Action Icons */}
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            onClick={() => setActiveTool('select')}
            title="Select tool"
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTool === 'select' ? 'bg-primary text-white shadow-sm shadow-primary/25' : 'hover:bg-slate-100 text-slate-600'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5" />
            <span>Select</span>
          </button>

          <button
            onClick={() => setActiveTool('move')}
            title="Move tool"
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTool === 'move' ? 'bg-primary text-white shadow-sm shadow-primary/25' : 'hover:bg-slate-100 text-slate-600'
            }`}
          >
            <Move className="w-3.5 h-3.5" />
            <span>Move</span>
          </button>

          <button
            onClick={() => {
              if (selectedItemId) {
                const itm = items.find(i => i.id === selectedItemId);
                if (itm) updateItem(itm.id, { rotation: (itm.rotation + 45) % 360 });
              } else {
                setActiveTool('rotate');
              }
            }}
            title="Rotate selected"
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTool === 'rotate' ? 'bg-primary text-white shadow-sm shadow-primary/25' : 'hover:bg-slate-100 text-slate-600'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Rotate</span>
          </button>

          <button
            onClick={() => {
              if (selectedItemId) {
                removeItem(selectedItemId);
                toast.success('Item deleted');
              } else {
                setActiveTool('delete');
              }
            }}
            title="Delete item"
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTool === 'delete' ? 'bg-rose-600 text-white shadow-sm' : 'hover:bg-rose-50 text-rose-600'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>

          <button
            onClick={() => {
              if (!selectedItem) return toast.error('Select an item to duplicate');
              const position = clampAndSnap(selectedItem, selectedItem.x + 0.5, selectedItem.y + 0.5, lengthFt, widthFt);
              const newId = addItem({ ...selectedItem, ...position });
              selectItem(newId);
              toast.success(`${selectedItem.name} duplicated`);
            }}
            title="Duplicate selected item"
            className="px-2.5 py-1.5 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-semibold flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>

          <div className="h-5 w-px bg-slate-200 mx-1" />

          <button
            onClick={undo}
            title="Undo"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-medium flex items-center gap-1"
          >
            <Undo2 className="w-4 h-4" />
            <span className="hidden sm:inline">Undo</span>
          </button>

          <button
            onClick={redo}
            title="Redo"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 text-xs font-medium flex items-center gap-1"
          >
            <Redo2 className="w-4 h-4" />
            <span className="hidden sm:inline">Redo</span>
          </button>

          <div className="h-5 w-px bg-slate-200 mx-1" />

          <button
            onClick={() => setZoomLevel(zoomLevel + 0.15)}
            title="Zoom In"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <button
            onClick={() => setZoomLevel(zoomLevel - 0.15)}
            title="Zoom Out"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          <button 
            onClick={saveLayout} 
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition-colors"
          >
            Save Layout
          </button>

          <button 
            onClick={() => setIsPhotoWorkflowOpen(true)} 
            title="Experimental: initialize approximate layout from a room photo"
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-amber-300 text-amber-800 bg-amber-50/70 hover:bg-amber-100/70 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Photo → Plan (Beta)</span>
          </button>

          <button
            type="button"
            onClick={toggleWalkability}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
              showWalkability 
                ? 'bg-primary text-white border-primary shadow-sm shadow-primary/25' 
                : 'border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Walkability
          </button>

          <button
            type="button"
            onClick={() => setImmersive(!isImmersive)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              isImmersive
                ? 'bg-slate-900 text-white border-slate-900'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {isImmersive ? 'Exit Present' : 'Present'}
          </button>

          <button
            type="button"
            onClick={() => setIsRenderModalOpen(true)}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-primary/30 text-primary bg-indigo-50/80 hover:bg-indigo-100/80 transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Realistic Render</span>
          </button>

          <button
            onClick={toggle3DView}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              is3DView 
                ? 'bg-slate-900 text-white shadow-sm' 
                : 'bg-primary text-white hover:bg-primary-600 shadow-sm shadow-primary/25'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>{is3DView ? '2D Plan' : '3D View'}</span>
          </button>

          <button
            onClick={() => navigate(`/projects/${id || 'proj-1'}/pricing`)}
            className="btn-primary !py-1.5 text-xs flex items-center gap-1.5"
          >
            <span>Next (Pricing)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main 3-Column Studio Grid */}
      <div className="lg:hidden flex items-center gap-3 rounded-xl bg-primary/10 border border-primary/20 px-3 py-2.5 text-xs text-slate-700">
        <p className="flex-1">This is the desktop studio. On a phone, the touch editor is easier to use.</p>
        <button type="button" onClick={() => navigate(`/projects/${id}/mobile-design`)} className="shrink-0 rounded-lg bg-primary px-3 py-2 font-bold text-white">Open phone editor</button>
      </div>
      {isFallback && (
        <div role="status" className="border border-brass/50 bg-brass-soft/50 px-3 py-2 text-xs text-ink">
          Local fallback mode — data is stored in this browser and is not saved to the server.
        </div>
      )}

      <div className={`grid grid-cols-1 gap-3 items-start min-h-[calc(100vh-8rem)] ${isImmersive ? 'lg:grid-cols-1' : 'lg:grid-cols-12'}`}>
        
        {/* Left Panel: Furniture Palette */}
        {!isImmersive && (
          <div className="lg:col-span-3 card !p-0 overflow-hidden flex flex-col h-[620px] shadow-sm">
            <div className="p-3.5 border-b border-slate-100 bg-slate-50/70">
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Add Furniture</h2>
              <p className="text-[11px] text-slate-400">Drag or click to place in layout</p>
            </div>

            {/* Category Tabs */}
            <div className="p-2 border-b border-slate-100 bg-white flex flex-wrap gap-1 max-h-32 overflow-y-auto">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-all ${
                    activeCategory === cat.id
                      ? 'bg-primary text-white shadow-sm shadow-primary/20'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {getCategoryIcon(cat.name)}
                  <span>{cat.name}</span>
                </button>
              ))}
            </div>

            {/* Catalog Items Grid */}
            <div className="p-3 overflow-y-auto flex-1 grid grid-cols-2 gap-2.5">
              {filteredCatalog.map((item) => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, item)}
                  onClick={() => handleAddDirect(item)}
                  className="p-2.5 bg-slate-50 hover:bg-white rounded-xl border border-slate-200/80 hover:border-primary hover:shadow-card transition-all cursor-grab active:cursor-grabbing flex flex-col items-center text-center group"
                >
                  <div className="w-10 h-10 rounded-lg bg-indigo-50 text-primary flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                    {getCategoryIcon(item.categoryName || 'Beds')}
                  </div>
                  <span className="text-xs font-semibold text-slate-800 line-clamp-1">{item.name}</span>
                  <span className="text-[10px] text-slate-400 mt-0.5 font-medium">
                    {item.defaultWidthFt}ft × {item.defaultHeightFt}ft
                  </span>
                  <span className="text-[10px] font-bold text-primary mt-1">
                    ₹{item.basePrice.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Center Panel: Canvas */}
        <div 
          ref={canvasContainerRef}
          onDragOver={(e) => { e.preventDefault(); setIsDraggingOver(true); }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
          onClick={() => selectItem(null)}
          className={`${isImmersive ? 'lg:col-span-1' : 'lg:col-span-6'} card !p-6 h-[620px] bg-[#EAE8E3] rounded-2xl flex flex-col items-center justify-center relative overflow-hidden transition-all ${
            isDraggingOver ? 'ring-4 ring-primary/40 bg-indigo-50/50' : ''
          }`}
        >
          <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#64748B_1px,transparent_1px)] [background-size:16px_16px]" />

          {/* 3D Scene View */}
          {is3DView ? (
            <div className="relative z-10 h-full w-full">
              <Scene3D 
                lengthFt={lengthFt} 
                widthFt={widthFt} 
                heightFt={heightFt} 
                items={items} 
                selectedItemId={selectedItemId} 
                activeTool={activeTool} 
                onSelect={(itemId) => selectItem(itemId || null)} 
                onUpdate={updatePlacement} 
                presentMode={isImmersive} 
              />
            </div>
          ) : (
            /* 2D Floor Plan Canvas */
            <div 
              className="relative bg-[#DFD8CC] border-4 border-[#3D3A37] rounded-lg shadow-2xl transition-all"
              style={{
                width: `${lengthFt * pxScale}px`,
                height: `${widthFt * pxScale}px`,
                maxWidth: '92%',
                maxHeight: '92%',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {photoBackdropUrl ? (
                <img
                  src={photoBackdropUrl}
                  alt="Room photo reference"
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  style={{ opacity: photoBackdropOpacity }}
                />
              ) : (
                <div className="absolute inset-0 opacity-25 bg-[repeating-linear-gradient(90deg,#CBBFA8,#CBBFA8_20px,#B9AC95_20px,#B9AC95_40px)]" />
              )}
              <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#0F1629_1px,transparent_1px)] [background-size:12px_12px] pointer-events-none" />

              {/* Walkability Heatmap */}
              {showWalkability && heatCells.map((cell, idx) => (
                <div
                  key={`heat-${idx}`}
                  className={`absolute pointer-events-none ${cell.blocked ? 'bg-rose-500/30' : 'bg-primary/20'}`}
                  style={{
                    left: `${(cell.x - 0.5) * pxScale}px`,
                    top: `${(cell.y - 0.5) * pxScale}px`,
                    width: `${pxScale}px`,
                    height: `${pxScale}px`,
                  }}
                />
              ))}

              {/* Top & Right Edge Dimension Badges */}
              <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-white px-2.5 py-0.5 rounded border border-slate-300 text-[11px] font-bold text-slate-800 shadow-sm">
                {lengthFt} ft
              </div>
              <div className="absolute -right-9 top-1/2 -translate-y-1/2 bg-white px-2.5 py-0.5 rounded border border-slate-300 text-[11px] font-bold text-slate-800 shadow-sm rotate-90">
                {widthFt} ft
              </div>

              {/* Furniture Items on Canvas */}
              {items.map((item) => {
                const isSelected = selectedItemId === item.id;
                const widthPx = item.widthFt * pxScale;
                const heightPx = item.heightFt * pxScale;
                const leftPx = item.x * pxScale;
                const topPx = item.y * pxScale;
                const isInvalid = invalidItemIds.has(item.id);

                return (
                  <div
                    key={item.id}
                    onMouseDown={(e) => handleCanvasItemMouseDown(e, item)}
                    className={`absolute select-none cursor-move flex items-center justify-center text-center rounded border ${
                      isLayoutAnimating ? 'transition-[left,top,transform] duration-500 ease-out' : 'transition-shadow'
                    } ${
                      isSelected
                        ? 'ring-2 ring-primary border-primary bg-primary-100/90 shadow-md z-20'
                        : isInvalid
                          ? 'border-rose-600 bg-rose-100/80 z-10'
                          : 'border-slate-700/60 bg-white/90 hover:border-primary shadow-sm z-10'
                    }`}
                    style={{
                      left: `${leftPx}px`,
                      top: `${topPx}px`,
                      width: `${widthPx}px`,
                      height: `${heightPx}px`,
                      transform: `rotate(${item.rotation}deg)`,
                      transformOrigin: 'center center',
                    }}
                  >
                    <div className="p-1 flex flex-col items-center justify-center overflow-hidden w-full h-full pointer-events-none">
                      <span className="text-[10px] font-bold text-slate-800 leading-tight truncate max-w-full">
                        {item.name}
                      </span>
                      <span className="text-[8px] text-slate-500 font-semibold truncate">
                        {item.widthFt}' × {item.heightFt}'
                      </span>
                    </div>

                    {isSelected && (
                      <>
                        <div className="absolute -top-1 -left-1 w-2 h-2 bg-primary rounded-full" />
                        <div className="absolute -top-1 -right-1 w-2 h-2 bg-primary rounded-full" />
                        <div className="absolute -bottom-1 -left-1 w-2 h-2 bg-primary rounded-full" />
                        <div className="absolute -bottom-1 -right-1 w-2 h-2 bg-primary rounded-full" />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Scale & Cost Whisper Badge */}
          <div className="absolute bottom-3 left-3 bg-white/95 px-3 py-1 rounded-lg text-[10px] font-semibold text-slate-700 border border-slate-200 shadow-sm flex items-center gap-2">
            <span>Scale: 1 ft = {Math.round(pxScale)}px · {items.length} items</span>
            {predictedCost != null && (
              <span className="text-primary font-bold">· Est. ₹{predictedCost.toLocaleString('en-IN')}</span>
            )}
          </div>

          {photoBackdropUrl && (
            <button
              type="button"
              onClick={() => setPhotoBackdrop(null)}
              className="absolute top-3 right-3 bg-white/95 px-2.5 py-1 rounded text-[10px] font-semibold text-slate-600 border border-slate-200 hover:text-rose-600 shadow-sm"
            >
              Clear photo backdrop
            </button>
          )}

          {invalidItemIds.size > 0 && (
            <div className="absolute bottom-3 right-3 border border-rose-300 bg-rose-50 text-rose-700 px-3 py-1 rounded-lg text-[10px] font-bold shadow-sm">
              {invalidItemIds.size} overlap collision — adjust before saving
            </div>
          )}
        </div>

        {/* Right Panel: AI Coach & Properties Tabs */}
        {!isImmersive && (
          <div className="lg:col-span-3 card !p-4 h-[620px] flex flex-col overflow-hidden shadow-sm">
            {/* Tab Header */}
            <div className="flex gap-1.5 mb-3 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setRightTab('coach')}
                className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  rightTab === 'coach' ? 'bg-white text-primary shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center justify-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> AI Coach
                </span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab('props')}
                className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  rightTab === 'props' ? 'bg-white text-primary shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center justify-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" /> Properties
                </span>
              </button>
            </div>

            {rightTab === 'coach' ? (
              <div className="flex-1 min-h-0 overflow-hidden">
                <StudioAICoach
                  roomType={roomType || 'BEDROOM'}
                  lengthFt={lengthFt}
                  widthFt={widthFt}
                  heightFt={heightFt}
                  items={items}
                  catalog={catalogItems}
                  analysis={analysis}
                  onReplaceItems={(next, animate) => replaceItems(next, { animate })}
                  onSetPositions={(next, animate) => setItemsPositions(next, { animate })}
                  onApplySuggestion={applySuggestion}
                  predictedCost={predictedCost}
                  costRange={costRange}
                  costSource={costSource}
                />
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto flex flex-col justify-between">
                <div>
                  {/* Layout Check Mini-Card */}
                  <div className="mb-4 rounded-xl border border-primary/20 bg-indigo-50/60 p-3 text-xs">
                    <div className="mb-1.5 flex items-center gap-1.5 font-bold text-primary">
                      <Sparkles className="h-3.5 w-3.5" /> Layout Health
                    </div>
                    <div className="grid grid-cols-2 gap-y-1 text-slate-600 text-[11px] font-medium">
                      <span>Score: <strong className="text-slate-900">{analysis.score}/100</strong></span>
                      <span>Walkable: <strong className="text-slate-900">{analysis.walkablePercent.toFixed(0)}%</strong></span>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">{analysis.recommendation}</p>
                  </div>

                  {selectedItem ? (
                    <div className="space-y-3.5">
                      <div className="pb-2 border-b border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Selected Item</span>
                        <h3 className="text-sm font-bold text-slate-900 mt-0.5">{selectedItem.name}</h3>
                      </div>

                      <div className="space-y-3">
                        {([
                          { label: 'Length (ft)', key: 'widthFt' as const, step: 0.5 },
                          { label: 'Width / Depth (ft)', key: 'heightFt' as const, step: 0.5 },
                          { label: 'Height (ft)', key: 'verticalHeightFt' as const, step: 0.5 },
                          { label: 'Rotation (°)', key: 'rotation' as const, step: 15 },
                        ]).map((field) => (
                          <div key={field.label}>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1">
                              {field.label}
                            </label>
                            <input
                              type="number"
                              step={field.step}
                              min={field.key === 'rotation' ? undefined : 0.5}
                              value={
                                field.key === 'verticalHeightFt'
                                  ? selectedItem.verticalHeightFt || 2.5
                                  : selectedItem[field.key]
                              }
                              onChange={(e) =>
                                updateItem(selectedItem.id, {
                                  [field.key]: parseFloat(e.target.value) || 0,
                                })
                              }
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-primary/20 focus:border-primary"
                            />
                          </div>
                        ))}
                      </div>

                      {selectedItem.customizations?.materialName && (
                        <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-100 text-xs space-y-1 text-primary">
                          <div className="font-bold">Custom Specs:</div>
                          <div className="text-[11px] text-slate-700">{selectedItem.customizations.materialName}</div>
                          {selectedItem.customizations.finishName && (
                            <div className="text-[11px] text-slate-500">Finish: {selectedItem.customizations.finishName}</div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center py-10 text-slate-400">
                      <Sliders className="w-8 h-8 mb-2 opacity-40" />
                      <p className="text-xs font-medium">Select an item on the canvas to configure properties</p>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <button
                    onClick={() => {
                      if (selectedItem) {
                        navigate(`/projects/${id || 'proj-1'}/design/customize/${selectedItem.id}`);
                      } else {
                        toast.error('Please select an item to customize');
                      }
                    }}
                    disabled={!selectedItem}
                    className="w-full py-2.5 bg-primary hover:bg-primary-600 active:bg-primary-700 text-white font-semibold text-xs rounded-xl shadow-md shadow-primary/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Customize Item</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

      </div>

      {/* Photo Reconstruction Panel Modal */}
      {isPhotoWorkflowOpen && (
        <PhotoReconstructionPanel
          onClose={() => setIsPhotoWorkflowOpen(false)}
          catalog={catalogItems}
          roomType={roomType || 'BEDROOM'}
          onImport={({ backdropUrl, lengthFt: L, widthFt: W, items: imported, message }) => {
            setPhotoBackdrop(backdropUrl, 0.38);
            setRoomDimensions(L, W, heightFt);
            replaceItems(imported, { animate: true });
            setTimeout(() => replaceItems(imported, { animate: false }), 700);
            setIsPhotoWorkflowOpen(false);
            setRightTab('coach');
            toast.success('Approximate layout loaded from photo scale (experimental)');
            if (message) toast(message, { duration: 4000 });
          }}
        />
      )}

      {/* Realistic Interior Render Modal */}
      <RealisticRenderModal
        open={isRenderModalOpen}
        onClose={() => setIsRenderModalOpen(false)}
        roomName={roomName || 'Master Bedroom'}
        roomType={roomType || 'BEDROOM'}
        lengthFt={lengthFt}
        widthFt={widthFt}
        heightFt={heightFt}
        items={items}
      />
    </div>
  );
};
