import * as THREE from "three";

/**
 * The reflections on RC-01's armour: a dark studio with large softboxes, as
 * products are photographed. Curved metal shows whatever surrounds it, so
 * this matters more to how expensive it looks than the direct lights do.
 */
export function studioEnvironment(renderer: THREE.WebGLRenderer, rim: string, edge: string): THREE.Texture {
  const scene = new THREE.Scene();
  const disposables: { dispose: () => void }[] = [];
  const softbox = (color: string, power: number, w: number, h: number, position: [number, number, number]) => {
    const geometry = new THREE.PlaneGeometry(w, h);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.set(color).multiplyScalar(power);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
    disposables.push(geometry, material);
  };
  const roomGeometry = new THREE.SphereGeometry(12, 24, 16);
  const roomMaterial = new THREE.MeshBasicMaterial({ color: "#1c1f24", side: THREE.BackSide });
  scene.add(new THREE.Mesh(roomGeometry, roomMaterial));
  disposables.push(roomGeometry, roomMaterial);

  softbox("#ffffff", 9, 6, 3, [1.5, 7, 3.5]); // overhead key
  softbox("#ffffff", 8, 1.4, 7, [6, 1.5, 4]); // tall strip, camera right
  softbox("#ffffff", 5, 1, 7, [-6, 1, 4.5]); // narrow strip, camera left
  softbox(rim, 6, 2, 7, [-6, 1, -4]); // coloured rims from behind
  softbox(edge, 2.2, 1, 6, [6.5, 0, -3.5]);
  softbox("#ffffff", 1, 8, 3, [0, -5, 3]); // floor bounce

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  disposables.forEach((d) => d.dispose());
  return texture;
}
