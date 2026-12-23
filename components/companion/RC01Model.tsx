"use client";
/* eslint-disable react-hooks/immutability -- three.js materials and the scene are
   mutable GPU-side render resources; mutating them per frame inside useFrame
   (instead of re-rendering React) is the intended react-three-fiber pattern. */

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { CompanionState } from "@/lib/companion/state";
import { RC01_THEMES, type Rc01Theme } from "@/lib/companion/themes";
import { GESTURE_DURATION_MS, robotSignals } from "@/lib/companion/robotSignals";
import { buildAvatar } from "@/lib/avatar/buildAvatar";
import { mergeAvatarMeshes } from "@/lib/avatar/mergeAvatar";
import { studioEnvironment } from "@/lib/avatar/studio";
import { HEAD_MODEL_URL, attachHeadModel } from "@/lib/avatar/headModel";

/** Tarun's hologram, shown on the visor while RC-01 introduces itself (public/rc01/). */
/** Longest RC-01 waits for its hologram picture before walking in without it. */
const FACE_WAIT_MS = 1500;
const FACE_TEXTURE_URL = "/rc01/face-holo.webp";

/** Baked soft shadows for the body (public/rc01/, from scripts/export-avatar.mjs). */
const OCCLUSION_URL = "/rc01/occlusion.bin";

const CORAL = "#ff6847";
const WHITE = new THREE.Color("#ffffff");

const JOINTS = [
  "hips",
  "spine",
  "chest",
  "neck",
  "head",
  "upperArmL",
  "upperArmR",
  "elbowL",
  "elbowR",
  "forearmL",
  "forearmR",
  "handL",
  "handR",
  "hipL",
  "hipR",
  "kneeL",
  "kneeR",
  "indexL",
  "indexTipL",
  "fingersL",
  "fingersTipL",
  "indexR",
  "indexTipR",
  "fingersR",
  "fingersTipR",
] as const;
type Joint = (typeof JOINTS)[number];

function damp(current: number, target: number, lambda: number, delta: number) {
  return THREE.MathUtils.damp(current, target, lambda, delta);
}

/** Where RC-01 stands: framed from the belt up. */
const STAND_Y = -1.38;
const STAND_Z = 1.45;
/** Seconds after opening during which the hologram portrait is on the visor. */
const INTRO_FROM_S = 0.7;
const INTRO_TO_S = 3.6;

const deg = THREE.MathUtils.degToRad;

interface RC01ModelProps {
  state: CompanionState;
  theme: Rc01Theme;
  fullEmissiveDetail: boolean;
  /** Project-specific light-strip accent during a project briefing (v5.1). */
  accentColor?: string;
  /** Called when RC-01 is compiled and about to be drawn. */
  onReady?: () => void;
}

/**
 * RC-01's body (lib/avatar/buildAvatar.ts, the same model as
 * public/avatar/tarun-armour.glb), puppeted live by the companion state
 * machine and `robotSignals`: head and lenses that follow the pointer, blinks,
 * nods and shrugs, arms and fingers with some weight to them, a breathing
 * idle, and lights that react to state (boot flicker, thinking pulse, coral
 * on error, voice glow, dim in sleep).
 */
export function RC01Model(props: RC01ModelProps) {
  // The baked shadows are part of the build, so wait for them; without them
  // (slow or failed request) RC-01 simply looks a little flatter.
  const [occlusion, setOcclusion] = useState<Uint8Array | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    fetch(OCCLUSION_URL, { signal: AbortSignal.timeout(4000) })
      .then((response) => (response.ok ? response.arrayBuffer() : null))
      .catch(() => null)
      .then((buffer) => live && setOcclusion(buffer ? new Uint8Array(buffer) : null));
    return () => {
      live = false;
    };
  }, []);
  return occlusion === undefined ? null : <RC01Body {...props} occlusion={occlusion} />;
}

function RC01Body({ state, theme, fullEmissiveDetail, accentColor, occlusion, onReady }: RC01ModelProps & { occlusion: Uint8Array | null }) {
  const lights = RC01_THEMES[theme];
  const keyRef = useRef<THREE.DirectionalLight>(null);
  const rimRef = useRef<THREE.DirectionalLight>(null);
  const edgeRef = useRef<THREE.DirectionalLight>(null);
  const rootRef = useRef<THREE.Group>(null);

  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const pointer = useThree((s) => s.pointer);

  const avatar = useMemo(() => {
    const built = buildAvatar({ occlusion });
    // Static parts baked into their joints.
    const unmerge = mergeAvatarMeshes(built.root);
    return {
      ...built,
      dispose: () => {
        unmerge();
        built.dispose();
      },
    };
  }, [occlusion]);
  const rig = useMemo(() => {
    const joints = {} as Record<Joint, THREE.Object3D>;
    const base = {} as Record<Joint, THREE.Euler>;
    for (const name of JOINTS) {
      const obj = avatar.root.getObjectByName(name);
      if (!obj) throw new Error(`RC-01 rig is missing joint "${name}"`);
      joints[name] = obj;
      base[name] = obj.rotation.clone();
    }
    const faceMesh = avatar.root.getObjectByName("hologramFace") as THREE.Mesh;
    const face = faceMesh.material as THREE.MeshStandardMaterial;
    face.opacity = 0;
    const faceMono = { value: 0 };
    face.onBeforeCompile = (shader) => {
      shader.uniforms.faceMono = faceMono;
      const mono = (rgb: string) => `${rgb} = mix(${rgb}, vec3(dot(${rgb}, vec3(0.3, 0.6, 0.1))), faceMono);`;
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform float faceMono;\nvoid main() {")
        // Before the tint is applied, so the grey picture takes the theme's colour.
        .replace("#include <map_fragment>", `vec3 faceTint = diffuseColor.rgb;\ndiffuseColor.rgb = vec3(1.0);\n#include <map_fragment>\n${mono("diffuseColor.rgb")}\ndiffuseColor.rgb *= faceTint;
// The picture sits on its own dark screen, so the white mask can't show through.
float faceInk = diffuseColor.a / max(opacity, 0.001);
vec2 faceEdge = smoothstep(vec2(0.0), vec2(0.1), vMapUv) * smoothstep(vec2(0.0), vec2(0.1), 1.0 - vMapUv);
diffuseColor.rgb *= faceInk;
diffuseColor.a = opacity * max(faceInk, 0.97 * faceEdge.x * faceEdge.y);`)
        .replace("#include <emissivemap_fragment>", `vec3 glowTint = totalEmissiveRadiance;\ntotalEmissiveRadiance = vec3(1.0);\n#include <emissivemap_fragment>\n${mono("totalEmissiveRadiance")}\ntotalEmissiveRadiance *= glowTint * faceInk;`);
    };
    // Plates shade each other; lights and glass neither cast nor catch shadows.
    avatar.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.MeshStandardMaterial;
      const solid = !material.transparent && material !== avatar.glow && material !== avatar.eye;
      mesh.castShadow = solid;
      mesh.receiveShadow = solid;
    });
    const eyes = ["eyeL", "eyeR"].map((name) => {
      const object = avatar.root.getObjectByName(name)!;
      return { object, home: object.position.clone() };
    });
    const voiceBar = avatar.root.getObjectByName("voiceBar")!;
    const velocity = {} as Record<Joint, THREE.Vector3>;
    for (const name of JOINTS) velocity[name] = new THREE.Vector3();
    return { joints, base, velocity, face, faceMesh, faceMono, eyes, voiceBar };
  }, [avatar]);
  useEffect(() => () => avatar.dispose(), [avatar]);

  // Phase 15: a sculpted head, when one has been configured.
  useEffect(() => {
    if (!HEAD_MODEL_URL) return;
    let detach: (() => void) | null = null;
    let cancelled = false;
    attachHeadModel(avatar.root, HEAD_MODEL_URL)
      .then((d) => (cancelled ? d() : (detach = d)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
      detach?.();
    };
  }, [avatar]);

  // Studio reflections, rendered once per theme (no HDR download).
  useEffect(() => {
    const envMap = studioEnvironment(gl, lights.rim, lights.edge);
    const previous = scene.environment;
    scene.environment = envMap;
    return () => {
      scene.environment = previous;
      envMap.dispose();
    };
  }, [gl, scene, lights]);

  // Aim the key light, and its shadow, at the chest.
  useEffect(() => {
    const key = keyRef.current;
    if (!key) return;
    key.target.position.set(0, 0.05, STAND_Z);
    key.target.updateMatrixWorld();
  }, []);

  // Load the hologram portrait outside React's render path (a slow or failed
  // load only means no hologram), then compile every shader in the background
  // before RC-01 is first drawn, so opening the panel doesn't freeze the page.
  const shown = useRef(false);
  const announceReady = useRef(onReady);
  useEffect(() => {
    announceReady.current = onReady;
  }, [onReady]);
  useEffect(() => {
    let timer = 0;
    const show = () => {
      if (rootRef.current) rootRef.current.visible = true;
      shown.current = true;
      announceReady.current?.();
    };
    const prepare = () => {
      window.clearTimeout(timer);
      if (cancelled || shown.current) return;
      const compiling = gl.compile(scene, camera);
      const check = () => {
        for (const material of compiling) {
          const { currentProgram } = gl.properties.get(material) as { currentProgram?: { isReady(): boolean } };
          if (!currentProgram || currentProgram.isReady()) compiling.delete(material);
        }
        if (compiling.size) timer = window.setTimeout(check, 16);
        else show();
      };
      check();
    };
    timer = window.setTimeout(prepare, FACE_WAIT_MS);
    let texture: THREE.Texture | null = null;
    let cancelled = false;
    new THREE.TextureLoader().load(
      FACE_TEXTURE_URL,
      (loaded) => {
        if (cancelled) {
          loaded.dispose();
          return;
        }
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.anisotropy = fullEmissiveDetail ? 4 : 1;
        texture = loaded;
        rig.face.map = loaded;
        rig.face.emissiveMap = loaded;
        rig.face.emissiveIntensity = 1;
        rig.face.needsUpdate = true;
        prepare();
      },
      undefined,
      prepare,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      texture?.dispose();
    };
  }, [rig, fullEmissiveDetail, gl, scene, camera]);

  const stateEnteredAt = useRef(0);
  const mountedAt = useRef<number | null>(null);
  const stateChanges = useRef(0);
  const lastState = useRef<CompanionState | null>(null);
  const look = useRef(new THREE.Vector2(0, 0));
  const nextGlanceAt = useRef(2);
  const nextBlinkAt = useRef(4);
  const glance = useRef(new THREE.Vector2(0, 0));
  const glowColor = useRef(new THREE.Color(lights.glow));
  const targetColor = useRef(new THREE.Color(lights.glow));

  useFrame((frameState, delta) => {
    if (!shown.current) return;
    const t = frameState.clock.elapsedTime;
    const nowMs = performance.now();
    const signals = robotSignals;
    const awake = state !== "sleep" && state !== "boot";
    const { joints: j, base } = rig;

    if (lastState.current !== state) {
      if (lastState.current !== null) stateChanges.current += 1;
      lastState.current = state;
      stateEnteredAt.current = t;
    }
    const stateElapsed = t - stateEnteredAt.current;
    mountedAt.current ??= t;
    // Walk-in (Phase 13): RC-01 strides into frame from the right when the
    // panel opens, then settles into its idle stance.
    const walk = Math.min(1, (t - mountedAt.current) / 1.9);
    const walking = walk < 1;
    const walkEase = 1 - Math.pow(1 - walk, 3);
    const stride = walking ? Math.sin(t * 8.5) * (1 - walkEase * 0.85) : 0;
    const sinceOpen = t - mountedAt.current;
    const introducing = sinceOpen > INTRO_FROM_S && sinceOpen < INTRO_TO_S && Boolean(rig.face.map);
    // Mood-change glitch: the lights stutter for a moment on each new state.
    const glitch = stateChanges.current > 0 && stateElapsed < 0.32;

    // Voice energy: word boundaries bump it; engines without boundary
    // events still get a plausible talking rhythm while speech is active.
    signals.voiceEnergy = Math.max(0, signals.voiceEnergy - delta * 3.2);
    const voice = signals.speaking
      ? Math.max(signals.voiceEnergy, 0.25 + Math.abs(Math.sin(t * 11)) * 0.35 * Math.abs(Math.sin(t * 2.7)))
      : signals.voiceEnergy;

    const gesture = signals.gesture;
    let gestureProgress = -1;
    if (gesture) {
      gestureProgress = (nowMs - gesture.startedAt) / GESTURE_DURATION_MS[gesture.name];
      if (gestureProgress >= 1) {
        signals.gesture = null;
        gestureProgress = -1;
      }
    }
    const gestureName = gestureProgress >= 0 && gesture ? gesture.name : null;
    const envelope = gestureProgress >= 0 ? Math.sin(Math.min(1, gestureProgress) * Math.PI) : 0;

    if (awake && t > nextGlanceAt.current) {
      glance.current.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.3);
      nextGlanceAt.current = t + 1.8 + Math.random() * 3.2;
    }

    /** Damp a joint toward its bind pose plus an offset. */
    const pose = (name: Joint, x: number, y: number, z: number, lambda = 6) => {
      const r = j[name].rotation;
      const b = base[name];
      r.x = damp(r.x, b.x + x, lambda, delta);
      r.y = damp(r.y, b.y + y, lambda, delta);
      r.z = damp(r.z, b.z + z, lambda, delta);
    };

    /** Like pose, but sprung: limbs carry weight, so they arrive and settle. */
    const step = Math.min(delta, 0.05) / 3;
    const swing = (name: Joint, x: number, y: number, z: number, stiffness = 62) => {
      const rotation = j[name].rotation;
      const b = base[name];
      const v = rig.velocity[name];
      const damping = 2 * Math.sqrt(stiffness) * 0.72;
      for (let i = 0; i < 3; i++) {
        v.x += (stiffness * (b.x + x - rotation.x) - damping * v.x) * step;
        v.y += (stiffness * (b.y + y - rotation.y) - damping * v.y) * step;
        v.z += (stiffness * (b.z + z - rotation.z) - damping * v.z) * step;
        rotation.x += v.x * step;
        rotation.y += v.y * step;
        rotation.z += v.z * step;
      }
    };

    // ---- Head: explicit gaze > pointer tracking > idle glances ----
    const gazeActive = signals.gaze.until > nowMs;
    const trackingAllowed = state === "idle" || state === "greeting";
    let targetX = 0;
    let targetY = 0;
    if (gazeActive) {
      targetX = signals.gaze.x * 2.2;
      targetY = signals.gaze.y * 1.6;
    } else if (trackingAllowed) {
      targetX = THREE.MathUtils.clamp(pointer.x, -1, 1) + glance.current.x;
      targetY = THREE.MathUtils.clamp(pointer.y, -1, 1) + glance.current.y;
    }
    const l = look.current;
    l.x = damp(l.x, targetX, gazeActive ? 5 : 3, delta);
    l.y = damp(l.y, targetY, gazeActive ? 5 : 3, delta);

    const maxYaw = deg(gazeActive ? 30 : 20);
    const maxPitch = deg(gazeActive ? 14 : 10);
    let headPitch = -THREE.MathUtils.clamp(l.y, -1.6, 1.6) * maxPitch;
    let headRoll = 0;
    if (gestureName === "nod") headPitch += Math.sin(gestureProgress * Math.PI * 4) * deg(14) * envelope;
    else if (gestureName === "shrug") headRoll = deg(10) * envelope;
    else if (state === "thinking") {
      headRoll = deg(9);
      headPitch -= deg(6);
    } else if (state === "sleep") headPitch = deg(22);
    const headYaw = THREE.MathUtils.clamp(l.x, -2.2, 2.2) * maxYaw;
    // Split the turn between neck and head so it reads as a real neck.
    pose("neck", headPitch * 0.35, headYaw * 0.35, headRoll * 0.4, 7);
    pose("head", headPitch * 0.65, headYaw * 0.65, headRoll * 0.6, 8);

    // ---- Body: breathing, weight shift, attention lean, scroll flinch ----
    const flinchAge = (nowMs - signals.flinchAt) / 1000;
    const flinchAmount = flinchAge < 0.6 ? Math.exp(-flinchAge * 7) : 0;
    const breath = Math.sin(t * (state === "sleep" ? 1.4 : 2.1));
    const sway = awake ? Math.sin(t * 0.45) : 0;
    const lean = deg(signals.attention * 6 - flinchAmount * 8);
    pose("hips", 0, sway * deg(3), sway * deg(1.2), 3);
    pose("spine", lean * 0.5 + breath * deg(0.8) + (state === "sleep" ? deg(6) : 0), -sway * deg(2), -sway * deg(1), 4);
    pose("chest", lean * 0.5 + breath * deg(1.2), 0, 0, 4);
    // Knees soften with the weight shift, and dip for a celebration hop.
    const hop = gestureName === "celebrate" ? Math.abs(Math.sin(gestureProgress * Math.PI * 3)) : 0;
    pose("hipL", -hop * deg(10) - stride * deg(24), 0, 0, walking ? 30 : 10);
    pose("hipR", -hop * deg(10) + stride * deg(24), 0, 0, walking ? 30 : 10);
    pose("kneeL", hop * deg(18) + Math.max(0, sway) * deg(4) + Math.max(0, stride) * deg(34), 0, 0, walking ? 30 : 10);
    pose("kneeR", hop * deg(18) + Math.max(0, -sway) * deg(4) + Math.max(0, -stride) * deg(34), 0, 0, walking ? 30 : 10);

    if (rootRef.current) {
      const bootRise = state === "boot" ? (1 - Math.min(1, stateElapsed / 0.9)) * -0.25 : 0;
      rootRef.current.position.y = damp(rootRef.current.position.y, STAND_Y + bootRise + hop * 0.03, 8, delta);
      rootRef.current.position.z = damp(rootRef.current.position.z, STAND_Z - flinchAmount * 0.25, 14, delta);
      rootRef.current.position.x = (1 - walkEase) * 1.7 ;
      rootRef.current.rotation.y = deg(-12) - (1 - walkEase) * deg(55);
      if (walking) rootRef.current.position.y += Math.abs(Math.sin(t * 8.5)) * 0.018 * (1 - walkEase);
    }

    // ---- Arms. raise = outward (away from the body); fwd = toward camera;
    //      bend = elbow flex;
    //      up = 1 turns the elbow so it folds upward beside the head, palm out. ----
    const arm = {
      L: { raise: 0, fwd: 0, bend: deg(6), up: 0 },
      R: { raise: 0, fwd: 0, bend: deg(6), up: 0, twist: 0 },
    };
    const idleSwing = Math.sin(t * 1.1) * deg(2);
    arm.L.fwd = idleSwing + stride * deg(22);
    arm.R.fwd = -idleSwing - stride * deg(22);
    if (state === "greeting") {
      const lift = Math.sin(Math.min(1, stateElapsed / 0.8) * Math.PI);
      arm.R.raise = deg(38) * lift;
      arm.R.bend = deg(6 + 104 * lift);
      arm.R.up = lift;
    } else if (state === "pointing") {
      // Point toward where the tour's target actually is on the page:
      // the arm on that side, raised by how far off-centre it sits.
      const gx = gazeActive ? signals.gaze.x : 0.4;
      const gy = gazeActive ? signals.gaze.y : 0;
      const side = gx < 0 ? arm.L : arm.R;
      side.fwd = deg(55 + THREE.MathUtils.clamp(gy, -1, 1) * 25);
      side.raise = deg(10 + Math.min(1, Math.abs(gx)) * 45);
      side.bend = deg(4);
    } else if (state === "briefing") {
      const talk = Math.sin(t * 2.4);
      arm.L.fwd = deg(28 + talk * 10);
      arm.R.fwd = deg(28 - talk * 10);
      arm.L.bend = arm.R.bend = deg(55);
    } else if (state === "thinking") {
      // Hand to chin.
      arm.R.fwd = deg(40);
      arm.R.bend = deg(127);
      arm.R.twist = deg(-45);
    } else if (state === "sleep") {
      arm.L.bend = arm.R.bend = deg(2);
    }
    if (voice > 0 && state !== "thinking" && state !== "pointing") {
      arm.R.fwd += voice * deg(10);
      arm.R.bend += voice * deg(15);
    }
    const blend = (from: number, to: number) => THREE.MathUtils.lerp(from, to, envelope);
    if (gestureName === "wave") {
      // Up quickly, hold and wave, then down.
      const hold = Math.min(1, envelope * 2.2);
      arm.R.raise = THREE.MathUtils.lerp(arm.R.raise, deg(38), hold);
      arm.R.bend = THREE.MathUtils.lerp(arm.R.bend, deg(108 + Math.sin(gestureProgress * Math.PI * 6) * 16), hold);
      arm.R.up = Math.max(arm.R.up, hold);
    } else if (gestureName === "point") {
      arm.R.fwd = blend(arm.R.fwd, deg(80));
      arm.R.bend = blend(arm.R.bend, deg(4));
    } else if (gestureName === "shrug") {
      for (const s of [arm.L, arm.R]) {
        s.raise = blend(s.raise, deg(18));
        s.fwd = blend(s.fwd, deg(20));
        s.bend = blend(s.bend, deg(80));
      }
    } else if (gestureName === "celebrate") {
      const pump = Math.sin(gestureProgress * Math.PI * 6);
      for (const s of [arm.L, arm.R]) {
        s.raise = blend(s.raise, deg(52 + pump * 8));
        s.bend = blend(s.bend, deg(98 - pump * 10));
        s.up = envelope;
      }
    }
    // Left arm hangs at -x: raising it outward is -z; right arm is +z.
    // Swinging forward (+z in front) is -x on both.
    swing("upperArmL", -arm.L.fwd, 0, -arm.L.raise);
    swing("upperArmR", -arm.R.fwd, arm.R.twist, arm.R.raise);
    swing("forearmL", -arm.L.bend, 0, 0, 80);
    swing("forearmR", -arm.R.bend, 0, 0, 80);
    pose("elbowL", 0, -arm.L.up * deg(80), 0, 9);
    pose("elbowR", 0, arm.R.up * deg(80), 0, 9);
    pose("handL", 0, -arm.L.up * deg(30), 0, 8);
    pose("handR", 0, arm.R.up * deg(30), 0, 8);

    // ---- Fingers: curl 0 = straight, 1 = fist; index moves on its own. ----
    const waving = gestureName === "wave" || state === "greeting";
    const pointingWith =
      state === "pointing" ? ((gazeActive ? signals.gaze.x : 0.4) < 0 ? "L" : "R") : gestureName === "point" ? "R" : null;
    for (const s of ["L", "R"] as const) {
      const drift = Math.sin(t * 0.7 + (s === "L" ? 0 : 1.7)) * 0.05;
      let rest = 0.2 + drift;
      let index = 0.12 + drift;
      if (pointingWith === s) {
        index = 0;
        rest = 0.95;
      } else if ((waving && s === "R")) index = rest = 0.02;
      else if (gestureName === "celebrate") index = rest = 0.95;
      else if (gestureName === "shrug") index = rest = 0.08;
      else if (state === "thinking" && s === "R") {
        index = 0.25;
        rest = 0.7;
      } else if (state === "briefing" || voice > 0) {
        rest = 0.3 + Math.sin(t * 2.4 + (s === "L" ? 0 : 1.2)) * 0.14;
        index = rest * 0.5;
      }
      const curl = (base01: Joint, tip: Joint, amount: number, bindBase: number, bindTip: number) => {
        pose(base01, amount * 1.45 - bindBase, 0, 0, 9);
        pose(tip, amount * 1.7 - bindTip, 0, 0, 8);
      };
      curl(`index${s}`, `indexTip${s}`, index, 0.22, 0.34);
      curl(`fingers${s}`, `fingersTip${s}`, rest, 0.22, 0.34);
    }

    // ---- Light strips: state colour + intensity ----
    let glowTarget = 1.1 + Math.sin(t * 1.6) * 0.12;
    let colour: string = lights.glow;
    if (state === "boot") glowTarget = Math.random() < 0.3 ? 0.1 : THREE.MathUtils.lerp(0, 1.4, Math.min(1, stateElapsed / 0.9));
    else if (state === "thinking") glowTarget = 0.8 + Math.abs(Math.sin(t * 6)) * 1.1;
    else if (state === "error") colour = CORAL;
    else if (state === "success") glowTarget = stateElapsed < 0.4 ? 2.4 : 1.2;
    else if (state === "sleep") glowTarget = 0.15;
    else if (state === "briefing" && accentColor) colour = accentColor;
    glowTarget += voice * 0.9;
    targetColor.current.set(colour);
    glowColor.current.lerp(targetColor.current, Math.min(1, delta * 8));
    avatar.glow.emissive.copy(glowColor.current);
    avatar.glow.color.copy(glowColor.current).multiplyScalar(0.8);
    if (glitch && Math.random() < 0.4) glowTarget = 0.3;
    avatar.glow.emissiveIntensity = damp(avatar.glow.emissiveIntensity, glowTarget, state === "boot" || glitch ? 30 : 8, delta);

    // ---- Lenses: follow the gaze, blink, narrow to think, close to rest ----
    avatar.eye.emissive.copy(glowColor.current).lerp(WHITE, 0.35);
    avatar.eye.color.copy(avatar.eye.emissive).multiplyScalar(0.5);
    if (awake && t > nextBlinkAt.current) nextBlinkAt.current = t + 2.6 + Math.random() * 4;
    const untilBlink = nextBlinkAt.current - t;
    const lidOpen =
      introducing || !awake
        ? 0.02
        : untilBlink < 0.14
          ? 0.05
          : state === "thinking"
            ? 0.55
            : state === "error"
              ? 0.7
              : state === "greeting" || state === "success"
                ? 1.35
                : 1;
    for (const { object, home } of rig.eyes) {
      object.scale.y = damp(object.scale.y, lidOpen, 26, delta);
      object.position.x = home.x + THREE.MathUtils.clamp(l.x, -1.4, 1.4) * 0.0045;
      object.position.y = home.y + THREE.MathUtils.clamp(l.y, -1.4, 1.4) * 0.003;
    }
    avatar.eye.emissiveIntensity = damp(avatar.eye.emissiveIntensity, introducing || !awake ? 0 : 1.15 + voice * 0.4, 10, delta);
    avatar.halo.color.copy(glowColor.current);
    avatar.halo.opacity = damp(avatar.halo.opacity, THREE.MathUtils.clamp(glowTarget * 0.32 + voice * 0.2, 0.03, 0.75), 8, delta);
    // Voice: a thin line behind the glass that widens as RC-01 speaks.
    rig.voiceBar.scale.y = damp(rig.voiceBar.scale.y, introducing ? 0.001 : Math.max(0.001, Math.min(1.5, voice * 1.8)), 22, delta);
    rig.voiceBar.visible = rig.voiceBar.scale.y > 0.03;

    // ---- Stage lights: dim to rest, gather to think, lift with the voice ----
    const dim = state === "sleep" ? 0.25 : state === "boot" ? 0.5 : 1;
    const thinking = state === "thinking";
    if (keyRef.current) keyRef.current.intensity = damp(keyRef.current.intensity, 2 * dim * (thinking ? 0.55 : 1), 3, delta);
    if (rimRef.current) rimRef.current.intensity = damp(rimRef.current.intensity, 2.8 * dim * (thinking ? 1.5 : 1), 3, delta);
    if (edgeRef.current) {
      edgeRef.current.intensity = damp(edgeRef.current.intensity, (1.4 + voice * 1.6) * dim, 5, delta);
      if (state === "error") edgeRef.current.color.set(CORAL);
      else edgeRef.current.color.set(lights.edge);
    }

    // ---- Visor hologram: Tarun's portrait, for the introduction only ----
    let faceTarget = 0;
    if (introducing) {
      const settled = sinceOpen > INTRO_FROM_S + 0.5 && sinceOpen < INTRO_TO_S - 0.4;
      faceTarget = settled ? 0.95 + voice * 0.05 : Math.random() < 0.35 ? 0.15 : 0.9;
    }
    rig.face.opacity = damp(rig.face.opacity, faceTarget, introducing ? 26 : 12, delta);
    rig.faceMesh.visible = rig.face.opacity > 0.03;
    if (rig.faceMesh.visible) {
      rig.face.emissiveIntensity = 1 + voice * 0.5;
      rig.faceMono.value = lights.faceMono;
      rig.face.color.set(lights.faceTint);
      rig.face.emissive.set(lights.faceTint);
    }
  });

  return (
    <group>
      <group ref={rootRef} visible={false} position={[0, STAND_Y, STAND_Z]} rotation={[0, deg(-12), 0]}>
        <primitive object={avatar.root} />
      </group>

      {/* Key, fill, and two coloured rims so dark metal separates from the dark panel */}
      <ambientLight intensity={0.2} />
      <directionalLight
        ref={keyRef}
        position={[1.8, 2.8, 4.2]}
        intensity={0.4}
        color={lights.key}
        castShadow={fullEmissiveDetail}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-0.7}
        shadow-camera-right={0.7}
        shadow-camera-top={0.7}
        shadow-camera-bottom={-0.7}
        shadow-camera-near={2}
        shadow-camera-far={6}
        shadow-normalBias={0.004}
        shadow-bias={-0.0006}
      />
      <directionalLight position={[-2.5, 1, 1.5]} intensity={0.6} />
      <directionalLight ref={rimRef} position={[-1, 1.5, -3]} intensity={0.4} color={lights.rim} />
      <directionalLight ref={edgeRef} position={[3, 0.5, -1]} intensity={0.2} />
    </group>
  );
}
