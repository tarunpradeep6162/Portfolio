#!/usr/bin/env node
/**
 * Exports Tarun's armoured avatar (lib/avatar/buildAvatar.ts) to:
 *   public/avatar/tarun-armour.glb     - glTF binary with the "Idle" clip
 *   public/avatar/renders/{front,three-quarter,side,back}.png
 *   public/rc01/occlusion.bin          - baked soft shadows, one byte per vertex
 *   public/rc01/portrait.webp          - the round head-and-shoulders portrait
 *   public/rc01/bust.webp              - cut-out still for phones and devices without 3D
 *
 * Runs the real three.js builder + GLTFExporter inside headless Chromium
 * (the exporter needs browser APIs), serving the repo over a tiny local
 * HTTP server with an import map for three.
 *
 *   node scripts/export-avatar.mjs
 *   CHROMIUM_PATH=/path/to/chrome node scripts/export-avatar.mjs
 */
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import ts from "typescript";
import { chromium } from "@playwright/test";

const ROOT = process.cwd();
const OUT = join(ROOT, "public/avatar");
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".webp": "image/webp", ".html": "text/html" };

const transpile = async (file) =>
  ts.transpileModule(await readFile(join(ROOT, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const modules = {
  "/__builder.js": await transpile("lib/avatar/buildAvatar.ts"),
  "/__bake.js": await transpile("lib/avatar/bakeOcclusion.ts"),
  "/__studio.js": await transpile("lib/avatar/studio.ts"),
};

const page = `<!doctype html><html><body style="margin:0">
<script type="importmap">{"imports":{
  "three":"/node_modules/three/build/three.module.js",
  "three/examples/jsm/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { buildAvatar } from "/__builder.js";
import { studioEnvironment } from "/__studio.js";
import { bakeOcclusion } from "/__bake.js";

const faceTexture = await new THREE.TextureLoader().loadAsync("/public/rc01/face-holo.webp");
faceTexture.colorSpace = THREE.SRGBColorSpace;
faceTexture.flipY = true;
const bare = buildAvatar();
const occlusion = bakeOcclusion(new THREE.WebGLRenderer(), bare.root);
bare.dispose();
window.__occlusion = btoa(Array.from(occlusion, (b) => String.fromCharCode(b)).join(""));
const avatar = buildAvatar({ faceTexture, occlusion });
// The hologram is only for the live introduction; stills show the visor.
avatar.root.getObjectByName("hologramFace").visible = false;
avatar.root.getObjectByName("voiceBar").visible = false;
avatar.eye.emissive.set("#dcff8a");

// ---- Character-sheet renders
const W = 700, H = 1050;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
renderer.setSize(W, H); renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#0b0f14");
scene.environment = studioEnvironment(renderer, "#5b9be6", "#c9ff39");
const key = new THREE.DirectionalLight("#ffffff", 2.2); key.position.set(2, 4, 3); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -1; key.shadow.camera.right = 1; key.shadow.camera.top = 2; key.shadow.camera.bottom = -0.2;
scene.add(key, new THREE.DirectionalLight("#5b9be6", 2.8).translateX(-3).translateY(2).translateZ(-2), new THREE.DirectionalLight("#c9ff39", 0.9).translateX(3).translateZ(-2));
scene.add(new THREE.AmbientLight("#ffffff", 0.25));
const floor = new THREE.Mesh(new THREE.CircleGeometry(0.9, 64), new THREE.ShadowMaterial({ opacity: 0.45 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.5, 64), new THREE.MeshBasicMaterial({ color: "#d8ff4f", transparent: true, opacity: 0.06 }));
glowDisc.rotation.x = -Math.PI / 2; glowDisc.position.y = 0.002; scene.add(glowDisc);
scene.add(avatar.root);
const camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 50);
const views = { front: 0, "three-quarter": -Math.PI / 4.5, side: -Math.PI / 2, back: Math.PI };
window.__renders = {};
for (const [name, angle] of Object.entries(views)) {
  avatar.root.rotation.y = angle;
  camera.position.set(0, 1.0, 5.0); camera.lookAt(0, 0.93, 0);
  renderer.render(scene, camera);
  window.__renders[name] = renderer.domElement.toDataURL("image/png");
}
// ---- Stills for the companion panel
floor.visible = glowDisc.visible = false;
avatar.root.rotation.y = -0.3;
avatar.root.getObjectByName("head").rotation.y = 0.12;
key.shadow.normalBias = 0.004; key.shadow.bias = -0.0005;
const still = (w, h, y, span, background, exposure = 1.15) => {
  renderer.toneMappingExposure = exposure;
  scene.background = background ? new THREE.Color(background) : null;
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(w, h);
  const lens = new THREE.PerspectiveCamera(24, w / h, 0.1, 50);
  lens.position.set(0, y + 0.03, span / 2 / Math.tan(Math.PI / 15));
  lens.lookAt(0, y, 0);
  renderer.render(scene, lens);
  return renderer.domElement.toDataURL("image/webp", 0.9);
};
window.__stills = {
  portrait: still(320, 320, 1.665, 0.35, "#1d4478", 1.7),
  bust: still(1000, 800, 1.5, 0.72, null),
};
// ---- GLB, last: glTF has no additive bloom, and the exporter can't pack the
// generated grain texture, so both are left out of the file.
avatar.root.rotation.y = 0;
avatar.root.getObjectByName("head").rotation.y = 0;
avatar.root.traverse((o) => {
  if (!o.isMesh) return;
  if (o.material === avatar.halo) o.visible = false;
  if (o.material.roughnessMap) o.material.roughnessMap = null;
});
const glb = await new GLTFExporter().parseAsync(avatar.root, { binary: true, animations: avatar.clips, onlyVisible: true });
const bytes = new Uint8Array(glb);
let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
window.__glb = btoa(bin);
window.__done = true;
</script></body></html>`;

const server = createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (url === "/") return res.end(page);
  if (modules[url]) {
    res.setHeader("content-type", "text/javascript");
    return res.end(modules[url]);
  }
  const file = normalize(join(ROOT, url));
  if (!file.startsWith(ROOT)) return res.writeHead(403).end();
  try {
    const body = await readFile(file);
    res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, r));
const { port } = server.address();

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const tab = await browser.newPage();
tab.on("pageerror", (e) => {
  console.error("page error:", e.message);
  process.exit(1);
});
await tab.goto(`http://localhost:${port}/`);
await tab.waitForFunction(() => window.__done === true, null, { timeout: 180_000 });
const { glb, renders, stills, occlusion } = await tab.evaluate(() => ({ glb: window.__glb, renders: window.__renders, stills: window.__stills, occlusion: window.__occlusion }));

await mkdir(join(OUT, "renders"), { recursive: true });
await writeFile(join(OUT, "tarun-armour.glb"), Buffer.from(glb, "base64"));
for (const [name, dataUrl] of Object.entries(renders)) {
  await writeFile(join(OUT, "renders", `${name}.png`), Buffer.from(dataUrl.split(",")[1], "base64"));
}
await writeFile(join(ROOT, "public/rc01/occlusion.bin"), Buffer.from(occlusion, "base64"));
for (const [name, dataUrl] of Object.entries(stills)) {
  await writeFile(join(ROOT, "public/rc01", `${name}.webp`), Buffer.from(dataUrl.split(",")[1], "base64"));
}
console.log(`wrote public/avatar/tarun-armour.glb (${Math.round(Buffer.from(glb, "base64").length / 1024)} KB) + ${Object.keys(renders).length} renders`);
await browser.close();
server.close();
