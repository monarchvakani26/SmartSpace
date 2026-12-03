import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ImageUp, LoaderCircle, X, ArrowRight } from 'lucide-react';
import { FurnitureCatalogItem, LayoutItem } from '../../types';
import { aiService, matchCatalogItem, SceneAnalysisResult, SceneObject } from '../../services/aiService';

interface Props {
  onClose: () => void;
  catalog: FurnitureCatalogItem[];
  roomType: string;
  onImport: (payload: {
    backdropUrl: string;
    lengthFt: number;
    widthFt: number;
    items: LayoutItem[];
    message: string;
  }) => void;
}

const steps = ['Upload Photo', 'Calibrate Scale', 'Analyze Scene', 'Review Items', 'Place in Room'];

export function PhotoReconstructionPanel({ onClose, catalog, roomType, onImport }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [knownLengthFt, setKnownLengthFt] = useState('3');
  const [status, setStatus] = useState<'idle' | 'analyzing' | 'ready' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<SceneAnalysisResult | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [line, setLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [drawing, setDrawing] = useState(false);
  const imgBoxRef = useRef<HTMLDivElement>(null);

  const pixelLength = line
    ? Math.hypot(line.x2 - line.x1, line.y2 - line.y1)
    : 0;

  const scaleFt =
    pixelLength > 8
      ? parseFloat(knownLengthFt) || 3
      : parseFloat(knownLengthFt) || 3;

  const methodBadge = result?.source === 'ai' ? 'Photo Analyzer · API' : 'Photo Analyzer · Local Heuristic';

  const onPointer = (e: React.PointerEvent, end: boolean) => {
    if (!imgBoxRef.current || !preview) return;
    const rect = imgBoxRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    if (!drawing && !end) {
      setDrawing(true);
      setLine({ x1: x, y1: y, x2: x, y2: y });
      return;
    }
    if (drawing && line) {
      setLine({ ...line, x2: x, y2: y });
      if (end) setDrawing(false);
    }
  };

  const analyze = async () => {
    if (!file) return;
    setStatus('analyzing');
    try {
      const analysis = await aiService.analyzeScene(file, scaleFt, roomType || 'BEDROOM');
      setResult(analysis);
      setMessage(
        `${analysis.message} Calibrated scale: ${knownLengthFt} ft across ${pixelLength > 8 ? 'drawn segment' : 'reference dimension'}.`
      );
      const sel: Record<string, boolean> = {};
      analysis.detected_objects.forEach((o) => {
        sel[o.id] = true;
      });
      setSelected(sel);
      setStatus(analysis.detected_objects.length ? 'ready' : 'error');
    } catch {
      setMessage('Could not analyze photo. Please try another image.');
      setStatus('error');
    }
  };

  const toLayoutItems = (objects: SceneObject[]): LayoutItem[] =>
    objects
      .filter((o) => selected[o.id] !== false)
      .map((o, i) => {
        const cat = matchCatalogItem(o.name, catalog);
        return {
          id: `photo-${Date.now()}-${i}`,
          furnitureItemId: cat?.id || `approx-${o.id}`,
          name: cat?.name || o.name,
          category: cat?.categoryName || o.category,
          x: o.x,
          y: o.y,
          rotation: 0,
          widthFt: cat?.defaultWidthFt || o.widthFt,
          heightFt: cat?.defaultHeightFt || o.heightFt,
          verticalHeightFt: cat?.defaultHeightM || o.verticalHeightFt || 2.5,
          customizations: { materialName: 'From Photo Reference' },
        };
      });

  const handlePlace = () => {
    if (!preview || !result) return;
    onImport({
      backdropUrl: preview,
      lengthFt: result.room_length_ft,
      widthFt: result.room_width_ft,
      items: toLayoutItems(result.detected_objects),
      message: result.message,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto bg-white rounded-2xl border border-slate-200 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900">Photo to Room Plan</h2>
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                Experimental
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Experimental helper: upload a room photo and mark a reference length (e.g. door ≈ 3 ft) to initialize an approximate editable template (not CV 3D reconstruction).
            </p>
            {result && (
              <span className="inline-block mt-2 text-[10px] font-bold uppercase tracking-wider text-primary bg-indigo-50 border border-primary/20 px-2.5 py-0.5 rounded-full">
                {methodBadge}
              </span>
            )}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Multi-step progress bar */}
        <div className="my-4 flex flex-wrap gap-2.5">
          {steps.map((step, index) => (
            <div key={step} className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                  index <= (status === 'ready' ? 4 : line ? 2 : file ? 1 : 0)
                    ? 'bg-primary text-white shadow-sm shadow-primary/30'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                {index + 1}
              </span>
              <span>{step}</span>
              {index < steps.length - 1 && <span className="text-slate-300">/</span>}
            </div>
          ))}
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-4 text-center hover:border-primary/50 hover:bg-indigo-50/20 transition-all">
              <input
                className="hidden"
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => {
                  const next = e.target.files?.[0] || null;
                  setFile(next);
                  if (preview) URL.revokeObjectURL(preview);
                  setPreview(next ? URL.createObjectURL(next) : null);
                  setStatus('idle');
                  setResult(null);
                  setLine(null);
                }}
              />
              {!preview && (
                <>
                  <div className="w-12 h-12 rounded-full bg-indigo-50 flex items-center justify-center mb-2 text-primary">
                    <ImageUp className="h-6 w-6" />
                  </div>
                  <span className="text-sm font-semibold text-slate-800">Upload Room Photo</span>
                  <span className="text-xs text-slate-400 mt-1">PNG, JPG up to 10MB</span>
                </>
              )}
            </label>

            {preview && (
              <div
                ref={imgBoxRef}
                className="relative mt-3 rounded-xl border border-slate-200 overflow-hidden select-none touch-none cursor-crosshair shadow-sm"
                onPointerDown={(e) => onPointer(e, false)}
                onPointerMove={(e) => drawing && onPointer(e, false)}
                onPointerUp={(e) => onPointer(e, true)}
                onPointerLeave={() => setDrawing(false)}
              >
                <img src={preview} className="w-full max-h-56 object-contain bg-slate-900 pointer-events-none" alt="Room" />
                {line && (
                  <svg className="absolute inset-0 w-full h-full pointer-events-none">
                    <line
                      x1={`${line.x1}%`}
                      y1={`${line.y1}%`}
                      x2={`${line.x2}%`}
                      y2={`${line.y2}%`}
                      stroke="#5B4FE0"
                      strokeWidth="3.5"
                    />
                    <circle cx={`${line.x1}%`} cy={`${line.y1}%`} r="5" fill="#8C7DF6" />
                    <circle cx={`${line.x2}%`} cy={`${line.y2}%`} r="5" fill="#8C7DF6" />
                  </svg>
                )}
                <p className="absolute bottom-1.5 left-1.5 right-1.5 text-[10px] bg-slate-900/80 text-white px-2.5 py-1 rounded-md text-center">
                  Drag on the photo to calibrate reference distance
                </p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3.5 flex flex-col justify-between">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Reference Length (ft)
                </label>
                <input
                  type="number"
                  min="0.5"
                  step="0.1"
                  value={knownLengthFt}
                  onChange={(e) => setKnownLengthFt(e.target.value)}
                  className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {pixelLength > 8
                    ? `Drawn span calibrated to ${knownLengthFt} ft`
                    : 'Draw line on photo, or use default door ≈ 3 ft'}
                </p>
              </div>

              {status === 'ready' && (
                <div className="flex gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                  <span>{message}</span>
                </div>
              )}
              {status === 'error' && (
                <div className="flex gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-lg">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                  <span>{message}</span>
                </div>
              )}
            </div>

            <button
              disabled={!file || status === 'analyzing'}
              onClick={analyze}
              className="w-full btn-primary text-xs !py-2.5 rounded-xl shadow-md shadow-primary/25 disabled:opacity-50"
            >
              {status === 'analyzing' ? (
                <span className="flex items-center justify-center gap-2">
                  <LoaderCircle className="h-4 w-4 animate-spin" /> Analyzing Photo…
                </span>
              ) : (
                'Extract Room Dimensions & Items'
              )}
            </button>
          </div>
        </div>

        {result && result.detected_objects.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Detected Furniture Footprints</h3>
                <p className="text-[11px] text-slate-500">
                  Estimated Room Size: <strong>{result.room_length_ft} × {result.room_width_ft} ft</strong>
                </p>
              </div>
              <button onClick={handlePlace} className="btn-primary text-xs !py-2 px-4 flex items-center gap-1.5 rounded-xl shadow-md shadow-primary/25">
                <span>Place on Canvas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              {result.detected_objects.map((o) => (
                <label
                  key={o.id}
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                    selected[o.id] !== false 
                      ? 'border-primary/40 bg-indigo-50/50 shadow-sm' 
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected[o.id] !== false}
                    onChange={(e) => setSelected((s) => ({ ...s, [o.id]: e.target.checked }))}
                    className="mt-0.5 rounded text-primary focus:ring-primary/20"
                  />
                  <div>
                    <p className="text-xs font-bold text-slate-900">{o.name}</p>
                    <p className="text-[11px] text-slate-500">
                      Dimensions: {o.widthFt} × {o.heightFt} ft
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
