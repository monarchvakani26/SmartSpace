import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  AlertCircle,
  Box,
  Camera,
  CheckCircle2,
  Download,
  Lightbulb,
  LoaderCircle,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
  Wand2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { LayoutItem } from '../../types';
import { layout2DTo3D } from '../../utils/layout3d';
import {
  aiService,
  PhotorealisticRenderResult,
  PhotorealisticRenderStatus,
} from '../../services/aiService';
import {
  CameraPresetKey,
  FurnitureMesh,
  getCameraPreset,
  RoomShell,
  StudioLighting,
  useStudioTextures,
} from './Scene3D';

interface RealisticRenderModalProps {
  open: boolean;
  onClose: () => void;
  roomName: string;
  roomType: string;
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  items: LayoutItem[];
}

type ViewMode = '3d' | 'ai';
type LightingMood = 'daylight' | 'evening' | 'studio';
type InteriorStyle = 'MODERN' | 'MINIMALIST' | 'LUXURY' | 'CLASSIC' | 'JAPANDI';

const CAMERA_ANGLES: Array<{ id: CameraPresetKey; label: string; desc: string }> = [
  { id: 'corner', label: 'Corner View', desc: 'Balanced architectural perspective' },
  { id: 'eye', label: 'Eye-Level', desc: 'Human-height interior view' },
  { id: 'front', label: 'Front Elevation', desc: 'Straight-on room framing' },
  { id: 'iso', label: 'Isometric', desc: 'Full spatial overview' },
  { id: 'top', label: 'Top-Down', desc: 'Overhead layout alignment' },
];

const LIGHTING_MOODS: Array<{ id: LightingMood; label: string; icon: React.ReactNode }> = [
  { id: 'daylight', label: 'Daylight', icon: <Sun className="w-3.5 h-3.5" /> },
  { id: 'evening', label: 'Warm Evening', icon: <Moon className="w-3.5 h-3.5" /> },
  { id: 'studio', label: 'Studio', icon: <Lightbulb className="w-3.5 h-3.5" /> },
];

const INTERIOR_STYLES: Array<{ id: InteriorStyle; label: string; desc: string }> = [
  { id: 'MODERN', label: 'Modern Contemporary', desc: 'Clean architectural lines & warm oak/walnut' },
  { id: 'MINIMALIST', label: 'Minimalist Scandinavian', desc: 'Pale timber, linen & diffused light' },
  { id: 'LUXURY', label: 'Warm Luxury', desc: 'Rich walnut, brass accents & cove lighting' },
  { id: 'CLASSIC', label: 'Classic Warm Timber', desc: 'Timeless wood joinery & plaster walls' },
  { id: 'JAPANDI', label: 'Japandi Natural', desc: 'Matte wood, organic textiles & calm shadows' },
];

interface CaptureBundle {
  colorDataUrl: string;
  depthDataUrl: string;
}

function resizeDataUrlToBlob(dataUrl: string, maxDim = 1280): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const targetW = Math.max(64, Math.round(img.width * scale));
      const targetH = Math.max(64, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not initialize 2D canvas for image scaling'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to encode PNG image'));
        },
        'image/png',
        0.95
      );
    };
    img.onerror = () => reject(new Error('Failed to read captured 3D image'));
    img.src = dataUrl;
  });
}

function RenderBridge({
  cameraAngle,
  angleTrigger,
  lengthFt,
  widthFt,
  heightFt,
  controlsRef,
  onCaptureReady,
}: {
  cameraAngle: CameraPresetKey;
  angleTrigger: number;
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  onCaptureReady: (fn: () => CaptureBundle) => void;
}) {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    onCaptureReady(() => {
      // 1. Render standard PBR color reference image
      gl.render(scene, camera);
      const colorDataUrl = gl.domElement.toDataURL('image/png');

      // 2. Render calibrated architectural depth map for structural conditioning
      let depthDataUrl = colorDataUrl;
      if (camera instanceof THREE.PerspectiveCamera) {
        const prevNear = camera.near;
        const prevFar = camera.far;
        const prevBg = scene.background;
        const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking });

        try {
          camera.near = 1.0;
          camera.far = Math.max(lengthFt, widthFt, heightFt) * 2.8;
          camera.updateProjectionMatrix();
          scene.background = new THREE.Color('#000000');
          scene.overrideMaterial = depthMat;
          gl.render(scene, camera);
          depthDataUrl = gl.domElement.toDataURL('image/png');
        } finally {
          scene.overrideMaterial = null;
          scene.background = prevBg;
          camera.near = prevNear;
          camera.far = prevFar;
          camera.updateProjectionMatrix();
          depthMat.dispose();
          gl.render(scene, camera);
        }
      }

      return { colorDataUrl, depthDataUrl };
    });
  }, [gl, scene, camera, lengthFt, widthFt, heightFt, onCaptureReady]);

  useEffect(() => {
    const cam = getCameraPreset(cameraAngle, lengthFt, widthFt, heightFt);
    camera.position.set(...cam.position);
    if (controlsRef.current) {
      controlsRef.current.target.set(...cam.target);
      controlsRef.current.update();
    }
  }, [cameraAngle, angleTrigger, lengthFt, widthFt, heightFt, camera, controlsRef]);

  return null;
}

function RenderSceneContent({
  lengthFt,
  widthFt,
  heightFt,
  items,
  lightingMood,
}: {
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  items: LayoutItem[];
  lightingMood: LightingMood;
}) {
  const textures = useStudioTextures();
  return (
    <>
      <color attach="background" args={[lightingMood === 'evening' ? '#090D16' : '#111827']} />
      <StudioLighting lengthFt={lengthFt} widthFt={widthFt} heightFt={heightFt} lightingMood={lightingMood} />
      <RoomShell
        lengthFt={lengthFt}
        widthFt={widthFt}
        heightFt={heightFt}
        textures={textures}
        enclosed
        lightingMood={lightingMood}
      />
      {items.map((item) => {
        const height = item.verticalHeightFt || 2.5;
        const pos = layout2DTo3D(item);
        return (
          <group
            key={item.id}
            position={[pos.x, pos.y, pos.z]}
            rotation={[0, (-item.rotation * Math.PI) / 180, 0]}
          >
            <FurnitureMesh item={item} height={height} invalid={false} selected={false} textures={textures} />
          </group>
        );
      })}
    </>
  );
}

export const RealisticRenderModal: React.FC<RealisticRenderModalProps> = ({
  open,
  onClose,
  roomName,
  roomType,
  lengthFt,
  widthFt,
  heightFt,
  items,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const captureFnRef = useRef<(() => CaptureBundle) | null>(null);
  const pressedOutsideRef = useRef(false);

  const [viewMode, setViewMode] = useState<ViewMode>('3d');
  const [cameraAngle, setCameraAngle] = useState<CameraPresetKey>('corner');
  const [angleTrigger, setAngleTrigger] = useState(0);
  const [lightingMood, setLightingMood] = useState<LightingMood>('daylight');
  const [interiorStyle, setInteriorStyle] = useState<InteriorStyle>('MODERN');

  // Mode A state
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);

  // Mode B (AI Photorealistic) state
  const [aiStatus, setAiStatus] = useState<PhotorealisticRenderStatus | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStage, setAiStage] = useState('');
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<PhotorealisticRenderResult | null>(null);
  const [aiReferencePreview, setAiReferencePreview] = useState<string | null>(null);
  const [showCompare, setShowCompare] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setCapturedUrl(null);
      setAiError(null);
      dialog.showModal();
      aiService.getPhotorealisticRenderStatus().then(setAiStatus);
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const initialCam = getCameraPreset(cameraAngle, lengthFt, widthFt, heightFt);

  const handleCapture3D = () => {
    if (!captureFnRef.current) {
      toast.error('3D viewport is still initializing');
      return;
    }
    try {
      const { colorDataUrl } = captureFnRef.current();
      setCapturedUrl(colorDataUrl);
      toast.success('3D geometric snapshot captured!');
    } catch {
      toast.error('Could not capture 3D render image');
    }
  };

  const handleDownload3D = () => {
    const url = capturedUrl || captureFnRef.current?.().colorDataUrl;
    if (!url) return;
    const safeName = (roomName || 'SmartSpace_Room').replace(/[^a-z0-9_-]+/gi, '_');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}_3D_${cameraAngle}.png`;
    a.click();
    toast.success('3D Render PNG downloaded!');
  };

  const handleGenerateAI = async () => {
    if (!captureFnRef.current) {
      toast.error('3D scene reference is still initializing');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    setShowCompare(false);

    try {
      setAiStage('Capturing 3D reference & depth map…');
      const { colorDataUrl, depthDataUrl } = captureFnRef.current();
      setAiReferencePreview(colorDataUrl);

      const [refBlob, depthBlob] = await Promise.all([
        resizeDataUrlToBlob(colorDataUrl, 1280),
        resizeDataUrlToBlob(depthDataUrl, 1280),
      ]);

      setAiStage('Generating photorealistic interior via AI service…');
      const metadata = {
        roomName: roomName || 'Master Bedroom',
        roomType: roomType || 'BEDROOM',
        lengthFt,
        widthFt,
        heightFt,
        wallFinish: 'Smooth architectural plaster walls with timber baseboards',
        floorFinish: 'Warm natural oak timber plank flooring',
        items: items.map((i) => ({
          id: i.id,
          name: i.name,
          category: i.category,
          x: i.x,
          y: i.y,
          rotation: i.rotation,
          widthFt: i.widthFt,
          heightFt: i.heightFt,
          verticalHeightFt: i.verticalHeightFt || 2.5,
          customizations: i.customizations || {},
        })),
      };

      const result = await aiService.generatePhotorealisticRender({
        referenceBlob: refBlob,
        depthBlob,
        metadata,
        style: interiorStyle,
        lighting: lightingMood,
        cameraAngle,
      });

      setAiResult(result);
      toast.success('AI photorealistic render generated!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI image generation failed';
      setAiError(msg);
      toast.error('AI generation unavailable — check status details');
    } finally {
      setAiLoading(false);
      setAiStage('');
    }
  };

  const handleDownloadAI = () => {
    if (!aiResult?.image_data_url) return;
    const safeName = (roomName || 'SmartSpace_Room').replace(/[^a-z0-9_-]+/gi, '_');
    const a = document.createElement('a');
    a.href = aiResult.image_data_url;
    a.download = `${safeName}_AI_Photorealistic_${interiorStyle.toLowerCase()}_${cameraAngle}.png`;
    a.click();
    toast.success('AI Photorealistic PNG downloaded!');
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="realistic-render-title"
      onPointerDown={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pressedOutsideRef.current =
          e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
      }}
      onPointerUp={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const releasedOutside =
          e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
        if (pressedOutsideRef.current && releasedOutside) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className="m-auto w-[min(95vw,1140px)] max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="p-6 space-y-5">
        {/* Header + Mode Switcher */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-primary/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                <Sparkles className="w-3 h-3" /> Interior Visualization Studio
              </span>
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                {lengthFt} ft × {widthFt} ft × {heightFt} ft · {items.length} items
              </span>
            </div>
            <h1 id="realistic-render-title" className="text-xl font-bold text-slate-900 mt-1.5">
              Realistic Render — {roomName || 'Master Bedroom'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Mode A renders exact Three.js geometry offline; Mode B uses your 3D render + depth map to generate an AI photograph without altering your 2D design.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  viewMode === '3d' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Box className="w-3.5 h-3.5 text-primary" />
                <span>A. 3D Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('ai')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  viewMode === 'ai' ? 'bg-primary text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>B. AI Photorealistic</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close realistic render dialog"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Studio Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Viewport */}
          <div className="lg:col-span-8 space-y-3">
            <div className="relative h-[460px] w-full overflow-hidden rounded-2xl bg-slate-950 border border-slate-800 shadow-inner">
              {/* Persistent Three.js Canvas (always drives Mode A and captures Mode B reference + depth map) */}
              {open && (
                <div className={viewMode === '3d' ? 'h-full w-full' : 'h-full w-full opacity-0 pointer-events-none'}>
                  <Canvas
                    shadows={{ type: THREE.PCFShadowMap }}
                    dpr={2}
                    gl={{
                      antialias: true,
                      preserveDrawingBuffer: true,
                      toneMapping: THREE.ACESFilmicToneMapping,
                      toneMappingExposure: lightingMood === 'evening' ? 1.08 : 1.12,
                    }}
                    camera={{ position: initialCam.position, fov: 44 }}
                  >
                    <RenderSceneContent
                      lengthFt={lengthFt}
                      widthFt={widthFt}
                      heightFt={heightFt}
                      items={items}
                      lightingMood={lightingMood}
                    />
                    <OrbitControls
                      ref={controlsRef}
                      makeDefault
                      enableDamping
                      dampingFactor={0.08}
                      minDistance={3}
                      maxDistance={Math.max(lengthFt, widthFt) * 3}
                      target={initialCam.target}
                      maxPolarAngle={Math.PI / 2.02}
                    />
                    <RenderBridge
                      cameraAngle={cameraAngle}
                      angleTrigger={angleTrigger}
                      lengthFt={lengthFt}
                      widthFt={widthFt}
                      heightFt={heightFt}
                      controlsRef={controlsRef}
                      onCaptureReady={(fn) => {
                        captureFnRef.current = fn;
                      }}
                    />
                  </Canvas>
                </div>
              )}

              {/* Mode A: Captured 3D Snapshot Overlay */}
              {viewMode === '3d' && capturedUrl && (
                <div className="absolute inset-0 z-10 bg-slate-950 flex flex-col">
                  <img src={capturedUrl} alt="Captured 3D geometric room render" className="w-full h-full object-contain" />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5 bg-emerald-600/95 text-white px-3 py-1 rounded-lg text-[11px] font-bold shadow-lg">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>3D Geometric Snapshot Ready</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCapturedUrl(null)}
                    className="absolute top-3 right-3 flex items-center gap-1.5 bg-slate-900/90 hover:bg-slate-800 text-white border border-white/15 px-3 py-1 rounded-lg text-[11px] font-semibold shadow-lg"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Resume Interactive 3D</span>
                  </button>
                </div>
              )}

              {viewMode === '3d' && !capturedUrl && (
                <div className="absolute bottom-3 left-3 bg-slate-900/80 backdrop-blur-sm border border-white/15 text-slate-200 px-3 py-1 rounded-lg text-[10px] font-medium">
                  Mode A (Offline 3D): Orbit or pick a camera angle, then capture PNG or switch to Mode B for AI render
                </div>
              )}

              {/* Mode B: AI Photorealistic Viewport */}
              {viewMode === 'ai' && (
                <div className="absolute inset-0 z-20 bg-slate-950 flex flex-col justify-center items-center p-4">
                  {aiLoading ? (
                    <div className="text-center space-y-3 max-w-sm">
                      <div className="w-12 h-12 mx-auto rounded-2xl bg-primary/20 border border-primary/40 flex items-center justify-center text-primary-300">
                        <LoaderCircle className="w-6 h-6 animate-spin" />
                      </div>
                      <p className="text-sm font-bold text-white">{aiStage || 'Generating AI interior render…'}</p>
                      <p className="text-xs text-slate-400">
                        Conditioning on your exact {lengthFt}×{widthFt} ft layout ({items.length} items), 3D reference image, and depth map.
                      </p>
                    </div>
                  ) : aiError ? (
                    <div className="max-w-md rounded-2xl border border-rose-500/30 bg-rose-950/50 p-5 text-left space-y-3">
                      <div className="flex items-start gap-2.5 text-rose-200">
                        <AlertCircle className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
                        <div>
                          <p className="text-sm font-bold text-white">AI Photorealistic Generation Unavailable</p>
                          <p className="text-xs text-rose-200/90 mt-1 leading-relaxed">{aiError}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setViewMode('3d')}
                          className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold hover:bg-slate-100"
                        >
                          Use Mode A: 3D Preview
                        </button>
                        <button
                          type="button"
                          onClick={handleGenerateAI}
                          className="px-3 py-1.5 rounded-lg border border-white/20 text-white text-xs font-semibold hover:bg-white/10"
                        >
                          Retry
                        </button>
                      </div>
                    </div>
                  ) : aiResult ? (
                    <div className="relative w-full h-full flex items-center justify-center">
                      {showCompare && aiReferencePreview ? (
                        <div className="grid grid-cols-2 gap-2 w-full h-full">
                          <div className="relative h-full bg-slate-900 rounded-xl overflow-hidden border border-white/10">
                            <img src={aiReferencePreview} alt="3D geometric reference" className="w-full h-full object-contain" />
                            <span className="absolute bottom-2 left-2 bg-slate-900/85 text-slate-200 px-2 py-0.5 rounded text-[10px] font-bold">
                              3D Geometric Source
                            </span>
                          </div>
                          <div className="relative h-full bg-slate-900 rounded-xl overflow-hidden border border-primary/40">
                            <img src={aiResult.image_data_url} alt="AI photorealistic render" className="w-full h-full object-contain" />
                            <span className="absolute bottom-2 left-2 bg-primary text-white px-2 py-0.5 rounded text-[10px] font-bold">
                              AI Photorealistic Output
                            </span>
                          </div>
                        </div>
                      ) : (
                        <img
                          src={aiResult.image_data_url}
                          alt="AI photorealistic interior render"
                          className="w-full h-full object-contain rounded-xl"
                        />
                      )}

                      <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 bg-primary/95 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold shadow-lg">
                          <Sparkles className="w-3 h-3" />
                          AI-Generated ({aiResult.provider} · {aiResult.model})
                        </span>
                        <span className="bg-slate-900/85 border border-white/15 text-slate-200 px-2 py-1 rounded-lg text-[10px] font-semibold">
                          Guided by {aiResult.structural_conditioning.replace(/_/g, ' ')}
                        </span>
                      </div>

                      {aiReferencePreview && (
                        <button
                          type="button"
                          onClick={() => setShowCompare((v) => !v)}
                          className="absolute top-2 right-2 bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-white px-2.5 py-1 rounded-lg text-[10px] font-semibold shadow-lg"
                        >
                          {showCompare ? 'Single View' : 'Compare 3D vs AI'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="text-center max-w-md space-y-3">
                      <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
                        <Wand2 className="w-6 h-6" />
                      </div>
                      <h2 className="text-base font-bold text-white">AI Photorealistic Interior Generation</h2>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Captures your exact Three.js 3D scene and depth map, then sends them with your room dimensions, furniture specs, and style preferences to the backend image-to-image AI service.
                      </p>
                      <button
                        type="button"
                        onClick={handleGenerateAI}
                        className="btn-primary !py-2.5 !px-5 text-xs shadow-lg shadow-primary/30"
                      >
                        <Sparkles className="w-4 h-4 mr-1.5" />
                        Generate AI Photorealistic Render
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Service Connectivity Banner in Mode B */}
            {viewMode === 'ai' && aiStatus && (
              <div
                className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                  aiStatus.configured
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                {aiStatus.configured ? (
                  <Wifi className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
                ) : (
                  <WifiOff className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                )}
                <div>
                  <span className="font-bold">
                    {aiStatus.configured ? `Remote AI Ready (${aiStatus.provider} · ${aiStatus.model})` : 'External AI API Required'}
                  </span>
                  <span className="ml-1.5 text-[11px] opacity-90">{aiStatus.message}</span>
                </div>
              </div>
            )}
          </div>

          {/* Controls Sidebar */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
            {viewMode === 'ai' && (
              <div>
                <label
                  htmlFor="ai-interior-style"
                  className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                >
                  Interior Design Style
                </label>
                <select
                  id="ai-interior-style"
                  value={interiorStyle}
                  onChange={(e) => setInteriorStyle(e.target.value as InteriorStyle)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-primary/20 focus:border-primary"
                >
                  {INTERIOR_STYLES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} — {s.desc}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <span className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2">
                Camera Angle
              </span>
              <div className="space-y-1.5">
                {CAMERA_ANGLES.map((angle) => (
                  <button
                    key={angle.id}
                    type="button"
                    onClick={() => {
                      setCapturedUrl(null);
                      setCameraAngle(angle.id);
                      setAngleTrigger((n) => n + 1);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-all ${
                      cameraAngle === angle.id
                        ? 'bg-white border-primary text-primary shadow-sm font-bold'
                        : 'bg-white/70 border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div>{angle.label}</div>
                    <div className="text-[10px] font-normal text-slate-500">{angle.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2">
                Lighting Mood
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {LIGHTING_MOODS.map((mood) => (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => {
                      setCapturedUrl(null);
                      setLightingMood(mood.id);
                    }}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-xl border text-[11px] font-semibold transition-all ${
                      lightingMood === mood.id
                        ? 'bg-primary text-white border-primary shadow-sm'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {mood.icon}
                    <span>{mood.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Mode-Specific Primary & Export Actions */}
            <div className="pt-2 border-t border-slate-200 space-y-2.5">
              {viewMode === '3d' ? (
                <>
                  <button
                    type="button"
                    autoFocus
                    onClick={handleCapture3D}
                    className="w-full btn-primary !py-2.5 text-xs flex items-center justify-center gap-2 shadow-md shadow-primary/25"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{capturedUrl ? 'Re-Capture 3D Snapshot' : 'Capture 3D Render'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownload3D}
                    className="w-full btn-outline !py-2.5 text-xs bg-white flex items-center justify-center gap-2 font-semibold text-slate-800"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export 3D Render (PNG)</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    autoFocus
                    disabled={aiLoading}
                    onClick={handleGenerateAI}
                    className="w-full btn-primary !py-2.5 text-xs flex items-center justify-center gap-2 shadow-md shadow-primary/25 disabled:opacity-60"
                  >
                    {aiLoading ? (
                      <>
                        <LoaderCircle className="w-4 h-4 animate-spin" />
                        <span>Generating…</span>
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-4 h-4" />
                        <span>{aiResult ? 'Regenerate AI Render' : 'Generate AI Photorealistic'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!aiResult?.image_data_url || aiLoading}
                    onClick={handleDownloadAI}
                    className="w-full btn-outline !py-2.5 text-xs bg-white flex items-center justify-center gap-2 font-semibold text-slate-800 disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download AI Render (PNG)</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
};
