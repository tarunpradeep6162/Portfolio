import * as THREE from "three";

/**
 * Offline soft shadowing for RC-01's body: how much of the surroundings each
 * vertex can see, measured by looking at the model from many directions and
 * comparing depths. Run by scripts/export-avatar.mjs, never on the site.
 * Returns one byte per vertex, in buildAvatar's build order.
 */
export function bakeOcclusion(renderer: THREE.WebGLRenderer, root: THREE.Object3D, directions = 160): Uint8Array {
  const SIZE = 1024;
  const HALF_SPAN = 1.05;
  const BIAS = 0.0025;
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  const hidden: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes.push(mesh);
    if ((mesh.material as THREE.Material).transparent && mesh.visible) hidden.push(mesh);
  });
  hidden.forEach((m) => (m.visible = false));
  meshes.sort((a, b) => a.userData.order - b.userData.order);

  const counts = meshes.map((m) => m.geometry.getAttribute("position").count);
  const total = counts.reduce((a, b) => a + b, 0);
  const points = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let at = 0;
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute("position");
    const normal = mesh.geometry.getAttribute("normal");
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < position.count; i++, at++) {
      const n = v.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize().clone();
      n.toArray(normals, at * 3);
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).addScaledVector(n, BIAS).toArray(points, at * 3);
    }
  }

  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.FloatType });
  const depth = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: "void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader: "void main(){gl_FragColor=vec4(gl_FragCoord.z);}",
  });
  const scene = new THREE.Scene();
  const parent = root.parent;
  scene.add(root);
  scene.overrideMaterial = depth;
  const camera = new THREE.OrthographicCamera(-HALF_SPAN, HALF_SPAN, HALF_SPAN, -HALF_SPAN, 0.1, 5.9);
  const centre = new THREE.Vector3(0, 0.93, 0);
  const pixels = new Float32Array(SIZE * SIZE * 4);
  const seen = new Float32Array(total);
  const possible = new Float32Array(total);
  const clear = renderer.getClearColor(new THREE.Color());
  const clearAlpha = renderer.getClearAlpha();
  renderer.setClearColor("#ffffff", 1);

  for (let k = 0; k < directions; k++) {
    // Evenly spread over the sphere (golden spiral).
    const y = 1 - (2 * (k + 0.5)) / directions;
    const ring = Math.sqrt(1 - y * y);
    const turn = k * Math.PI * (3 - Math.sqrt(5));
    const d = new THREE.Vector3(ring * Math.cos(turn), y, ring * Math.sin(turn));
    camera.position.copy(centre).addScaledVector(d, 3);
    camera.lookAt(centre);
    camera.updateMatrixWorld();
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
    const e = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    for (let i = 0; i < total; i++) {
      const a = i * 3;
      const facing = normals[a] * d.x + normals[a + 1] * d.y + normals[a + 2] * d.z;
      if (facing <= 0.02) continue;
      const px = points[a];
      const py = points[a + 1];
      const pz = points[a + 2];
      const x = Math.min(SIZE - 1, Math.max(0, Math.floor(((e[0] * px + e[4] * py + e[8] * pz + e[12]) * 0.5 + 0.5) * SIZE)));
      const row = Math.min(SIZE - 1, Math.max(0, Math.floor(((e[1] * px + e[5] * py + e[9] * pz + e[13]) * 0.5 + 0.5) * SIZE)));
      const z = (e[2] * px + e[6] * py + e[10] * pz + e[14]) * 0.5 + 0.5;
      possible[i] += facing;
      if (z <= pixels[(row * SIZE + x) * 4] + 0.0004) seen[i] += facing;
    }
  }

  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, clearAlpha);
  target.dispose();
  depth.dispose();
  scene.overrideMaterial = null;
  if (parent) parent.add(root);
  else scene.remove(root);
  hidden.forEach((m) => (m.visible = true));
  // Never fully black: some light always bounces in.
  return Uint8Array.from(seen, (s, i) => Math.round(255 * (possible[i] ? 0.1 + 0.9 * (s / possible[i]) ** 1.25 : 1)));
}
