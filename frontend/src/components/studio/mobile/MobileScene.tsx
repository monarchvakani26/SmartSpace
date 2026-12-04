import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { LayoutItem } from '../../../types';
import { layout2DTo3D } from '../../../utils/layout3d';
import { clampInsideRoom, normalizeDegrees } from '../../../utils/mobilePlacement';
import {
  FurnitureMesh,
  RoomShell,
  StudioLighting,
  StudioTextures,
  getCameraPreset,
  useStudioTextures,
} from '../Scene3D';

export type MobileViewMode = '3d' | '2d' | 'walk';
/** A live (uncommitted) change while a finger is down. Committed to the store once, when the gesture ends. */
export type PlacementPatch = { x: number; y: number; rotation?: number };

export interface MobileSceneProps {
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  /** Items with any in-progress gesture already merged in. */
  items: LayoutItem[];
  selectedItemId: string | null;
  invalidIds: Set<string>;
  viewMode: MobileViewMode;
  gyroActive: boolean;
  /** Cardboard-style split-screen stereo rendering (walk mode only). */
  vr?: boolean;
  /** Gaze-dwell progress 0..1 in VR, reported in 10% steps. */
  onGaze?: (progress: number) => void;
  /** True while a catalog item is waiting to be dropped on the floor. */
  placing: boolean;
  onSelect: (id: string | null) => void;
  onPreview: (id: string, patch: PlacementPatch) => void;
  onCommit: (id: string, patch: PlacementPatch) => void;
  onCancelPreview: () => void;
  /** Floor tap in plan feet (x along the length, y along the width), or null when the tap missed the floor. */
  onTapFloor: (point: { x: number; y: number } | null) => void;
}

type Live = Omit<MobileSceneProps, 'viewMode' | 'gyroActive' | 'vr'>;

const GREEN = '#22c55e';
const RED = '#ef4444';

function MobileFurniture({ item, selected, invalid, textures }: { item: LayoutItem; selected: boolean; invalid: boolean; textures: StudioTextures }) {
  const height = item.verticalHeightFt || 2.5;
  const position = layout2DTo3D(item);
  const flagged = selected || invalid;
  const color = invalid ? RED : GREEN;
  return (
    <group userData={{ itemId: item.id }} position={[position.x, position.y, position.z]} rotation={[0, (-item.rotation * Math.PI) / 180, 0]}>
      <FurnitureMesh item={item} height={height} invalid={invalid} selected={selected} textures={textures} />
      {flagged && (
        <>
          {/* Outline: green = valid placement, red = invalid */}
          <mesh>
            <boxGeometry args={[item.widthFt + 0.12, height + 0.12, item.heightFt + 0.12]} />
            <meshBasicMaterial color={color} wireframe />
          </mesh>
          {/* Floor footprint so the verdict is visible from above too */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -height / 2 + 0.03, 0]}>
            <planeGeometry args={[item.widthFt + 0.3, item.heightFt + 0.3]} />
            <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />
          </mesh>
        </>
      )}
    </group>
  );
}

/**
 * All touch handling lives here as native pointer events so we can use Three.js raycasting directly:
 *  - 1 finger on furniture: select + drag along the floor plane.
 *  - 1 finger on empty floor: orbit the camera (OrbitControls); a short tap reports a floor point.
 *  - 2 fingers: pinch = zoom, twist = rotate the selected furniture.
 * While furniture is being moved or twisted OrbitControls is disabled so the camera never fights the gesture.
 */
function TouchController({ itemsRoot, live }: { itemsRoot: MutableRefObject<THREE.Group | null>; live: MutableRefObject<Live> }) {
  const { camera, gl } = useThree();
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;

  useEffect(() => {
    const el = gl.domElement;
    const raycaster = new THREE.Raycaster();
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ndc = new THREE.Vector2();
    const pointers = new Map<number, { x: number; y: number }>();
    let tap: { x: number; y: number; t: number } | null = null;
    let drag: { id: string; offX: number; offY: number; last: PlacementPatch | null; selectedBefore: string | null } | null = null;
    let twist: { id: string | null; startAngle: number; startRot: number; lastDist: number; last: PlacementPatch | null } | null = null;

    const aim = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
    };
    /** Screen -> floor plane (y = 0) intersection, in world feet. World x/z are plan x/y. */
    const floorAt = (cx: number, cy: number) => {
      aim(cx, cy);
      return raycaster.ray.intersectPlane(floor, new THREE.Vector3());
    };
    const itemAt = (cx: number, cy: number): string | null => {
      const root = itemsRoot.current;
      if (!root) return null;
      aim(cx, cy);
      for (const hit of raycaster.intersectObject(root, true)) {
        let o: THREE.Object3D | null = hit.object;
        while (o && o !== root) {
          if (o.userData.itemId) return o.userData.itemId as string;
          o = o.parent;
        }
      }
      return null;
    };
    const setControls = (enabled: boolean) => { if (controls) controls.enabled = enabled; };
    const finger = () => [...pointers.values()];
    const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(b.x - a.x, b.y - a.y);
    const angle = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.y - a.y, b.x - a.x);

    const dolly = (scale: number) => {
      if (!controls) return;
      const offset = camera.position.clone().sub(controls.target);
      offset.setLength(THREE.MathUtils.clamp(offset.length() * scale, controls.minDistance, controls.maxDistance));
      camera.position.copy(controls.target).add(offset);
      controls.update();
    };

    const endDrag = (commit: boolean) => {
      if (!drag) return;
      if (commit && drag.last) live.current.onCommit(drag.id, drag.last);
      else live.current.onCancelPreview();
      drag = null;
    };

    const onDown = (e: PointerEvent) => {
      try { el.setPointerCapture(e.pointerId); } catch { /* not capturable; events still arrive */ }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const { items, selectedItemId, placing, onSelect } = live.current;
      if (pointers.size === 1) {
        const id = placing ? null : itemAt(e.clientX, e.clientY);
        const item = id ? items.find((i) => i.id === id) : undefined;
        const point = item ? floorAt(e.clientX, e.clientY) : null;
        if (item && point) {
          onSelect(item.id);
          drag = { id: item.id, offX: item.x + item.widthFt / 2 - point.x, offY: item.y + item.heightFt / 2 - point.z, last: null, selectedBefore: selectedItemId };
          setControls(false);
          tap = null;
        } else {
          tap = { x: e.clientX, y: e.clientY, t: performance.now() };
        }
      } else if (pointers.size === 2) {
        // A second finger means pinch/twist, not "select what the first finger touched": keep the earlier selection.
        const keepId = drag ? drag.selectedBefore : selectedItemId;
        if (drag && drag.selectedBefore !== drag.id) onSelect(drag.selectedBefore);
        endDrag(true);
        tap = null;
        setControls(false);
        const [a, b] = finger();
        const selected = items.find((i) => i.id === keepId);
        twist = { id: selected?.id ?? null, startAngle: angle(a, b), startRot: selected?.rotation ?? 0, lastDist: distance(a, b), last: null };
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
      const { items, lengthFt, widthFt, onPreview } = live.current;
      if (drag && pointers.size === 1) {
        const item = items.find((i) => i.id === drag!.id);
        const point = floorAt(e.clientX, e.clientY);
        if (!item || !point) return;
        const pos = clampInsideRoom(item, point.x + drag.offX - item.widthFt / 2, point.z + drag.offY - item.heightFt / 2, lengthFt, widthFt);
        drag.last = pos;
        onPreview(item.id, pos);
      } else if (twist && pointers.size === 2) {
        const [a, b] = finger();
        const d = distance(a, b);
        if (d > 0 && twist.lastDist > 0) dolly(twist.lastDist / d);
        twist.lastDist = d;
        const item = twist.id ? items.find((i) => i.id === twist!.id) : undefined;
        if (item) {
          let delta = ((angle(a, b) - twist.startAngle) * 180) / Math.PI;
          delta = ((((delta + 180) % 360) + 360) % 360) - 180;
          // Item rotation is clockwise-positive when seen from above, matching a clockwise finger twist on screen.
          const rotation = normalizeDegrees(Math.round((twist.startRot + delta) / 5) * 5);
          const pos = clampInsideRoom({ ...item, rotation }, item.x, item.y, lengthFt, widthFt);
          twist.last = { ...pos, rotation };
          onPreview(item.id, twist.last);
        }
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      const cancelled = e.type === 'pointercancel';
      if (tap && pointers.size === 0 && !cancelled && performance.now() - tap.t < 600) {
        const point = floorAt(e.clientX, e.clientY);
        live.current.onTapFloor(point ? { x: point.x, y: point.z } : null);
      }
      if (pointers.size === 0) tap = null;
      if (drag) endDrag(!cancelled);
      if (twist && pointers.size < 2) {
        if (twist.last && !cancelled) live.current.onCommit(twist.id!, twist.last);
        else live.current.onCancelPreview();
        twist = null;
      }
      if (pointers.size === 0) setControls(true);
    };

    // Capture phase so we can disable OrbitControls *before* it sees a pointerdown that lands on furniture.
    el.addEventListener('pointerdown', onDown, { capture: true });
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown, { capture: true });
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      setControls(true);
    };
  }, [camera, gl, controls, itemsRoot, live]);

  return null;
}

/** Frames the room for portrait phones, and re-frames when switching between 3D and 2D (top-down). */
function CameraRig({ lengthFt, widthFt, heightFt, viewMode }: { lengthFt: number; widthFt: number; heightFt: number; viewMode: MobileViewMode }) {
  const { camera, size } = useThree();
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const portrait = size.width < size.height;

  useEffect(() => {
    if (!controls || viewMode === 'walk') return;
    const preset = getCameraPreset(viewMode === '2d' ? 'top' : 'iso', lengthFt, widthFt, heightFt);
    const target = new THREE.Vector3(...preset.target);
    // A tall, narrow screen needs the camera further back to fit the room's length.
    const k = portrait ? 2.1 : 1.1;
    const offset = new THREE.Vector3(...preset.position).sub(target).multiplyScalar(k);
    camera.position.copy(target).add(offset);
    controls.target.copy(target);
    controls.update();
  }, [viewMode, lengthFt, widthFt, heightFt, portrait, camera, controls]);

  return null;
}

/** Optional gyroscope look-around: tilting the phone orbits the camera. Touch camera control keeps working. */
function GyroRig({ active }: { active: boolean }) {
  const { camera } = useThree();
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;

  useEffect(() => {
    if (!active || !controls) return;
    let base: { alpha: number; beta: number; theta: number; phi: number } | null = null;
    const spherical = new THREE.Spherical();
    const offset = new THREE.Vector3();
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null) return;
      if (!base) {
        spherical.setFromVector3(offset.copy(camera.position).sub(controls.target));
        base = { alpha: e.alpha, beta: e.beta, theta: spherical.theta, phi: spherical.phi };
        return;
      }
      const dAlpha = ((((e.alpha - base.alpha + 540) % 360) + 360) % 360) - 180;
      spherical.radius = camera.position.distanceTo(controls.target);
      spherical.theta = base.theta - THREE.MathUtils.degToRad(dAlpha);
      spherical.phi = THREE.MathUtils.clamp(base.phi + THREE.MathUtils.degToRad(e.beta - base.beta) * 0.8, 0.15, Math.PI / 2.04);
      camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
      controls.update();
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [active, camera, controls]);

  return null;
}

const EYE_FT = 5.5;
const WALK_FOV = 75;
const IPD_FT = 0.21;

/**
 * First-person "walk-in" camera: eye height inside the room, look around by dragging or by the gyroscope,
 * tap the floor to teleport, tap furniture to select it. In VR, gaze-dwell replaces tapping.
 */
function WalkRig({ lengthFt, widthFt, heightFt, gyroActive, vr, itemsRoot, live }: {
  lengthFt: number; widthFt: number; heightFt: number; gyroActive: boolean; vr: boolean;
  itemsRoot: MutableRefObject<THREE.Group | null>; live: MutableRefObject<Live>;
}) {
  const { camera, gl } = useThree();
  const eye = Math.min(EYE_FT, heightFt * 0.8);
  const state = useRef({ x: lengthFt * 0.85, z: widthFt * 0.85, yaw: Math.PI / 4, pitch: 0, device: null as THREE.Quaternion | null, yawOffset: 0 });
  const gaze = useRef<{ key: string | null; since: number; fired: boolean; last: number; point: THREE.Vector3 | null }>({ key: null, since: 0, fired: false, last: -1, point: null });

  // Wider field of view while inside; restore on exit.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const prev = cam.fov;
    cam.fov = WALK_FOV;
    cam.updateProjectionMatrix();
    camera.rotation.order = 'YXZ';
    const s = state.current;
    s.x = lengthFt * 0.85; s.z = widthFt * 0.85;
    s.yaw = Math.atan2(-(lengthFt / 2 - s.x), -(widthFt / 2 - s.z)); s.pitch = 0;
    return () => { cam.fov = prev; cam.updateProjectionMatrix(); camera.rotation.order = 'XYZ'; };
  }, [camera, lengthFt, widthFt]);

  // Gyro: full device orientation -> camera quaternion (handles portrait and landscape).
  useEffect(() => {
    state.current.device = null;
    if (!gyroActive) return;
    const zee = new THREE.Vector3(0, 0, 1);
    const euler = new THREE.Euler();
    const q0 = new THREE.Quaternion();
    const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return;
      const orient = THREE.MathUtils.degToRad(window.screen.orientation?.angle ?? 0);
      const q = new THREE.Quaternion();
      euler.set(THREE.MathUtils.degToRad(e.beta), THREE.MathUtils.degToRad(e.alpha), -THREE.MathUtils.degToRad(e.gamma), 'YXZ');
      q.setFromEuler(euler).multiply(q1).multiply(q0.setFromAxisAngle(zee, -orient));
      const s = state.current;
      if (!s.device) {
        // Calibrate so the view starts facing where it already faces; later drags add to this offset.
        const yaw = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
        s.yawOffset = s.yaw - yaw;
      }
      s.device = q;
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => { window.removeEventListener('deviceorientation', onOrientation); state.current.device = null; };
  }, [gyroActive]);

  // Touch: drag to look, tap to teleport / select.
  useEffect(() => {
    if (vr) return;
    const el = gl.domElement;
    const raycaster = new THREE.Raycaster();
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ndc = new THREE.Vector2();
    let down: { x: number; y: number; px: number; py: number; t: number; moved: boolean; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (down) return;
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      down = { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, t: performance.now(), moved: false, id: e.pointerId };
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) down.moved = true;
      const s = state.current;
      if (gyroActive && s.device) s.yawOffset += (e.clientX - down.px) * 0.005;
      else {
        s.yaw += (e.clientX - down.px) * 0.005;
        s.pitch = THREE.MathUtils.clamp(s.pitch + (e.clientY - down.py) * 0.005, -1.3, 1.3);
      }
      down.px = e.clientX; down.py = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const d = down; down = null;
      if (e.type === 'pointercancel' || d.moved || performance.now() - d.t > 600) return;
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const { onSelect, onTapFloor, placing, lengthFt: L, widthFt: W } = live.current;
      const root = itemsRoot.current;
      if (root && !placing) {
        for (const hit of raycaster.intersectObject(root, true)) {
          let o: THREE.Object3D | null = hit.object;
          while (o && o !== root) {
            if (o.userData.itemId) { onSelect(o.userData.itemId as string); return; }
            o = o.parent;
          }
        }
      }
      const p = raycaster.ray.intersectPlane(floor, new THREE.Vector3());
      if (placing) { onTapFloor(p ? { x: p.x, y: p.z } : null); return; }
      onSelect(null);
      if (p && p.x > 0.8 && p.x < L - 0.8 && p.z > 0.8 && p.z < W - 0.8) { state.current.x = p.x; state.current.z = p.z; }
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
  }, [gl, camera, vr, gyroActive, itemsRoot, live]);

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const floorPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const yawQ = useMemo(() => new THREE.Quaternion(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const centre = useMemo(() => new THREE.Vector2(0, 0), []);

  useFrame(() => {
    const s = state.current;
    camera.position.set(s.x, eye, s.z);
    if (gyroActive && s.device) {
      yawQ.setFromAxisAngle(up, s.yawOffset);
      camera.quaternion.copy(yawQ).multiply(s.device);
    } else {
      camera.rotation.set(s.pitch, s.yaw, 0);
    }

    if (!vr) return;
    // Gaze dwell: look at furniture 1.5 s to select it, at the floor 2 s to walk there.
    const g = gaze.current;
    camera.updateMatrixWorld();
    raycaster.setFromCamera(centre, camera);
    let key: string | null = null;
    let point: THREE.Vector3 | null = null;
    const root = itemsRoot.current;
    if (root) {
      for (const hit of raycaster.intersectObject(root, true)) {
        let o: THREE.Object3D | null = hit.object;
        while (o && o !== root) {
          if (o.userData.itemId) { key = `item:${o.userData.itemId as string}`; break; }
          o = o.parent;
        }
        if (key) break;
      }
    }
    if (!key) {
      const p = raycaster.ray.intersectPlane(floorPlane, new THREE.Vector3());
      const { lengthFt: L, widthFt: W } = live.current;
      if (p && p.x > 0.8 && p.x < L - 0.8 && p.z > 0.8 && p.z < W - 0.8 && Math.hypot(p.x - s.x, p.z - s.z) > 3) { key = 'floor'; point = p; }
    }
    const now = performance.now();
    if (key !== g.key) { g.key = key; g.since = now; g.fired = false; }
    g.point = point;
    let progress = 0;
    if (key && !g.fired) {
      const need = key === 'floor' ? 2000 : 1500;
      progress = Math.min(1, (now - g.since) / need);
      if (progress >= 1) {
        g.fired = true;
        if (key === 'floor' && g.point) { s.x = g.point.x; s.z = g.point.z; }
        else if (key.startsWith('item:')) live.current.onSelect(key.slice(5));
        if (navigator.vibrate) navigator.vibrate(30);
      }
    }
    const step = Math.round(progress * 10) / 10;
    if (step !== g.last) { g.last = step; live.current.onGaze?.(step); }
  });

  return null;
}

/** Renders the scene twice, side by side, for a Cardboard-style headset. Taking over the frame loop disables R3F's own render. */
function StereoRenderer() {
  const right = useMemo(() => new THREE.Vector3(), []);
  const base = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ gl, scene, camera, size }) => {
    const cam = camera as THREE.PerspectiveCamera;
    const w = size.width, h = size.height;
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    base.copy(camera.position);
    gl.autoClear = false;
    gl.setScissorTest(true);
    gl.clear();
    cam.aspect = w / 2 / h;
    cam.updateProjectionMatrix();
    for (const eyeSign of [-1, 1]) {
      const x = eyeSign < 0 ? 0 : w / 2;
      camera.position.copy(base).addScaledVector(right, (eyeSign * IPD_FT) / 2);
      camera.updateMatrixWorld();
      gl.setViewport(x, 0, w / 2, h);
      gl.setScissor(x, 0, w / 2, h);
      gl.render(scene, camera);
    }
    camera.position.copy(base);
    camera.updateMatrixWorld();
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    gl.setScissorTest(false);
    gl.setViewport(0, 0, w, h);
    gl.autoClear = true;
  }, 1);
  return null;
}

export function MobileScene(props: MobileSceneProps) {
  const { lengthFt, widthFt, heightFt, items, selectedItemId, invalidIds, viewMode, gyroActive, vr = false } = props;
  const walking = viewMode === 'walk';
  const textures = useStudioTextures();
  const itemsRoot = useRef<THREE.Group | null>(null);
  const live = useRef<Live>(props);
  live.current = props;
  const initial = useMemo(() => getCameraPreset('iso', lengthFt, widthFt, heightFt), [lengthFt, widthFt, heightFt]);

  return (
    <Canvas
      dpr={[1, 1.5]}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ position: initial.position, fov: 50 }}
      style={{ touchAction: 'none' }}
    >
      <color attach="background" args={['#0F1629']} />
      <StudioLighting lengthFt={lengthFt} widthFt={widthFt} heightFt={heightFt} />
      <RoomShell lengthFt={lengthFt} widthFt={widthFt} heightFt={heightFt} textures={textures} enclosed={walking} showCeiling={walking} />
      {walking && (
        <mesh position={[lengthFt / 2, heightFt / 2, widthFt + 0.175]}>
          <boxGeometry args={[lengthFt + 0.7, heightFt, 0.35]} />
          <meshStandardMaterial color="#EFECE6" roughness={0.92} />
        </mesh>
      )}
      <group ref={itemsRoot}>
        {items.map((item) => (
          <MobileFurniture key={item.id} item={item} selected={item.id === selectedItemId} invalid={invalidIds.has(item.id)} textures={textures} />
        ))}
      </group>
      {!walking && <Grid
        args={[lengthFt * 2, widthFt * 2]}
        position={[lengthFt / 2, 0.005, widthFt / 2]}
        cellSize={1}
        cellColor="#475569"
        sectionSize={5}
        sectionColor="#64748B"
      />}
      <OrbitControls
        makeDefault
        enabled={!walking}
        enableDamping
        dampingFactor={0.08}
        minDistance={3}
        maxDistance={Math.max(lengthFt, widthFt) * 3.5}
        maxPolarAngle={Math.PI / 2.04}
        enableRotate={viewMode === '3d'}
        enablePan={viewMode === '2d'}
        touches={{ ONE: viewMode === '2d' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
        mouseButtons={{ LEFT: viewMode === '2d' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
      />
      <CameraRig lengthFt={lengthFt} widthFt={widthFt} heightFt={heightFt} viewMode={viewMode} />
      {walking ? (
        <>
          <WalkRig lengthFt={lengthFt} widthFt={widthFt} heightFt={heightFt} gyroActive={gyroActive} vr={vr} itemsRoot={itemsRoot} live={live} />
          {vr && <StereoRenderer />}
        </>
      ) : (
        <>
          <TouchController itemsRoot={itemsRoot} live={live} />
          <GyroRig active={gyroActive} />
        </>
      )}
    </Canvas>
  );
}
