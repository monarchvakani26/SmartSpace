import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent, useThree } from '@react-three/fiber';
import { Grid, OrbitControls, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { Group } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { LayoutItem } from '../../types';
import { clampAndSnap, collisionIds, layout2DTo3D, layout3DTo2D } from '../../utils/layout3d';

export interface Scene3DProps {
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  items: LayoutItem[];
  selectedItemId: string | null;
  activeTool: 'select' | 'move' | 'rotate' | 'delete' | 'zoom';
  onSelect: (id: string) => void;
  onUpdate: (id: string, updates: Partial<LayoutItem>) => void;
  presentMode?: boolean;
}

export type CameraPresetKey = 'iso' | 'corner' | 'eye' | 'top' | 'front';

export function getCameraPreset(
  preset: CameraPresetKey,
  lengthFt: number,
  widthFt: number,
  heightFt: number
): { position: [number, number, number]; target: [number, number, number] } {
  const cx = lengthFt / 2;
  const cz = widthFt / 2;
  switch (preset) {
    case 'top':
      return {
        position: [cx, Math.max(lengthFt, widthFt) * 1.35, cz + 0.01],
        target: [cx, 0, cz],
      };
    case 'front':
      return {
        position: [cx, heightFt * 0.65, widthFt * 1.45],
        target: [cx, heightFt * 0.35, cz],
      };
    case 'eye':
      return {
        position: [lengthFt * 0.88, Math.min(5.2, heightFt * 0.58), widthFt * 0.88],
        target: [lengthFt * 0.3, Math.min(2.6, heightFt * 0.3), widthFt * 0.25],
      };
    case 'corner':
      return {
        position: [lengthFt * 1.18, heightFt * 0.85, widthFt * 1.18],
        target: [cx, heightFt * 0.28, cz],
      };
    case 'iso':
    default:
      return {
        position: [lengthFt * 1.15, heightFt * 1.08, widthFt * 1.32],
        target: [cx, 2, cz],
      };
  }
}

export interface StudioTextures {
  woodFloor: THREE.CanvasTexture;
  woodGrain: THREE.CanvasTexture;
  fabric: THREE.CanvasTexture;
}

function createWoodFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#C9B191';
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const tone = (row % 3) * 6 - 6;
    ctx.fillStyle = `rgb(${201 + tone}, ${177 + tone}, ${145 + tone})`;
    ctx.fillRect(0, y, 512, plankH - 2);

    // Subtle wood fibers
    ctx.strokeStyle = 'rgba(110, 82, 54, 0.10)';
    ctx.lineWidth = 1;
    for (let s = 0; s < 14; s++) {
      const sy = y + 4 + ((s * 4.3) % (plankH - 8));
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.bezierCurveTo(170, sy + ((s % 2) * 2 - 1), 340, sy - ((s % 2) * 2 - 1), 512, sy);
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(80, 58, 38, 0.28)';
    ctx.fillRect(0, y + plankH - 2, 512, 2);
    const staggerX = ((row * 173) % 420) + 46;
    ctx.fillRect(staggerX, y, 2, plankH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodGrainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#EFEFEF';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * 256;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(0,0,0,0.04)';
    ctx.lineWidth = (i % 2) + 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + 3, 170, y - 3, 256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFabricTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F2F2F2';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(0,0,0,0.05)';
  for (let x = 0; x < 128; x += 4) {
    ctx.fillRect(x, 0, 1, 128);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  for (let y = 0; y < 128; y += 4) {
    ctx.fillRect(0, y, 128, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function useStudioTextures(): StudioTextures {
  const textures = useMemo<StudioTextures>(
    () => ({
      woodFloor: createWoodFloorTexture(),
      woodGrain: createWoodGrainTexture(),
      fabric: createFabricTexture(),
    }),
    []
  );

  useEffect(() => {
    return () => {
      textures.woodFloor.dispose();
      textures.woodGrain.dispose();
      textures.fabric.dispose();
    };
  }, [textures]);

  return textures;
}

const materialColor = (item: LayoutItem) => {
  if (item.customizations?.colorHex) return item.customizations.colorHex;
  const cat = `${item.category || ''} ${item.name}`.toLowerCase();
  if (cat.includes('bed')) return '#7A5438';
  if (cat.includes('sofa')) return '#5B626A';
  if (cat.includes('wardrobe') || cat.includes('cabinet')) return '#5C4033';
  if (cat.includes('tv')) return '#4A372B';
  if (cat.includes('table') || cat.includes('desk')) return '#8B6542';
  if (cat.includes('rug')) return '#D6CEC2';
  return '#78655A';
};

function getFinishPbr(item: LayoutItem) {
  const finish = (item.customizations?.finishName || '').toLowerCase();
  if (finish.includes('gloss') || finish.includes('acrylic')) {
    return { roughness: 0.18, metalness: 0.08 };
  }
  if (finish.includes('matte') || finish.includes('pu')) {
    return { roughness: 0.76, metalness: 0.02 };
  }
  if (finish.includes('satin')) {
    return { roughness: 0.44, metalness: 0.05 };
  }
  return { roughness: 0.54, metalness: 0.05 };
}

function getHardwareColor(item: LayoutItem) {
  const hw = (item.customizations?.hardwareName || '').toLowerCase();
  if (hw.includes('push')) return null;
  if (hw.includes('gold') || hw.includes('brass')) return '#D4AF37';
  if (hw.includes('black')) return '#1E293B';
  return '#CBD5E1';
}

export function FurnitureMesh({
  item,
  height,
  invalid,
  selected,
  textures,
}: {
  item: LayoutItem;
  height: number;
  invalid: boolean;
  selected: boolean;
  textures: StudioTextures;
}) {
  const baseColor = invalid ? '#dc2626' : materialColor(item);
  const cat = `${item.category || ''} ${item.name}`.toLowerCase();
  const pbr = getFinishPbr(item);
  const emissive = selected ? '#2C4A3E' : '#000000';
  const emissiveIntensity = selected ? 0.18 : 0;
  const w = item.widthFt;
  const d = item.heightFt;
  const h = height;
  const halfH = h / 2;

  const woodMatProps = {
    color: baseColor,
    map: invalid ? null : textures.woodGrain,
    roughness: pbr.roughness,
    metalness: pbr.metalness,
    emissive,
    emissiveIntensity,
  };

  const fabricMatProps = {
    color: baseColor,
    map: invalid ? null : textures.fabric,
    roughness: 0.88,
    metalness: 0.01,
    emissive,
    emissiveIntensity,
  };

  if (cat.includes('bed')) {
    const legH = 0.25;
    const frameH = Math.max(0.42, h * 0.34);
    const mattressH = Math.max(0.48, h * 0.42);
    const headboardH = Math.max(3.2, h * 1.9);
    const pillowW = Math.min(1.9, w * 0.32);

    return (
      <group>
        {/* Bed legs */}
        {[
          [-w * 0.44, -d * 0.44],
          [w * 0.44, -d * 0.44],
          [-w * 0.44, d * 0.44],
          [w * 0.44, d * 0.44],
        ].map(([lx, lz], i) => (
          <mesh key={i} castShadow position={[lx, -halfH + legH / 2, lz]}>
            <boxGeometry args={[0.18, legH, 0.18]} />
            <meshStandardMaterial color="#3B2A1F" roughness={0.6} />
          </mesh>
        ))}
        {/* Timber bed frame */}
        <mesh castShadow receiveShadow position={[0, -halfH + legH + frameH / 2, 0]}>
          <boxGeometry args={[w, frameH, d]} />
          <meshStandardMaterial {...woodMatProps} />
        </mesh>
        {/* Mattress */}
        <mesh castShadow receiveShadow position={[0, -halfH + legH + frameH + mattressH / 2, 0.05]}>
          <boxGeometry args={[w * 0.93, mattressH, d * 0.9]} />
          <meshStandardMaterial color={invalid ? '#fca5a5' : '#F6F3EC'} map={textures.fabric} roughness={0.85} />
        </mesh>
        {/* Folded duvet / throw blanket */}
        <mesh castShadow receiveShadow position={[0, -halfH + legH + frameH + mattressH + 0.03, d * 0.18]}>
          <boxGeometry args={[w * 0.94, 0.12, d * 0.54]} />
          <meshStandardMaterial color={invalid ? '#ef4444' : '#D5CDC0'} map={textures.fabric} roughness={0.9} />
        </mesh>
        {/* Headboard */}
        <mesh castShadow receiveShadow position={[0, -halfH + headboardH / 2, -d / 2 + 0.14]}>
          <boxGeometry args={[w * 0.98, headboardH, 0.24]} />
          <meshStandardMaterial {...woodMatProps} />
        </mesh>
        {/* Twin pillows */}
        {[-w * 0.24, w * 0.24].map((px, i) => (
          <mesh
            key={i}
            castShadow
            position={[px, -halfH + legH + frameH + mattressH + 0.14, -d / 2 + 0.72]}
          >
            <boxGeometry args={[pillowW, 0.24, 0.95]} />
            <meshStandardMaterial color="#FFFFFF" map={textures.fabric} roughness={0.85} />
          </mesh>
        ))}
      </group>
    );
  }

  if (cat.includes('sofa')) {
    const legH = 0.24;
    const baseH = h * 0.24;
    const cushionH = h * 0.22;
    const armW = Math.min(0.65, w * 0.11);
    const seatW = w - armW * 2;
    const cushionCount = w >= 6 ? 3 : 2;
    const cW = seatW / cushionCount - 0.04;

    return (
      <group>
        {/* Legs */}
        {[
          [-w * 0.44, -d * 0.4],
          [w * 0.44, -d * 0.4],
          [-w * 0.44, d * 0.36],
          [w * 0.44, d * 0.36],
        ].map(([lx, lz], i) => (
          <mesh key={i} castShadow position={[lx, -halfH + legH / 2, lz]}>
            <cylinderGeometry args={[0.07, 0.05, legH, 10]} />
            <meshStandardMaterial color="#3A2920" roughness={0.5} />
          </mesh>
        ))}
        {/* Frame base */}
        <mesh castShadow receiveShadow position={[0, -halfH + legH + baseH / 2, 0.05]}>
          <boxGeometry args={[w, baseH, d * 0.9]} />
          <meshStandardMaterial {...fabricMatProps} />
        </mesh>
        {/* Individual seat cushions */}
        {Array.from({ length: cushionCount }).map((_, i) => {
          const cx = -seatW / 2 + (seatW / cushionCount) * (i + 0.5);
          return (
            <mesh
              key={`seat-${i}`}
              castShadow
              receiveShadow
              position={[cx, -halfH + legH + baseH + cushionH / 2, 0.12]}
            >
              <boxGeometry args={[cW, cushionH, d * 0.72]} />
              <meshStandardMaterial {...fabricMatProps} />
            </mesh>
          );
        })}
        {/* Backrest + back cushions */}
        <mesh castShadow receiveShadow position={[0, -halfH + legH + h * 0.42, -d * 0.36]}>
          <boxGeometry args={[w, h * 0.74, d * 0.22]} />
          <meshStandardMaterial {...fabricMatProps} />
        </mesh>
        {/* Armrests */}
        {[-w / 2 + armW / 2, w / 2 - armW / 2].map((ax, i) => (
          <mesh key={`arm-${i}`} castShadow receiveShadow position={[ax, -halfH + legH + h * 0.32, 0.04]}>
            <boxGeometry args={[armW, h * 0.56, d * 0.88]} />
            <meshStandardMaterial {...fabricMatProps} />
          </mesh>
        ))}
        {/* Throw pillows */}
        {[-seatW * 0.35, seatW * 0.35].map((px, i) => (
          <mesh
            key={`pillow-${i}`}
            castShadow
            position={[px, -halfH + legH + baseH + cushionH + 0.22, -d * 0.14]}
            rotation={[0.25, i === 0 ? 0.22 : -0.22, 0]}
          >
            <boxGeometry args={[0.75, 0.65, 0.22]} />
            <meshStandardMaterial color="#D8CFC2" map={textures.fabric} roughness={0.85} />
          </mesh>
        ))}
      </group>
    );
  }

  if (cat.includes('wardrobe') || cat.includes('cabinet')) {
    const plinthH = 0.24;
    const bodyH = Math.max(0.6, h - plinthH);
    const doorCount = w >= 5 ? 3 : 2;
    const doorW = (w - 0.14) / doorCount;
    const hwColor = getHardwareColor(item);

    return (
      <group>
        {/* Plinth base */}
        <mesh castShadow receiveShadow position={[0, -halfH + plinthH / 2, -0.04]}>
          <boxGeometry args={[w * 0.96, plinthH, d * 0.92]} />
          <meshStandardMaterial color="#2D231D" roughness={0.7} />
        </mesh>
        {/* Main cabinet carcass */}
        <mesh castShadow receiveShadow position={[0, -halfH + plinthH + bodyH / 2, -0.03]}>
          <boxGeometry args={[w, bodyH, d * 0.94]} />
          <meshStandardMaterial {...woodMatProps} />
        </mesh>
        {/* Door leaves + handles */}
        {Array.from({ length: doorCount }).map((_, i) => {
          const dx = -((w - 0.14) / 2) + doorW * (i + 0.5);
          const handleX = i % 2 === 0 ? dx + doorW * 0.34 : dx - doorW * 0.34;
          return (
            <group key={`door-${i}`}>
              <mesh castShadow receiveShadow position={[dx, -halfH + plinthH + bodyH / 2, d / 2 - 0.04]}>
                <boxGeometry args={[doorW - 0.04, bodyH - 0.12, 0.06]} />
                <meshStandardMaterial {...woodMatProps} />
              </mesh>
              {hwColor && (
                <mesh position={[handleX, -halfH + plinthH + bodyH * 0.52, d / 2 + 0.02]}>
                  <boxGeometry args={[0.05, Math.min(1.1, bodyH * 0.18), 0.05]} />
                  <meshStandardMaterial color={hwColor} metalness={0.8} roughness={0.25} />
                </mesh>
              )}
            </group>
          );
        })}
      </group>
    );
  }

  if (cat.includes('door')) {
    const frameT = 0.16;
    const doorDepth = Math.max(0.18, d);
    return (
      <group>
        {/* Top & side casing frame */}
        <mesh castShadow position={[0, halfH - frameT / 2, 0]}>
          <boxGeometry args={[w, frameT, doorDepth + 0.08]} />
          <meshStandardMaterial color="#4A392E" roughness={0.65} />
        </mesh>
        <mesh castShadow position={[-w / 2 + frameT / 2, 0, 0]}>
          <boxGeometry args={[frameT, h, doorDepth + 0.08]} />
          <meshStandardMaterial color="#4A392E" roughness={0.65} />
        </mesh>
        <mesh castShadow position={[w / 2 - frameT / 2, 0, 0]}>
          <boxGeometry args={[frameT, h, doorDepth + 0.08]} />
          <meshStandardMaterial color="#4A392E" roughness={0.65} />
        </mesh>
        {/* Door slab */}
        <mesh castShadow receiveShadow position={[0, -frameT / 4, 0]}>
          <boxGeometry args={[w - frameT * 2, h - frameT, doorDepth * 0.55]} />
          <meshStandardMaterial color={invalid ? '#dc2626' : '#7C5D46'} map={textures.woodGrain} roughness={0.55} />
        </mesh>
        {/* Lever handle */}
        <mesh position={[w * 0.34, -h * 0.05, doorDepth * 0.38]}>
          <boxGeometry args={[0.26, 0.06, 0.12]} />
          <meshStandardMaterial color="#D4AF37" metalness={0.85} roughness={0.25} />
        </mesh>
      </group>
    );
  }

  if (cat.includes('window')) {
    const winH = Math.min(h, 4.2);
    const frameD = Math.max(0.2, d);
    return (
      <group position={[0, Math.max(0, 1.8 - halfH + winH / 2), 0]}>
        {/* Outer frame */}
        <mesh castShadow position={[0, winH / 2 - 0.08, 0]}>
          <boxGeometry args={[w, 0.16, frameD]} />
          <meshStandardMaterial color="#F1F5F9" roughness={0.4} />
        </mesh>
        <mesh castShadow position={[0, -winH / 2 + 0.08, 0]}>
          <boxGeometry args={[w + 0.16, 0.16, frameD + 0.18]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.45} />
        </mesh>
        <mesh castShadow position={[-w / 2 + 0.08, 0, 0]}>
          <boxGeometry args={[0.16, winH, frameD]} />
          <meshStandardMaterial color="#F1F5F9" roughness={0.4} />
        </mesh>
        <mesh castShadow position={[w / 2 - 0.08, 0, 0]}>
          <boxGeometry args={[0.16, winH, frameD]} />
          <meshStandardMaterial color="#F1F5F9" roughness={0.4} />
        </mesh>
        {/* Center mullion */}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[0.09, winH - 0.2, frameD * 0.7]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.4} />
        </mesh>
        {/* Glass pane */}
        <mesh>
          <boxGeometry args={[w - 0.22, winH - 0.22, 0.04]} />
          <meshStandardMaterial color="#BAE6FD" transparent opacity={0.42} roughness={0.08} metalness={0.18} />
        </mesh>
      </group>
    );
  }

  if (cat.includes('tv')) {
    const legH = 0.28;
    const cabinetH = Math.max(0.8, h - legH);
    return (
      <group>
        {/* Console legs */}
        {[
          [-w * 0.44, -d * 0.36],
          [w * 0.44, -d * 0.36],
          [-w * 0.44, d * 0.36],
          [w * 0.44, d * 0.36],
        ].map(([lx, lz], i) => (
          <mesh key={i} castShadow position={[lx, -halfH + legH / 2, lz]}>
            <boxGeometry args={[0.12, legH, 0.12]} />
            <meshStandardMaterial color="#1E293B" metalness={0.4} roughness={0.4} />
          </mesh>
        ))}
        {/* Credenza body */}
        <mesh castShadow receiveShadow position={[0, -halfH + legH + cabinetH / 2, 0]}>
          <boxGeometry args={[w, cabinetH, d]} />
          <meshStandardMaterial {...woodMatProps} />
        </mesh>
        {/* Center open shelf recess */}
        <mesh position={[0, -halfH + legH + cabinetH * 0.52, d / 2 - 0.02]}>
          <boxGeometry args={[w * 0.4, cabinetH * 0.45, 0.06]} />
          <meshStandardMaterial color="#1E293B" roughness={0.7} />
        </mesh>
        {/* Flat-screen TV panel mounted above console */}
        <mesh castShadow position={[0, halfH + 0.16, -d * 0.1]}>
          <boxGeometry args={[0.25, 0.32, 0.1]} />
          <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.3} />
        </mesh>
        <mesh castShadow position={[0, halfH + 1.25, -d * 0.06]}>
          <boxGeometry args={[Math.min(w * 0.72, 4.4), 2.1, 0.08]} />
          <meshStandardMaterial color="#0F172A" roughness={0.2} metalness={0.35} />
        </mesh>
      </group>
    );
  }

  if (cat.includes('table') || cat.includes('desk')) {
    const topT = Math.min(0.18, Math.max(0.1, h * 0.1));
    const legH = Math.max(0.3, h - topT);
    const legOffsetX = Math.max(0.15, w / 2 - 0.16);
    const legOffsetZ = Math.max(0.15, d / 2 - 0.16);
    return (
      <group>
        <mesh castShadow receiveShadow position={[0, halfH - topT / 2, 0]}>
          <boxGeometry args={[w, topT, d]} />
          <meshStandardMaterial {...woodMatProps} />
        </mesh>
        {[
          [-legOffsetX, -legOffsetZ],
          [legOffsetX, -legOffsetZ],
          [-legOffsetX, legOffsetZ],
          [legOffsetX, legOffsetZ],
        ].map(([lx, lz], i) => (
          <mesh key={i} castShadow position={[lx, -halfH + legH / 2, lz]}>
            <boxGeometry args={[0.13, legH, 0.13]} />
            <meshStandardMaterial color="#3B2A1F" roughness={0.55} />
          </mesh>
        ))}
      </group>
    );
  }

  if (cat.includes('plant')) {
    const potH = h * 0.36;
    const potR = Math.min(w, d) * 0.34;
    return (
      <group>
        <mesh castShadow receiveShadow position={[0, -halfH + potH / 2, 0]}>
          <cylinderGeometry args={[potR, potR * 0.75, potH, 16]} />
          <meshStandardMaterial color="#C87D55" roughness={0.75} />
        </mesh>
        <mesh castShadow position={[0, -halfH + potH + h * 0.25, 0]}>
          <dodecahedronGeometry args={[potR * 1.15, 1]} />
          <meshStandardMaterial color={invalid ? '#dc2626' : '#3E6B48'} roughness={0.85} />
        </mesh>
        <mesh castShadow position={[potR * 0.35, -halfH + potH + h * 0.42, -potR * 0.2]}>
          <dodecahedronGeometry args={[potR * 0.85, 1]} />
          <meshStandardMaterial color={invalid ? '#dc2626' : '#4E8259'} roughness={0.85} />
        </mesh>
      </group>
    );
  }

  if (cat.includes('rug')) {
    const rugH = Math.max(0.04, Math.min(h, 0.08));
    return (
      <group position={[0, -halfH + rugH / 2, 0]}>
        <mesh receiveShadow>
          <boxGeometry args={[w, rugH, d]} />
          <meshStandardMaterial {...fabricMatProps} />
        </mesh>
        <mesh position={[0, rugH * 0.15, 0]} receiveShadow>
          <boxGeometry args={[w * 0.86, rugH, d * 0.84]} />
          <meshStandardMaterial color={invalid ? '#ef4444' : '#EBE4D8'} map={textures.fabric} roughness={0.95} />
        </mesh>
      </group>
    );
  }

  if (cat.includes('lamp')) {
    const baseR = Math.min(w, d) * 0.38;
    const shadeH = h * 0.24;
    return (
      <group>
        <mesh castShadow position={[0, -halfH + 0.06, 0]}>
          <cylinderGeometry args={[baseR, baseR, 0.12, 18]} />
          <meshStandardMaterial color="#27272A" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh castShadow position={[0, -0.05, 0]}>
          <cylinderGeometry args={[0.04, 0.04, h * 0.78, 12]} />
          <meshStandardMaterial color="#D4AF37" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh castShadow position={[0, halfH - shadeH / 2, 0]}>
          <cylinderGeometry args={[baseR * 0.9, baseR * 1.25, shadeH, 20]} />
          <meshStandardMaterial
            color="#FBF7EE"
            emissive="#FDE68A"
            emissiveIntensity={0.35}
            roughness={0.85}
          />
        </mesh>
      </group>
    );
  }

  return (
    <mesh castShadow receiveShadow>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial {...woodMatProps} />
    </mesh>
  );
}

function Furniture({
  item,
  selected,
  invalid,
  room,
  textures,
  onSelect,
  onUpdate,
  setOrbitDragging,
}: {
  item: LayoutItem;
  selected: boolean;
  invalid: boolean;
  room: Scene3DProps;
  textures: StudioTextures;
  onSelect: (id: string) => void;
  onUpdate: Scene3DProps['onUpdate'];
  setOrbitDragging: (v: boolean) => void;
}) {
  const group = useRef<Group>(null!);
  const [pointerDrag, setPointerDrag] = useState(false);
  const height = item.verticalHeightFt || 2.5;
  const position = layout2DTo3D(item);
  const commit = (worldX: number, worldZ: number) => {
    const next = layout3DTo2D(worldX, worldZ, item);
    onUpdate(item.id, clampAndSnap(item, next.x, next.y, room.lengthFt, room.widthFt));
  };
  const select = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(item.id);
  };
  const moveOnFloor = (e: ThreeEvent<PointerEvent>) => {
    if (pointerDrag) {
      e.stopPropagation();
      commit(e.point.x, e.point.z);
    }
  };

  const content = (
    <group
      ref={group}
      position={[position.x, position.y, position.z]}
      rotation={[0, (-item.rotation * Math.PI) / 180, 0]}
      onClick={select}
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelect(item.id);
        setPointerDrag(true);
        setOrbitDragging(true);
      }}
      onPointerMove={moveOnFloor}
      onPointerUp={(e) => {
        e.stopPropagation();
        setPointerDrag(false);
        setOrbitDragging(false);
      }}
    >
      <FurnitureMesh item={item} height={height} invalid={invalid} selected={selected} textures={textures} />
      {selected && (
        <mesh>
          <boxGeometry args={[item.widthFt + 0.12, height + 0.12, item.heightFt + 0.12]} />
          <meshBasicMaterial color={invalid ? '#ef4444' : '#5B4FE0'} wireframe />
        </mesh>
      )}
    </group>
  );

  return selected && room.activeTool !== 'delete' && !room.presentMode ? (
    <TransformControls
      mode={room.activeTool === 'rotate' ? 'rotate' : 'translate'}
      object={group}
      showY={false}
      onMouseDown={() => setOrbitDragging(true)}
      onMouseUp={() => {
        setOrbitDragging(false);
        if (group.current) {
          if (room.activeTool === 'rotate') onUpdate(item.id, { rotation: (-group.current.rotation.y * 180) / Math.PI });
          else commit(group.current.position.x, group.current.position.z);
        }
      }}
      onObjectChange={() => {
        if (group.current) group.current.position.y = height / 2;
      }}
    >
      {content}
    </TransformControls>
  ) : (
    content
  );
}

export function RoomShell({
  lengthFt,
  widthFt,
  heightFt,
  textures,
  enclosed = false,
  showCeiling = false,
  lightingMood = 'daylight',
}: {
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  textures: StudioTextures;
  enclosed?: boolean;
  /** A ceiling slab hides the interior from every elevated camera, so it is opt-in. */
  showCeiling?: boolean;
  lightingMood?: 'daylight' | 'evening' | 'studio';
}) {
  const wallT = 0.35;
  const skirtH = 0.32;
  const wallColor = lightingMood === 'evening' ? '#E4DDD3' : '#EFECE6';
  const skirtColor = '#D6CFC4';

  return (
    <group>
      {/* Timber plank floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[lengthFt / 2, 0, widthFt / 2]} receiveShadow>
        <planeGeometry args={[lengthFt, widthFt]} />
        <meshStandardMaterial map={textures.woodFloor} roughness={0.72} metalness={0.04} />
      </mesh>

      {/* Floor slab thickness */}
      <mesh position={[lengthFt / 2, -0.15, widthFt / 2]} receiveShadow>
        <boxGeometry args={[lengthFt + wallT * 2, 0.3, widthFt + wallT * 2]} />
        <meshStandardMaterial color="#3B3632" roughness={0.9} />
      </mesh>

      {/* Back wall (z = -wallT/2) */}
      <mesh position={[lengthFt / 2, heightFt / 2, -wallT / 2]} receiveShadow castShadow>
        <boxGeometry args={[lengthFt + wallT * 2, heightFt, wallT]} />
        <meshStandardMaterial color={wallColor} roughness={0.92} />
      </mesh>
      {/* Back baseboard */}
      <mesh position={[lengthFt / 2, skirtH / 2, 0.025]} receiveShadow>
        <boxGeometry args={[lengthFt, skirtH, 0.05]} />
        <meshStandardMaterial color={skirtColor} roughness={0.65} />
      </mesh>

      {/* Left wall (x = -wallT/2) */}
      <mesh position={[-wallT / 2, heightFt / 2, widthFt / 2]} receiveShadow castShadow>
        <boxGeometry args={[wallT, heightFt, widthFt]} />
        <meshStandardMaterial color={wallColor} roughness={0.92} />
      </mesh>
      {/* Left baseboard */}
      <mesh position={[0.025, skirtH / 2, widthFt / 2]} receiveShadow>
        <boxGeometry args={[0.05, skirtH, widthFt]} />
        <meshStandardMaterial color={skirtColor} roughness={0.65} />
      </mesh>

      {enclosed ? (
        <>
          {/* Right wall */}
          <mesh position={[lengthFt + wallT / 2, heightFt / 2, widthFt / 2]} receiveShadow castShadow>
            <boxGeometry args={[wallT, heightFt, widthFt]} />
            <meshStandardMaterial color={wallColor} roughness={0.92} />
          </mesh>
          <mesh position={[lengthFt - 0.025, skirtH / 2, widthFt / 2]} receiveShadow>
            <boxGeometry args={[0.05, skirtH, widthFt]} />
            <meshStandardMaterial color={skirtColor} roughness={0.65} />
          </mesh>

          {/* Front cutaway wall (half height so camera never clips outside) */}
          <mesh position={[lengthFt / 2, heightFt * 0.16, widthFt + wallT / 2]} receiveShadow>
            <boxGeometry args={[lengthFt + wallT * 2, heightFt * 0.32, wallT]} />
            <meshStandardMaterial color={wallColor} roughness={0.92} />
          </mesh>

          {showCeiling && (<>
          {/* Architectural ceiling slab + recessed cove strip */}
          <mesh position={[lengthFt / 2, heightFt + 0.12, widthFt / 2]} receiveShadow>
            <boxGeometry args={[lengthFt + wallT * 2, 0.24, widthFt + wallT * 2]} />
            <meshStandardMaterial color="#F8FAFC" roughness={0.85} />
          </mesh>
          <mesh position={[lengthFt / 2, heightFt - 0.02, widthFt / 2]}>
            <boxGeometry args={[lengthFt * 0.5, 0.05, widthFt * 0.5]} />
            <meshStandardMaterial
              color="#FFFBEB"
              emissive={lightingMood === 'evening' ? '#FCD34D' : '#FEF3C7'}
              emissiveIntensity={lightingMood === 'evening' ? 1.2 : 0.7}
            />
          </mesh>
          </>)}
        </>
      ) : (
        <>
          {/* Low architectural plinth border on open sides for spatial framing */}
          <mesh position={[lengthFt + 0.06, 0.16, widthFt / 2]} receiveShadow>
            <boxGeometry args={[0.12, 0.32, widthFt]} />
            <meshStandardMaterial color={skirtColor} roughness={0.75} />
          </mesh>
          <mesh position={[lengthFt / 2, 0.16, widthFt + 0.06]} receiveShadow>
            <boxGeometry args={[lengthFt + 0.12, 0.32, 0.12]} />
            <meshStandardMaterial color={skirtColor} roughness={0.75} />
          </mesh>
        </>
      )}
    </group>
  );
}

export function StudioLighting({
  lengthFt,
  widthFt,
  heightFt,
  lightingMood = 'daylight',
}: {
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  lightingMood?: 'daylight' | 'evening' | 'studio';
}) {
  const span = Math.max(lengthFt, widthFt) * 1.1;
  const isEvening = lightingMood === 'evening';
  const isStudio = lightingMood === 'studio';

  return (
    <>
      <ambientLight intensity={isEvening ? 0.28 : 0.42} />
      <hemisphereLight
        args={[isEvening ? '#FDE68A' : '#F8FAFC', '#B5A48B', isEvening ? 0.4 : 0.65]}
      />
      <directionalLight
        position={[lengthFt * 0.9, heightFt * 1.55, widthFt * 0.7]}
        intensity={isEvening ? 0.95 : isStudio ? 1.65 : 1.45}
        color={isEvening ? '#FDBA74' : '#FFFDF8'}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0005}
        shadow-camera-near={0.5}
        shadow-camera-far={span * 4}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-top={span}
        shadow-camera-bottom={-span}
      />
      <pointLight
        position={[lengthFt * 0.5, heightFt * 0.88, widthFt * 0.5]}
        intensity={isEvening ? 1.4 : 0.55}
        distance={span * 2.5}
        color={isEvening ? '#FDE68A' : '#FFF7ED'}
      />
      <directionalLight
        position={[-lengthFt * 0.5, heightFt * 0.8, widthFt * 1.2]}
        intensity={0.35}
        color="#DBEAFE"
      />
    </>
  );
}

function CameraController({
  preset,
  trigger,
  lengthFt,
  widthFt,
  heightFt,
  controlsRef,
}: {
  preset: CameraPresetKey;
  trigger: number;
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera } = useThree();

  useEffect(() => {
    if (trigger === 0) return;
    const next = getCameraPreset(preset, lengthFt, widthFt, heightFt);
    camera.position.set(...next.position);
    if (controlsRef.current) {
      controlsRef.current.target.set(...next.target);
      controlsRef.current.update();
    }
  }, [trigger, preset, lengthFt, widthFt, heightFt, camera, controlsRef]);

  return null;
}

export function Scene3D(props: Scene3DProps) {
  const [orbitDragging, setOrbitDragging] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetKey>('iso');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [enclosedWalls, setEnclosedWalls] = useState(false);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const textures = useStudioTextures();
  const invalid = collisionIds(props.items);
  const initialCam = getCameraPreset('iso', props.lengthFt, props.widthFt, props.heightFt);

  const selectPreset = (preset: CameraPresetKey) => {
    setCameraPreset(preset);
    setPresetTrigger((n) => n + 1);
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl bg-slate-950">
      <Canvas
        shadows={{ type: THREE.PCFShadowMap }}
        dpr={[1, 2]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
        camera={{ position: initialCam.position, fov: 45 }}
        onPointerMissed={() => props.onSelect('')}
      >
        <color attach="background" args={['#0F1629']} />
        <StudioLighting lengthFt={props.lengthFt} widthFt={props.widthFt} heightFt={props.heightFt} />
        <RoomShell
          lengthFt={props.lengthFt}
          widthFt={props.widthFt}
          heightFt={props.heightFt}
          textures={textures}
          enclosed={enclosedWalls}
        />
        {props.items.map((item) => (
          <Furniture
            key={item.id}
            item={item}
            selected={item.id === props.selectedItemId}
            invalid={invalid.has(item.id)}
            room={props}
            textures={textures}
            onSelect={props.onSelect}
            onUpdate={props.onUpdate}
            setOrbitDragging={setOrbitDragging}
          />
        ))}
        {!props.presentMode && (
          <Grid
            args={[props.lengthFt * 2, props.widthFt * 2]}
            position={[props.lengthFt / 2, 0.005, props.widthFt / 2]}
            cellSize={1}
            cellColor="#475569"
            sectionSize={5}
            sectionColor="#64748B"
          />
        )}
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enabled={!orbitDragging}
          enableDamping
          dampingFactor={0.08}
          minDistance={4}
          maxDistance={Math.max(props.lengthFt, props.widthFt) * 3}
          target={initialCam.target}
          maxPolarAngle={Math.PI / 2.04}
        />
        <CameraController
          preset={cameraPreset}
          trigger={presetTrigger}
          lengthFt={props.lengthFt}
          widthFt={props.widthFt}
          heightFt={props.heightFt}
          controlsRef={controlsRef}
        />
      </Canvas>
      {!props.presentMode && (
        <>
          <div className="absolute left-3 top-3 border border-white/15 bg-slate-900/80 backdrop-blur-sm px-3 py-1.5 rounded-lg text-[10px] font-medium text-slate-200 shadow-lg">
            Click to select · {props.activeTool === 'rotate' ? 'use ring to rotate' : 'drag to move'} · red = collision
          </div>
          <div className="absolute right-3 top-3 flex items-center gap-1 border border-white/15 bg-slate-900/80 backdrop-blur-sm p-1 rounded-lg shadow-lg">
            {(
              [
                { id: 'iso', label: 'Iso' },
                { id: 'corner', label: 'Corner' },
                { id: 'eye', label: 'Eye' },
                { id: 'top', label: 'Top' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  selectPreset(p.id);
                }}
                className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors ${
                  cameraPreset === p.id
                    ? 'bg-primary text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
            <div className="h-3.5 w-px bg-white/15 mx-0.5" />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEnclosedWalls((v) => !v);
              }}
              className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors ${
                enclosedWalls ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
              title="Toggle enclosed room walls & ceiling"
            >
              Walls
            </button>
          </div>
        </>
      )}
    </div>
  );
}
