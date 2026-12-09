import * as THREE from 'three';

/** Libera geometrias, materiais e TODAS as texturas (map, normalMap, emissiveMap...) de uma subárvore. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    if ((o as THREE.Light).isLight) { (o as THREE.Light).dispose(); return; } // inclui o shadow map
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as (THREE.Material | undefined)[];
    for (const mat of mats) {
      if (!mat) continue;
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
      mat.dispose();
    }
  });
}
