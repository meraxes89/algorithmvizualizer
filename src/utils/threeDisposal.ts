import type { Material, Mesh, Object3D } from 'three';

// Helper utility to recursively dispose Three.js scene graphs, geometries, materials, and textures
export function disposeScene(scene: Object3D | null): void {
  if (!scene) return;

  scene.traverse((object) => {
    if (!(object as { isMesh?: boolean }).isMesh) return;

    const mesh = object as Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }

    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((mat) => disposeMaterial(mat));
      } else {
        disposeMaterial(mesh.material);
      }
    }
  });
}

function disposeMaterial(material: Material): void {
  if (!material) return;

  // Dispose textures
  const record = material as unknown as Record<string, unknown>;
  Object.keys(record).forEach((prop) => {
    const value = record[prop] as { dispose?: unknown } | null;
    if (value && typeof value.dispose === 'function') {
      value.dispose();
    }
  });

  material.dispose();
}
