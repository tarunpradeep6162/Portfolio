import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * RC-01's body, built in code: no model file to download or license.
 *
 * How it's shaped: every part is a *loft* - rounded-rectangular sections
 * swept along the part - in black rubber. Armour is cut as *panels* on that
 * same surface: lifted, bevelled, with free-form edges, so gaps between
 * panels show the mechanism beneath and the bevels catch the light the way
 * machined metal does. Joints are real mechanisms: ball shoulders, hinge
 * elbows and knees, neck and waist pistons, fingers that curl.
 *
 * Pearl white shells over graphite mechanics. The face is a glass eye band
 * with two lenses behind it, above a one-piece mask with a slim mouth line; the
 * hologram portrait is a separate skin over it for RC-01's introduction.
 *
 * Every joint is a named node (hips > spine > chest > neck > head;
 * shoulder > upperArm > elbow > forearm > hand > index / fingers; hip >
 * thigh > knee > shin > foot). Units are metres, feet at y = 0, facing +Z.
 */
export interface AvatarBuild {
  root: THREE.Group;
  clips: THREE.AnimationClip[];
  /** Light lines and chest core, exposed so viewers can pulse them. */
  glow: THREE.MeshStandardMaterial;
  /** The lenses and voice bar behind the visor. */
  eye: THREE.MeshStandardMaterial;
  /** Soft bloom around the lenses and chest core. */
  halo: THREE.MeshBasicMaterial;
  dispose: () => void;
}

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;

// ------------------------------------------------------------------ surfaces
/** Cross-section at a height: half-width, front depth, back depth, squareness (2 = ellipse). */
type Section = readonly [y: number, w: number, front: number, back: number, square?: number];
/** Point on a surface: angle around it (0 = front, + = its left as seen from the front's right) and height. */
type Surface = (u: number, y: number, lift?: number, target?: THREE.Vector3) => THREE.Vector3;

/** Smooth interpolation through the sections (Catmull-Rom on uneven heights). */
function sample(sections: readonly Section[], y: number, channel: 1 | 2 | 3 | 4): number {
  const value = (i: number) => sections[i][channel] ?? 2.3;
  const last = sections.length - 1;
  if (y <= sections[0][0]) return value(0);
  if (y >= sections[last][0]) return value(last);
  let i = 0;
  while (y > sections[i + 1][0]) i++;
  const slope = (k: number) => {
    const a = Math.max(0, k - 1);
    const b = Math.min(last, k + 1);
    return (value(b) - value(a)) / (sections[b][0] - sections[a][0]);
  };
  const h = sections[i + 1][0] - sections[i][0];
  const t = (y - sections[i][0]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * value(i) +
    (t3 - 2 * t2 + t) * h * slope(i) +
    (3 * t2 - 2 * t3) * value(i + 1) +
    (t3 - t2) * h * slope(i + 1)
  );
}

function loft(sections: readonly Section[]): Surface {
  const raw = (u: number, y: number, out: THREE.Vector3) => {
    const power = 2 / sample(sections, y, 4);
    const sin = Math.sin(u);
    const cos = Math.cos(u);
    const depth = Math.max(0.0005, sample(sections, y, cos >= 0 ? 2 : 3));
    const width = Math.max(0.0005, sample(sections, y, 1));
    return out.set(
      width * Math.sign(sin) * Math.abs(sin) ** power,
      y,
      depth * Math.sign(cos) * Math.abs(cos) ** power,
    );
  };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const du = new THREE.Vector3();
  const dy = new THREE.Vector3();
  return (u, y, lift = 0, target = new THREE.Vector3()) => {
    raw(u, y, target);
    if (lift === 0) return target;
    du.copy(raw(u + 0.02, y, a)).sub(raw(u - 0.02, y, b));
    dy.copy(raw(u, y + 0.002, a)).sub(raw(u, y - 0.002, b));
    return target.addScaledVector(du.cross(dy).normalize(), lift);
  };
}

/** A constant, or a line through [position 0..1, value] points. */
type Edge = number | ReadonlyArray<readonly [number, number]>;

function along(edge: Edge, t: number): number {
  if (typeof edge === "number") return edge;
  for (let i = 1; i < edge.length; i++) {
    if (t <= edge[i][0]) {
      const [t0, v0] = edge[i - 1];
      const [t1, v1] = edge[i];
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0 || 1);
    }
  }
  return edge[edge.length - 1][1];
}

interface Panel {
  /** Angles of the two sides, bottom to top. */
  left: Edge;
  right: Edge;
  /** Heights of the bottom and top edges, left to right. */
  bottom: Edge;
  top: Edge;
  /** Where the panel's foot sits off the surface, and how thick it is. */
  lift?: number;
  depth?: number;
  bevel?: number;
}

/** The same panel on the other side of the body. */
function mirror(panel: Panel): Panel {
  const negate = (edge: Edge): Edge => (typeof edge === "number" ? -edge : edge.map(([t, v]) => [t, -v] as const));
  const reverse = (edge: Edge): Edge =>
    typeof edge === "number" ? edge : [...edge].reverse().map(([t, v]) => [1 - t, v] as const);
  return {
    ...panel,
    left: negate(panel.right),
    right: negate(panel.left),
    bottom: reverse(panel.bottom),
    top: reverse(panel.top),
  };
}

function gridGeometry(points: THREE.Vector3[], uvs: number[], columns: number, rows: number) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(points.length * 3);
  points.forEach((p, i) => p.toArray(positions, i * 3));
  const index: number[] = [];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < columns - 1; i++) {
      const a = j * columns + i;
      index.push(a, a + 1, a + columns, a + 1, a + columns + 1, a + columns);
    }
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  // Area-weighted normals: broad faces stay flat, narrow bevels roll the light.
  geometry.computeVertexNormals();
  return geometry;
}

/** Texture repeats per metre. */
const UV_SCALE = 9;

/** An armour panel cut on a surface, with bevelled edges and a wall down to its foot. */
function panelGeometry(surface: Surface, { left, right, bottom, top, lift = 0.001, depth = 0.008, bevel = 0.0045 }: Panel) {
  const at = (s: number, t: number, height: number) => {
    const u = THREE.MathUtils.lerp(along(left, t), along(right, t), s);
    const y = THREE.MathUtils.lerp(along(bottom, s), along(top, s), t);
    return surface(u, y, height);
  };
  const width = at(0, 0.5, 0).distanceTo(at(0.25, 0.5, 0)) * 4;
  const height = at(0.5, 0, 0).distanceTo(at(0.5, 1, 0));
  /** Edge rings (wall, then the rolled bevel) with even spacing between. */
  const lines = (size: number, spacing: number) => {
    const b = Math.min(0.32, bevel / size);
    const inner = Math.max(3, Math.ceil(size / spacing));
    const list: [number, number][] = [[0, 0], [0, 0.6], [b * 0.35, 0.88], [b, 1]];
    for (let i = 1; i < inner; i++) list.push([b + ((1 - 2 * b) * i) / inner, 1]);
    list.push([1 - b, 1], [1 - b * 0.35, 0.88], [1, 0.6], [1, 0]);
    return list;
  };
  const columns = lines(width, 0.011);
  const rows = lines(height, 0.014);
  const points: THREE.Vector3[] = [];
  const uvs: number[] = [];
  const shade: number[] = [];
  for (const [t, rowRise] of rows) {
    for (const [s, columnRise] of columns) {
      const rise = Math.min(rowRise, columnRise);
      points.push(at(s, t, lift + depth * rise));
      // Light doesn't reach the foot of a panel gap.
      const light = 0.12 + 0.88 * rise ** 2.5;
      shade.push(light, light, light);
      uvs.push(s * width * UV_SCALE, t * height * UV_SCALE);
    }
  }
  const geometry = gridGeometry(points, uvs, columns.length, rows.length);
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(shade, 3));
  return geometry;
}

/** The closed under-body of a part. */
function bodyGeometry(surface: Surface, y0: number, y1: number, lift = 0, segments = 40) {
  const rows = Math.max(6, Math.ceil((y1 - y0) / 0.012));
  const points: THREE.Vector3[] = [];
  const uvs: number[] = [];
  for (let j = -1; j <= rows + 1; j++) {
    const cap = j < 0 || j > rows;
    const y = THREE.MathUtils.lerp(y0, y1, THREE.MathUtils.clamp(j / rows, 0, 1));
    for (let i = 0; i <= segments; i++) {
      const u = -Math.PI + (TAU * i) / segments;
      points.push(cap ? new THREE.Vector3(0, y, 0) : surface(u, y, lift));
      uvs.push((i / segments) * 4, y * UV_SCALE);
    }
  }
  return gridGeometry(points, uvs, segments + 1, rows + 3);
}

/** Fine grain for satin metal: brushed lines plus a little wear, as a roughness map. */
function brushedTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < size; y++) {
    const line = random();
    for (let x = 0; x < size; x++) {
      const value = 176 + line * 44 + random() * 30;
      data.set([255, value, 255, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Printed lettering, or null where there is no canvas to draw it on. */
function labelTexture(text: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 40;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#ffffff";
  context.font = "600 34px ui-sans-serif, system-ui, sans-serif";
  context.textBaseline = "middle";
  context.fillText(text, 2, 22);
  context.fillRect(140, 20, 114, 3);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A soft round falloff, for bloom without a post-processing pass. */
function haloTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5);
      data.set([255, 255, 255, 255 * (1 - d) ** 2.6], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

interface AvatarOptions {
  faceTexture?: THREE.Texture | null;
  /**
   * Baked soft shadowing, one byte per vertex in build order, from
   * scripts/export-avatar.mjs. Ignored if it was baked from other geometry.
   */
  occlusion?: Uint8Array | null;
}

export function buildAvatar({ faceTexture, occlusion }: AvatarOptions = {}): AvatarBuild {
  const geometries: THREE.BufferGeometry[] = [];
  const brushed = brushedTexture();
  const haloMap = haloTexture();

  // ---------------------------------------------------------------- materials
  /** Pearl white under a clear lacquer: bright facing the light, grey as it turns away. */
  const armour = new THREE.MeshPhysicalMaterial({
    name: "Armour",
    color: "#b3b8c0",
    metalness: 0.62,
    roughness: 0.36,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    vertexColors: true,
  });
  /** Graphite: the second layer, and everything that moves. */
  const satin = new THREE.MeshPhysicalMaterial({
    name: "SatinShell",
    color: "#1d2024",
    metalness: 0.7,
    roughness: 0.5,
    roughnessMap: brushed,
    clearcoat: 0.4,
    clearcoatRoughness: 0.35,
    vertexColors: true,
  });
  const steel = new THREE.MeshStandardMaterial({
    name: "BrushedSteel",
    color: "#7d838b",
    vertexColors: true,
    metalness: 1,
    roughness: 0.42,
    roughnessMap: brushed,
  });
  const polished = new THREE.MeshStandardMaterial({ name: "PolishedTrim", vertexColors: true, color: "#c9ccd0", metalness: 1, roughness: 0.16 });
  const rubber = new THREE.MeshStandardMaterial({ name: "Rubber", vertexColors: true, color: "#0a0b0c", metalness: 0.1, roughness: 0.78 });
  const glow = new THREE.MeshStandardMaterial({
    name: "LightLine",
    vertexColors: true, // same shader as the trim, so one fewer to compile
    color: "#a6e022",
    emissive: "#c9ff39",
    emissiveIntensity: 1.1,
    toneMapped: false,
  });
  const eye = glow.clone();
  eye.name = "Lens";
  const halo = new THREE.MeshBasicMaterial({
    name: "Halo",
    color: "#c9ff39",
    map: haloMap,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    name: "VisorGlass",
    color: "#020304",
    metalness: 0,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const face = new THREE.MeshStandardMaterial({
    name: "HologramFace",
    color: "#000000",
    map: faceTexture ?? null,
    emissive: "#ffffff",
    emissiveMap: faceTexture ?? null,
    emissiveIntensity: faceTexture ? 1 : 0,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
  });
  const textures: THREE.Texture[] = [brushed, haloMap];
  const materials: THREE.Material[] = [armour, satin, steel, polished, rubber, glow, eye, halo, glass, face];

  // ------------------------------------------------------------ primitives
  const node = (name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  type Place = { p?: readonly number[]; r?: readonly number[]; s?: readonly number[]; name?: string };
  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, t: Place = {}) => {
    geometries.push(geometry);
    if (!geometry.getAttribute("color")) {
      const count = geometry.getAttribute("position").count;
      geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    }
    const m = new THREE.Mesh(geometry, material);
    m.userData.order = geometries.length - 1;
    const { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = t;
    m.position.set(p[0], p[1], p[2]);
    m.rotation.set(r[0], r[1], r[2]);
    m.scale.set(s[0], s[1], s[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    if (t.name) m.name = t.name;
    parent.add(m);
    return m;
  };
  /** One panel, or the panel and its mirror image. */
  const panel = (parent: THREE.Object3D, surface: Surface, material: THREE.Material, shape: Panel, both = false) => {
    add(parent, panelGeometry(surface, shape), material);
    if (both) add(parent, panelGeometry(surface, mirror(shape)), material);
  };
  const box = (w: number, h: number, d: number, radius = 0.004) =>
    new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.01, h / 2.01, d / 2.01));
  const cylinder = (r: number, length: number, r2 = r, segments = 28) => new THREE.CylinderGeometry(r2, r, length, segments);
  const ring = (r: number, tube: number, segments = 44) => new THREE.TorusGeometry(r, tube, 10, segments);
  const line = (points: THREE.Vector3[], radius: number, steps = 24) =>
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, radius, 8, false);
  /** A light line or cable lying on a surface, through [angle, height] points. */
  const trace = (surface: Surface, path: readonly (readonly [number, number])[], lift: number, radius: number) => {
    // Curve in surface space, then lift, so it never dips under the shell.
    const curve = new THREE.CatmullRomCurve3(path.map(([u, y]) => new THREE.Vector3(u, y * 10, 0)));
    return line(curve.getPoints(20).map((p) => surface(p.x, p.y / 10, lift)), radius, 40);
  };
  /** A hairline joint between two shells, sunk into a panel's face. */
  const seam = (parent: THREE.Object3D, surface: Surface, path: readonly (readonly [number, number])[], lift: number) =>
    add(parent, trace(surface, path, lift + 0.0002, 0.0007), rubber);
  /** A cylinder between two points: piston rods and sleeves. */
  const rod = (parent: THREE.Object3D, a: readonly number[], b: readonly number[], r: number, material: THREE.Material) => {
    const from = new THREE.Vector3(...(a as [number, number, number]));
    const to = new THREE.Vector3(...(b as [number, number, number]));
    const mesh = add(parent, cylinder(r, from.distanceTo(to), r, 14), material);
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  };
  /** Sleeve + bright rod. */
  const piston = (parent: THREE.Object3D, a: readonly number[], b: readonly number[], r: number) => {
    const mid = a.map((v, i) => v + (b[i] - v) * 0.55);
    rod(parent, a, mid, r, satin);
    rod(parent, a, b, r * 0.55, polished);
  };
  /** A flush fastener on a surface. */
  const bolt = (parent: THREE.Object3D, surface: Surface, u: number, y: number, lift: number, r = 0.0032) => {
    const p = surface(u, y, lift);
    const mesh = add(parent, cylinder(r, 0.002, r, 12), polished);
    mesh.position.copy(p);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), surface(u, y, lift + 0.01).sub(p).normalize());
  };
  /** Stacked rubber rings: a flexible sleeve. */
  const bellows = (parent: THREE.Object3D, r: number, y0: number, y1: number, count: number, depth = 1) => {
    for (let i = 0; i < count; i++) {
      const y = y0 + ((y1 - y0) * (i + 0.5)) / count;
      add(parent, ring(r, ((y1 - y0) / count) * 0.55, 32), rubber, { p: [0, y, 0], r: [HALF, 0, 0], s: [1, depth, 1] });
    }
  };

  // ------------------------------------------------------------- skeleton
  const root = new THREE.Group();
  root.name = "TarunArmour";
  const hips = node("hips", root, 0, 0.98, 0);
  const spine = node("spine", hips, 0, 0.08, 0);
  const chest = node("chest", spine, 0, 0.3, 0);
  const neck = node("neck", chest, 0, 0.18, 0);
  const head = node("head", neck, 0, 0.12, 0);

  // ---------------------------------------------------------------- chest
  const CHEST = loft([
    [-0.155, 0.1, 0.078, 0.075, 2.5],
    [-0.11, 0.128, 0.098, 0.088, 2.6],
    [-0.04, 0.158, 0.119, 0.1, 2.7],
    [0.03, 0.178, 0.127, 0.108, 2.7],
    [0.09, 0.182, 0.114, 0.11, 2.6],
    [0.135, 0.158, 0.088, 0.1, 2.4],
    [0.165, 0.105, 0.064, 0.078, 2.2],
    [0.18, 0.066, 0.052, 0.058, 2],
  ]);
  add(chest, bodyGeometry(CHEST, -0.155, 0.18, 0, 56), rubber);
  // Sternum: a steel keel the pectorals frame
  panel(chest, CHEST, satin, { left: [[0, -0.1], [0.55, -0.24], [1, -0.34]], right: [[0, 0.1], [0.55, 0.24], [1, 0.34]], bottom: -0.1, top: [[0, 0.142], [0.5, 0.115], [1, 0.142]], lift: 0, depth: 0.006, bevel: 0.003 });
  // Pectorals: the main form, cut to a shallow V with a swept lower edge
  panel(chest, CHEST, armour, {
    left: [[0, 0.13], [0.35, 0.2], [1, 0.36]],
    right: [[0, 0.98], [0.5, 1.12], [1, 0.98]],
    bottom: [[0, -0.062], [0.45, -0.052], [1, -0.012]],
    top: [[0, 0.112], [0.6, 0.128], [1, 0.112]],
    lift: 0.002, depth: 0.016, bevel: 0.009,
  }, true);
  // A second, thinner layer over the upper pectoral
  panel(chest, CHEST, satin, {
    left: [[0, 0.42], [1, 0.52]],
    right: [[0, 0.96], [1, 0.92]],
    bottom: [[0, 0.056], [1, 0.07]],
    top: [[0, 0.1], [1, 0.104]],
    lift: 0.016, depth: 0.0055, bevel: 0.003,
  }, true);
  // Ribs, stepping down to the waist
  for (let i = 0; i < 2; i++) {
    const y = -0.076 - i * 0.034;
    panel(chest, CHEST, i ? satin : armour, {
      left: [[0, 0.2 + i * 0.05], [1, 0.15 + i * 0.05]],
      right: 1.12,
      bottom: [[0, y - 0.022], [1, y - 0.004]],
      top: [[0, y + 0.006], [1, y + 0.03]],
      lift: 0.002, depth: 0.009, bevel: 0.004,
    }, true);
  }
  // Flanks
  panel(chest, CHEST, satin, { left: 1.24, right: 1.95, bottom: [[0, -0.09], [1, -0.075]], top: [[0, 0.0], [1, 0.02]], depth: 0.009 }, true);
  panel(chest, CHEST, steel, { left: 1.3, right: 1.85, bottom: -0.128, top: -0.1, depth: 0.005, bevel: 0.002 }, true);
  // Collar yoke, sweeping from the neck to the shoulder
  panel(chest, CHEST, armour, { left: [[0, 0.5], [1, 0.3]], right: [[0, 1.42], [1, 1.35]], bottom: [[0, 0.124], [1, 0.122]], top: [[0, 0.168], [1, 0.158]], lift: 0.004, depth: 0.011, bevel: 0.005 }, true);
  // Back: shoulder blades, lower guard, exposed vertebrae
  panel(chest, CHEST, armour, { left: [[0, 1.95], [1, 1.75]], right: [[0, 2.86], [1, 2.9]], bottom: [[0, 0.01], [1, -0.045]], top: [[0, 0.12], [1, 0.145]], lift: 0.002, depth: 0.014, bevel: 0.007 }, true);
  panel(chest, CHEST, satin, { left: 2.1, right: 2.86, bottom: -0.125, top: [[0, -0.01], [1, -0.062]], depth: 0.009 }, true);
  for (let i = 0; i < 8; i++) {
    const p = CHEST(Math.PI, -0.13 + i * 0.036, 0.006);
    add(chest, box(0.034, 0.026, 0.018, 0.006), satin, { p: p.toArray() });
  }
  for (const side of [-1, 1]) {
    add(chest, trace(CHEST, [[side * 1.12, -0.015], [side * 0.6, -0.066], [side * 0.17, -0.076]], 0.008, 0.0017), glow);
    seam(chest, CHEST, [[side * 0.3, 0.022], [side * 0.62, 0.036], [side * 1.02, 0.03]], 0.0178);
    seam(chest, CHEST, [[side * 0.62, 0.036], [side * 0.58, -0.01], [side * 0.68, -0.042]], 0.0178);
    seam(chest, CHEST, [[side * 2.0, 0.05], [side * 2.4, 0.06], [side * 2.84, 0.04]], 0.0158);
    seam(chest, CHEST, [[side * 0.55, 0.143], [side * 0.9, 0.15], [side * 1.32, 0.136]], 0.0148);
    bolt(chest, CHEST, side * 0.5, 0.112, 0.018);
    bolt(chest, CHEST, side * 0.94, 0.02, 0.018);
    bolt(chest, CHEST, side * 2.0, 0.09, 0.016);
    // Cooling fins under the arm
    for (let i = 0; i < 4; i++)
      panel(chest, CHEST, rubber, { left: 1.32, right: 1.85, bottom: 0.03 + i * 0.016, top: 0.039 + i * 0.016, depth: 0.007, bevel: 0.002 }, false);
  }
  // Name plate, printed on the left breast
  const label = labelTexture("RC-01");
  if (label) {
    const decal = new THREE.MeshBasicMaterial({ name: "Decal", map: label, transparent: true, toneMapped: false, depthWrite: false, color: "#2a2d31" });
    materials.push(decal);
    textures.push(label);
    const points: THREE.Vector3[] = [];
    const uvs: number[] = [];
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 12; i++) {
        points.push(CHEST(0.36 + i * 0.024, -0.034 + j * 0.006, 0.0186));
        uvs.push(i / 11, j / 3);
      }
    }
    add(chest, gridGeometry(points, uvs, 12, 4), decal);
  }
  // Core: a small lit ring in a polished bezel - the one bright thing on the chest
  const core = CHEST(0, 0.012, 0.009);
  add(chest, cylinder(0.026, 0.012, 0.0235), satin, { p: [0, core.y, core.z], r: [HALF, 0, 0] });
  add(chest, ring(0.0235, 0.0026), polished, { p: [0, core.y, core.z + 0.006] });
  add(chest, ring(0.0155, 0.0021), glow, { p: [0, core.y, core.z + 0.0065] });
  add(chest, new THREE.SphereGeometry(0.011, 24, 12, 0, TAU, 0, HALF), polished, { p: [0, core.y, core.z + 0.004], r: [HALF, 0, 0], s: [1, 0.5, 1] });

  add(chest, new THREE.PlaneGeometry(0.13, 0.13), halo, { p: [0, core.y, core.z + 0.012] });

  // ---------------------------------------------------------------- waist
  // Three floating rings over a flexible column, with pistons at the sides.
  const WAIST = loft([
    [-0.03, 0.112, 0.088, 0.08, 2.5],
    [0.04, 0.1, 0.08, 0.073, 2.4],
    [0.1, 0.096, 0.077, 0.072, 2.4],
    [0.17, 0.106, 0.083, 0.078, 2.5],
  ]);
  add(spine, bodyGeometry(WAIST, -0.03, 0.17, -0.022), rubber);
  for (let i = 0; i < 9; i++) {
    const y = -0.018 + i * 0.021;
    add(spine, bodyGeometry(WAIST, y, y + 0.012, -0.015, 32), rubber);
  }
  for (let i = 0; i < 3; i++) {
    const y = 0.004 + i * 0.049;
    panel(spine, WAIST, satin, {
      left: -0.72 + i * 0.05, right: 0.72 - i * 0.05,
      bottom: [[0, y + 0.01], [0.5, y - 0.004], [1, y + 0.01]],
      top: [[0, y + 0.044], [0.5, y + 0.034], [1, y + 0.044]],
      lift: -0.006, depth: 0.014, bevel: 0.005,
    });
    panel(spine, WAIST, steel, {
      left: -0.6 + i * 0.05, right: 0.6 - i * 0.05,
      bottom: [[0, y + 0.038], [0.5, y + 0.028], [1, y + 0.038]],
      top: [[0, y + 0.041], [0.5, y + 0.031], [1, y + 0.041]],
      lift: 0.004, depth: 0.0052, bevel: 0.001,
    });
    panel(spine, WAIST, satin, { left: 2.3, right: 3.98, bottom: y, top: y + 0.034, lift: -0.008, depth: 0.012 });
  }
  for (const side of [-1, 1]) {
    piston(spine, [side * 0.096, -0.02, 0.03], [side * 0.104, 0.165, 0.034], 0.0095);
    piston(spine, [side * 0.094, -0.02, -0.034], [side * 0.1, 0.165, -0.034], 0.0095);
    add(spine, line([new THREE.Vector3(side * 0.03, -0.02, -0.07), new THREE.Vector3(side * 0.05, 0.07, -0.086), new THREE.Vector3(side * 0.03, 0.165, -0.078)], 0.0055), rubber);
  }

  // --------------------------------------------------------------- pelvis
  const PELVIS = loft([
    [-0.13, 0.045, 0.05, 0.05, 2.3],
    [-0.085, 0.1, 0.078, 0.08, 2.5],
    [-0.02, 0.14, 0.096, 0.094, 2.6],
    [0.03, 0.136, 0.095, 0.09, 2.6],
    [0.06, 0.118, 0.086, 0.08, 2.5],
  ]);
  add(hips, bodyGeometry(PELVIS, -0.13, 0.06, 0, 48), rubber);
  panel(hips, PELVIS, armour, { left: [[0, -0.16], [0.6, -0.42], [1, -0.55]], right: [[0, 0.16], [0.6, 0.42], [1, 0.55]], bottom: -0.105, top: [[0, 0.046], [0.5, 0.034], [1, 0.046]], lift: 0.001, depth: 0.012, bevel: 0.006 });
  panel(hips, PELVIS, satin, { left: [[0, 0.72], [1, 0.62]], right: 1.35, bottom: [[0, -0.045], [1, -0.02]], top: [[0, 0.048], [1, 0.052]], depth: 0.01 }, true);
  panel(hips, PELVIS, armour, { left: 1.48, right: 2.6, bottom: -0.03, top: 0.046, depth: 0.011 }, true);
  add(hips, trace(PELVIS, [[-0.5, 0.054], [0, 0.043], [0.5, 0.054]], 0.007, 0.0016), glow);

  // ----------------------------------------------------------------- neck
  add(neck, cylinder(0.034, 0.13, 0.031), rubber, { p: [0, 0.025, -0.004] });
  bellows(neck, 0.034, -0.02, 0.07, 6);
  add(neck, ring(0.058, 0.0075), satin, { p: [0, -0.012, -0.002], r: [HALF, 0, 0], s: [1.12, 1, 1] });
  add(neck, ring(0.0575, 0.0026), polished, { p: [0, -0.003, -0.002], r: [HALF, 0, 0], s: [1.12, 1, 1] });
  for (const side of [-1, 1]) {
    piston(neck, [side * 0.044, -0.015, 0.03], [side * 0.034, 0.075, 0.03], 0.0068);
    piston(neck, [side * 0.05, -0.015, -0.024], [side * 0.04, 0.085, -0.026], 0.0068);
  }

  // ----------------------------------------------------------------- head
  const HEAD = loft([
    [-0.108, 0.026, 0.062, 0.0, 2.6],
    [-0.095, 0.042, 0.076, 0.02, 2.6],
    [-0.062, 0.058, 0.086, 0.052, 2.5],
    [-0.02, 0.068, 0.0885, 0.082, 2.4],
    [0.03, 0.0735, 0.088, 0.097, 2.3],
    [0.07, 0.071, 0.08, 0.096, 2.2],
    [0.105, 0.057, 0.058, 0.079, 2.1],
    [0.13, 0.034, 0.03, 0.05, 2],
    [0.14, 0.004, 0.004, 0.006, 2],
  ]);
  const helmet = node("helmetShape", head);
  add(helmet, bodyGeometry(HEAD, -0.108, 0.14, 0, 56), rubber);
  // Eye band: dark glass from temple to temple, over the lenses
  const VISOR: Panel = {
    left: [[0, -1.0], [0.5, -1.2], [1, -1.24]],
    right: [[0, 1.0], [0.5, 1.2], [1, 1.24]],
    bottom: [[0, 0.002], [0.3, -0.016], [0.5, -0.006], [0.7, -0.016], [1, 0.002]],
    top: [[0, 0.036], [0.3, 0.036], [0.5, 0.028], [0.7, 0.036], [1, 0.036]],
    lift: 0.0015, depth: 0.0055, bevel: 0.006,
  };
  add(helmet, panelGeometry(HEAD, VISOR), glass, { name: "visor" });
  // Brow and crown: one shell each side of a graphite centre line
  panel(helmet, HEAD, armour, { left: [[0, 0.07], [1, 0.2]], right: [[0, 1.26], [1, 1.2]], bottom: [[0, 0.035], [0.3, 0.044], [1, 0.043]], top: 0.128, lift: 0.001, depth: 0.0115, bevel: 0.006 }, true);
  panel(helmet, HEAD, satin, { left: [[0, -0.05], [1, -0.16]], right: [[0, 0.05], [1, 0.16]], bottom: 0.036, top: 0.13, lift: 0.001, depth: 0.0095, bevel: 0.003 });
  panel(helmet, HEAD, armour, { left: 1.72, right: 3.05, bottom: -0.03, top: 0.124, lift: 0.001, depth: 0.0105, bevel: 0.006 }, true);
  panel(helmet, HEAD, satin, { left: 1.8, right: 2.9, bottom: -0.056, top: -0.036, lift: 0.001, depth: 0.007, bevel: 0.003 }, true);
  add(helmet, new THREE.SphereGeometry(0.03, 24, 10, 0, TAU, 0, HALF), satin, { p: [0, 0.129, -0.008], s: [0.85, 0.5, 1.2] });
  // Face: one smooth mask from cheek to cheek, a slim mouth line, a dark chin
  panel(helmet, HEAD, armour, {
    left: [[0, -0.95], [1, -1.32]],
    right: [[0, 0.95], [1, 1.32]],
    bottom: [[0, -0.052], [0.3, -0.083], [0.5, -0.09], [0.7, -0.083], [1, -0.052]],
    top: [[0, 0.0], [0.3, -0.018], [0.5, -0.0085], [0.7, -0.018], [1, 0.0]],
    lift: 0.001, depth: 0.0125, bevel: 0.007,
  });
  add(helmet, trace(HEAD, [[-0.24, -0.0655], [0, -0.0645], [0.24, -0.0655]], 0.0133, 0.0013), rubber);
  panel(helmet, HEAD, satin, { left: [[0, -0.26], [1, -0.4]], right: [[0, 0.26], [1, 0.4]], bottom: -0.107, top: [[0, -0.089], [0.5, -0.0945], [1, -0.089]], lift: 0.001, depth: 0.0105, bevel: 0.004 });
  panel(helmet, HEAD, satin, { left: [[0, 0.3], [1, 0.44]], right: [[0, 1.0], [1, 1.2]], bottom: [[0, -0.107], [1, -0.08]], top: [[0, -0.092], [1, -0.062]], lift: 0.001, depth: 0.008, bevel: 0.004 }, true);
  for (const side of [-1, 1]) {
    seam(helmet, HEAD, [[side * 0.5, 0.05], [side * 0.55, 0.085], [side * 0.5, 0.118]], 0.0123);
    seam(helmet, HEAD, [[side * 1.9, 0.05], [side * 2.4, 0.06], [side * 2.95, 0.04]], 0.0113);
    seam(helmet, HEAD, [[side * 0.4, -0.018], [side * 0.36, -0.04], [side * 0.47, -0.081]], 0.0133);
    // A light line under each cheekbone
    add(helmet, trace(HEAD, [[side * 0.52, -0.0885], [side * 0.75, -0.0775], [side * 1.02, -0.0595]], 0.0095, 0.0011), glow);
  }
  for (const side of [-1, 1]) {
    // Audio discs at the temples
    const x = side * 0.077;
    add(helmet, cylinder(0.028, 0.014, 0.025), satin, { p: [x, 0.0, -0.012], r: [0, 0, side * -HALF] });
    add(helmet, ring(0.0245, 0.0018), polished, { p: [x + side * 0.007, 0.0, -0.012], r: [0, HALF, 0] });
    add(helmet, cylinder(0.014, 0.008, 0.0125), steel, { p: [x + side * 0.008, 0.0, -0.012], r: [0, 0, side * -HALF] });
    add(helmet, ring(0.0185, 0.0013), glow, { p: [x + side * 0.0078, 0.0, -0.012], r: [0, HALF, 0] });
    // Lenses behind the glass: slim, slightly hooded, turned with the face
    const u = side * 0.36;
    const lens = node(`eye${side < 0 ? "L" : "R"}`, helmet);
    lens.position.copy(HEAD(u, 0.0125, 0.003));
    const facing = HEAD(u, 0.0125, 0.02).sub(lens.position);
    lens.rotation.set(0, Math.atan2(facing.x, facing.z), side * 0.1, "YXZ");
    add(lens, new THREE.CapsuleGeometry(0.0031, 0.019, 6, 16), eye, { r: [0, 0, HALF], s: [1, 1, 0.5] });
    add(lens, new THREE.PlaneGeometry(0.075, 0.05), halo, { p: [0, 0, 0.012] });
  }
  add(helmet, new THREE.CapsuleGeometry(0.0011, 0.024, 4, 8), eye, { p: HEAD(0, -0.0645, 0.0142).toArray(), r: [0, 0, HALF], name: "voiceBar" });
  // Hologram portrait: a skin just outside the visor, for the introduction
  const faceColumns = 28;
  const faceRows = 20;
  const facePoints: THREE.Vector3[] = [];
  const faceUvs: number[] = [];
  for (let j = 0; j <= faceRows; j++) {
    for (let i = 0; i <= faceColumns; i++) {
      facePoints.push(HEAD(-1.02 + (2.04 * i) / faceColumns, -0.09 + (0.17 * j) / faceRows, 0.0165));
      faceUvs.push(i / faceColumns, j / faceRows);
    }
  }
  add(helmet, gridGeometry(facePoints, faceUvs, faceColumns + 1, faceRows + 1), face, { name: "hologramFace" }).castShadow = false;

  // ------------------------------------------------------------------ arms
  const SHOULDER = loft([
    [-0.088, 0.05, 0.05, 0.05, 2.2],
    [-0.05, 0.063, 0.064, 0.062, 2.3],
    [0.0, 0.068, 0.07, 0.068, 2.3],
    [0.036, 0.06, 0.062, 0.06, 2.2],
    [0.062, 0.036, 0.038, 0.037, 2],
    [0.071, 0.004, 0.004, 0.004, 2],
  ]);
  const UPPER_ARM = loft([
    [-0.272, 0.028, 0.03, 0.03, 2.4],
    [-0.23, 0.037, 0.039, 0.039, 2.6],
    [-0.15, 0.046, 0.049, 0.048, 2.6],
    [-0.06, 0.05, 0.053, 0.052, 2.4],
  ]);
  const FOREARM = loft([
    [-0.262, 0.025, 0.021, 0.021, 2.5],
    [-0.21, 0.031, 0.027, 0.027, 2.8],
    [-0.12, 0.041, 0.038, 0.037, 2.8],
    [-0.055, 0.043, 0.041, 0.04, 2.6],
    [-0.025, 0.036, 0.034, 0.034, 2.4],
  ]);
  for (const side of [-1, 1] as const) {
    const n = side < 0 ? "L" : "R";
    const out = side * HALF;
    /** Panels are described for the +x arm and mirrored for the other. */
    const own = (shape: Panel) => (side > 0 ? shape : mirror(shape));
    const shoulder = node(`shoulder${n}`, chest, side * 0.23, 0.075, 0);
    // Ball joint on a stub axle
    add(shoulder, cylinder(0.04, 0.09, 0.034), rubber, { p: [side * -0.055, -0.012, 0], r: [0, 0, side * HALF] });
    add(shoulder, ring(0.043, 0.006), steel, { p: [side * -0.05, -0.012, 0], r: [0, HALF, 0] });
    add(shoulder, new THREE.SphereGeometry(0.047, 32, 20), steel, { p: [side * -0.002, -0.022, 0] });

    const upperArm = node(`upperArm${n}`, shoulder, side * 0.015, -0.03, 0);
    upperArm.rotation.z = side * 0.13;
    // Deltoid: two overlapping shells
    panel(upperArm, SHOULDER, armour, own({ left: HALF - 1.5, right: HALF + 1.5, bottom: [[0, -0.022], [0.5, -0.05], [1, -0.022]], top: 0.058, lift: 0.002, depth: 0.011, bevel: 0.007 }));
    add(upperArm, new THREE.SphereGeometry(0.044, 32, 12, 0, TAU, 0, HALF), armour, { p: [0, 0.052, 0], s: [1, 0.42, 1.02] });
    panel(upperArm, SHOULDER, satin, own({ left: HALF - 1.15, right: HALF + 1.15, bottom: [[0, -0.062], [0.5, -0.086], [1, -0.062]], top: [[0, -0.03], [0.5, -0.057], [1, -0.03]], lift: 0.001, depth: 0.008, bevel: 0.004 }));
    add(upperArm, trace(SHOULDER, [[out - 1.3, -0.029], [out, -0.0535], [out + 1.3, -0.029]], 0.0045, 0.0015), glow);

    add(upperArm, bodyGeometry(UPPER_ARM, -0.272, -0.04, -0.004, 32), rubber);
    panel(upperArm, UPPER_ARM, armour, own({ left: HALF - 1.0, right: HALF + 1.0, bottom: [[0, -0.21], [0.5, -0.238], [1, -0.21]], top: [[0, -0.062], [0.5, -0.084], [1, -0.062]], depth: 0.009, bevel: 0.005 }));
    panel(upperArm, UPPER_ARM, satin, own({ left: -0.95, right: 0.42, bottom: -0.2, top: -0.06, depth: 0.006 }));
    panel(upperArm, UPPER_ARM, satin, own({ left: 2.75, right: 4.1, bottom: -0.215, top: -0.06, depth: 0.007 }));
    seam(upperArm, UPPER_ARM, [[out - 0.8, -0.15], [out, -0.165], [out + 0.8, -0.15]], 0.0099);
    piston(upperArm, [side * -0.012, -0.262, 0.036], [side * -0.012, -0.196, 0.044], 0.006);
    bolt(upperArm, UPPER_ARM, out, -0.115, 0.0105);

    const elbow = node(`elbow${n}`, upperArm, 0, -0.3, 0);
    // Hinge: axle, two cheek plates, a lit ring on the outside
    add(elbow, cylinder(0.026, 0.07), steel, { r: [0, 0, HALF] });
    for (const cheek of [-1, 1]) {
      add(elbow, cylinder(0.034, 0.011, 0.031), satin, { p: [cheek * 0.037, 0, 0], r: [0, 0, cheek * -HALF] });
      add(elbow, box(0.009, 0.06, 0.036, 0.004), armour, { p: [cheek * 0.034, 0.028, 0] });
      add(elbow, ring(0.027, 0.0017), polished, { p: [cheek * 0.0425, 0, 0], r: [0, HALF, 0] });
    }
    add(elbow, ring(0.0175, 0.0016), glow, { p: [side * 0.0432, 0, 0], r: [0, HALF, 0] });
    add(elbow, cylinder(0.009, 0.006, 0.008), polished, { p: [side * 0.043, 0, 0], r: [0, 0, side * -HALF] });

    const forearm = node(`forearm${n}`, elbow, 0, -0.01, 0);
    forearm.rotation.x = -0.14;
    add(forearm, bodyGeometry(FOREARM, -0.262, -0.012, -0.003, 32), rubber);
    panel(forearm, FOREARM, armour, own({ left: [[0, 0.62], [1, 0.5]], right: [[0, 2.5], [1, 2.7]], bottom: [[0, -0.225], [0.5, -0.24], [1, -0.225]], top: [[0, -0.04], [0.5, -0.056], [1, -0.04]], depth: 0.011, bevel: 0.006 }));
    panel(forearm, FOREARM, satin, own({ left: [[0, -0.9], [1, -1.0]], right: [[0, 0.5], [1, 0.38]], bottom: -0.215, top: -0.05, depth: 0.008 }));
    panel(forearm, FOREARM, satin, own({ left: 2.85, right: 5.1, bottom: -0.2, top: -0.06, depth: 0.007 }));
    // A single long light, set into the outer plate
    add(forearm, trace(FOREARM, [[out, -0.21], [out, -0.15], [out, -0.09]], 0.0122, 0.0022), glow);
    seam(forearm, FOREARM, [[side * 0.66, -0.12], [side * 1.0, -0.135], [side * 1.36, -0.125]], 0.0119);
    for (const y of [-0.222, -0.075]) bolt(forearm, FOREARM, out, y, 0.0125, 0.0028);
    add(forearm, ring(0.0255, 0.0032, 32), polished, { p: [0, -0.262, 0], r: [HALF, 0, 0], s: [1.06, 0.92, 1] });
    bellows(forearm, 0.02, -0.288, -0.264, 3);

    const hand = node(`hand${n}`, forearm, 0, -0.284, 0);
    hand.rotation.y = side * 1.05; // backs of the hands turned outward, at rest
    add(hand, box(0.066, 0.074, 0.022, 0.009), rubber, { p: [0, -0.042, 0] });
    add(hand, box(0.058, 0.05, 0.01, 0.0045), armour, { p: [0, -0.034, 0.0125] });
    add(hand, box(0.03, 0.026, 0.004, 0.0018), satin, { p: [0, -0.032, 0.0185] });
    add(hand, box(0.062, 0.011, 0.018, 0.005), steel, { p: [0, -0.068, 0.006] });
    /** Finger segment pair hung on two knuckle groups that curl together. */
    const finger = (base: THREE.Object3D, tip: THREE.Object3D, x: number, length: number) => {
      add(base, cylinder(0.0078, 0.0125, 0.0078, 16), steel, { p: [x, 0, 0], r: [0, 0, HALF] });
      add(base, box(0.0128, length, 0.0135, 0.0045), satin, { p: [x, -length / 2 - 0.002, 0] });
      add(base, box(0.0105, length * 0.62, 0.0045, 0.002), armour, { p: [x, -length / 2 - 0.002, 0.0075] });
      add(tip, cylinder(0.0066, 0.0118, 0.0066, 16), steel, { p: [x, 0, 0], r: [0, 0, HALF] });
      add(tip, box(0.0115, length * 0.56, 0.0118, 0.004), satin, { p: [x, -length * 0.28 - 0.002, 0] });
      add(tip, new THREE.CapsuleGeometry(0.0055, length * 0.34, 4, 12), rubber, { p: [x, -length * 0.76, 0.0004] });
    };
    const knuckles = (name: string) => {
      const base = node(`${name}${n}`, hand, 0, -0.082, 0.001);
      const tip = node(`${name}Tip${n}`, base, 0, -0.04, 0);
      base.rotation.x = 0.22;
      tip.rotation.x = 0.34;
      return [base, tip] as const;
    };
    const [indexBase, indexTip] = knuckles("index");
    finger(indexBase, indexTip, side * -0.0252, 0.038);
    const [restBase, restTip] = knuckles("fingers");
    finger(restBase, restTip, side * -0.0084, 0.039);
    finger(restBase, restTip, side * 0.0084, 0.038);
    finger(restBase, restTip, side * 0.0252, 0.035);
    const thumb = node(`thumb${n}`, hand, side * -0.034, -0.034, -0.004);
    thumb.rotation.set(0.35, 0, side * -0.55);
    add(thumb, new THREE.SphereGeometry(0.0095, 16, 12), steel);
    add(thumb, box(0.013, 0.032, 0.014, 0.0045), satin, { p: [0, -0.019, 0] });
    add(thumb, new THREE.CapsuleGeometry(0.0062, 0.017, 4, 12), rubber, { p: [side * 0.003, -0.047, 0], r: [0, 0, side * 0.25] });
  }

  // ------------------------------------------------------------------ legs
  const THIGH = loft([
    [-0.4, 0.046, 0.05, 0.048, 2.5],
    [-0.3, 0.061, 0.066, 0.062, 2.6],
    [-0.15, 0.075, 0.08, 0.077, 2.5],
    [-0.02, 0.076, 0.08, 0.08, 2.4],
  ]);
  const SHIN = loft([
    [-0.375, 0.034, 0.036, 0.038, 2.4],
    [-0.25, 0.043, 0.046, 0.053, 2.6],
    [-0.13, 0.053, 0.052, 0.064, 2.6],
    [-0.03, 0.045, 0.046, 0.048, 2.4],
  ]);
  for (const side of [-1, 1] as const) {
    const n = side < 0 ? "L" : "R";
    const out = side * HALF;
    const own = (shape: Panel) => (side > 0 ? shape : mirror(shape));
    const hip = node(`hip${n}`, hips, side * 0.095, -0.06, 0);
    hip.rotation.z = side * 0.035;
    add(hip, new THREE.SphereGeometry(0.066, 28, 18), steel);

    const thigh = node(`thigh${n}`, hip, 0, 0, 0);
    add(thigh, bodyGeometry(THIGH, -0.4, -0.02, -0.004), rubber);
    panel(thigh, THIGH, armour, own({ left: [[0, -0.7], [1, -0.5]], right: [[0, 0.72], [1, 0.86]], bottom: [[0, -0.35], [0.5, -0.372], [1, -0.35]], top: [[0, -0.09], [1, -0.05]], depth: 0.012, bevel: 0.007 }));
    panel(thigh, THIGH, satin, own({ left: 0.95, right: 2.2, bottom: -0.34, top: [[0, -0.05], [1, -0.035]], depth: 0.01 }));
    panel(thigh, THIGH, armour, own({ left: 2.35, right: 4.2, bottom: -0.33, top: -0.08, depth: 0.01 }));
    seam(thigh, THIGH, [[side * -0.5, -0.2], [side * 0.1, -0.225], [side * 0.74, -0.2]], 0.0128);
    add(thigh, trace(THIGH, [[out, -0.3], [out, -0.2], [out, -0.12]], 0.0112, 0.0022), glow);

    const knee = node(`knee${n}`, thigh, 0, -0.44, 0);
    add(knee, cylinder(0.034, 0.094), steel, { r: [0, 0, HALF] });
    for (const cheek of [-1, 1]) {
      add(knee, cylinder(0.042, 0.012, 0.039), satin, { p: [cheek * 0.05, 0, 0], r: [0, 0, cheek * -HALF] });
      add(knee, box(0.01, 0.09, 0.046, 0.004), armour, { p: [cheek * 0.046, 0.04, 0] });
      add(knee, ring(0.032, 0.002), polished, { p: [cheek * 0.0565, 0, 0], r: [0, HALF, 0] });
    }
    add(knee, box(0.07, 0.085, 0.03, 0.014), armour, { p: [0, 0.004, 0.044] });

    const shin = node(`shin${n}`, knee, 0, -0.01, 0);
    add(shin, bodyGeometry(SHIN, -0.375, -0.02, -0.004), rubber);
    panel(shin, SHIN, armour, own({ left: -0.85, right: 0.85, bottom: [[0, -0.335], [0.5, -0.355], [1, -0.335]], top: [[0, -0.05], [0.5, -0.075], [1, -0.05]], depth: 0.012, bevel: 0.006 }));
    panel(shin, SHIN, satin, own({ left: 2.1, right: 4.18, bottom: -0.27, top: -0.06, depth: 0.011 }));
    panel(shin, SHIN, satin, own({ left: 1.02, right: 1.95, bottom: -0.31, top: -0.07, depth: 0.008 }));
    piston(shin, [0, -0.375, -0.034], [0, -0.28, -0.054], 0.008);

    const foot = node(`foot${n}`, shin, 0, -0.41, 0);
    add(foot, new THREE.SphereGeometry(0.036, 24, 16), steel, { p: [0, 0.02, 0] });
    add(foot, box(0.092, 0.05, 0.15, 0.022), armour, { p: [0, -0.024, 0.02] });
    add(foot, box(0.088, 0.036, 0.085, 0.017), satin, { p: [0, -0.034, 0.118] });
    add(foot, box(0.1, 0.018, 0.245, 0.008), rubber, { p: [0, -0.061, 0.042] });
  }

  if (occlusion) {
    const colours = geometries.map((g) => g.getAttribute("color") as THREE.BufferAttribute);
    if (colours.reduce((sum, c) => sum + c.count, 0) === occlusion.length) {
      let at = 0;
      for (const colour of colours) {
        for (let i = 0; i < colour.count; i++) {
          const light = colour.getX(i) * (occlusion[at++] / 255);
          colour.setXYZ(i, light, light, light);
        }
      }
    }
  }

  return {
    root,
    clips: [buildIdleClip(root)],
    glow,
    eye,
    halo,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

/** A 4 s seamless idle: breathing, a slow look-around, weight shift, arm sway. */
function buildIdleClip(root: THREE.Object3D): THREE.AnimationClip {
  const duration = 4;
  const steps = 16;
  const times = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * duration);
  const tracks: THREE.KeyframeTrack[] = [];

  const rotTrack = (name: string, fn: (phase: number) => [number, number, number]) => {
    const obj = root.getObjectByName(name);
    if (!obj) return;
    const base = obj.rotation.clone();
    const values: number[] = [];
    for (const t of times) {
      const [x, y, z] = fn((t / duration) * TAU);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(base.x + x, base.y + y, base.z + z));
      values.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values));
  };

  rotTrack("spine", (p) => [Math.sin(p) * 0.012, 0, 0]);
  rotTrack("chest", (p) => [Math.sin(p) * 0.018, Math.sin(p) * 0.02, 0]);
  rotTrack("head", (p) => [Math.sin(p * 2) * 0.025, Math.sin(p) * 0.2, 0]);
  rotTrack("hips", (p) => [0, 0, Math.sin(p) * 0.01]);
  rotTrack("upperArmL", (p) => [Math.sin(p) * 0.04, 0, Math.sin(p) * 0.02]);
  rotTrack("upperArmR", (p) => [-Math.sin(p) * 0.04, 0, Math.sin(p) * 0.02]);
  rotTrack("forearmL", (p) => [Math.sin(p + 0.6) * 0.035, 0, 0]);
  rotTrack("forearmR", (p) => [-Math.sin(p + 0.6) * 0.035, 0, 0]);

  return new THREE.AnimationClip("Idle", duration, tracks);
}
