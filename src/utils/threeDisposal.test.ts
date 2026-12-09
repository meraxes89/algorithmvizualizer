import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { disposeScene } from './threeDisposal';

describe('disposeScene', () => {
  it('disposes geometries, materials and textures across nested meshes, including shared geometry and material arrays', () => {
    const scene = new THREE.Scene();

    const sharedGeometry = new THREE.BoxGeometry(1, 1, 1);
    const texture = new THREE.Texture();
    const material = new THREE.MeshBasicMaterial({ map: texture });
    const mesh = new THREE.Mesh(sharedGeometry, material);
    scene.add(mesh);

    const group = new THREE.Group();
    const textureA = new THREE.Texture();
    const textureB = new THREE.Texture();
    const materialA = new THREE.MeshBasicMaterial({ map: textureA });
    const materialB = new THREE.MeshBasicMaterial({ map: textureB });
    const nestedMesh = new THREE.Mesh(sharedGeometry, [
      materialA,
      materialB,
    ]);
    group.add(nestedMesh);
    scene.add(group);

    const geometrySpy = vi.spyOn(sharedGeometry, 'dispose');
    const materialSpy = vi.spyOn(material, 'dispose');
    const textureSpy = vi.spyOn(texture, 'dispose');
    const materialASpy = vi.spyOn(materialA, 'dispose');
    const materialBSpy = vi.spyOn(materialB, 'dispose');
    const textureASpy = vi.spyOn(textureA, 'dispose');
    const textureBBSpy = vi.spyOn(textureB, 'dispose');

    disposeScene(scene);

    // Shared geometry is disposed once per mesh that uses it.
    expect(geometrySpy).toHaveBeenCalledTimes(2);
    expect(materialSpy).toHaveBeenCalledTimes(1);
    expect(textureSpy).toHaveBeenCalledTimes(1);
    expect(materialASpy).toHaveBeenCalledTimes(1);
    expect(materialBSpy).toHaveBeenCalledTimes(1);
    expect(textureASpy).toHaveBeenCalledTimes(1);
    expect(textureBBSpy).toHaveBeenCalledTimes(1);
  });

  it('does not throw for a null scene', () => {
    expect(() => disposeScene(null)).not.toThrow();
  });

  it('traverses a scene with no meshes without disposing anything', () => {
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    const child = new THREE.Object3D();
    group.add(child);
    scene.add(group);
    scene.add(new THREE.AmbientLight());

    // A mesh that is not part of the scene must stay untouched.
    const detachedGeometry = new THREE.BoxGeometry(1, 1, 1);
    const detachedMaterial = new THREE.MeshBasicMaterial();
    const detachedTexture = new THREE.Texture();
    detachedMaterial.map = detachedTexture;
    const detachedMesh = new THREE.Mesh(
      detachedGeometry,
      detachedMaterial
    );

    const geometrySpy = vi.spyOn(detachedGeometry, 'dispose');
    const materialSpy = vi.spyOn(detachedMaterial, 'dispose');
    const textureSpy = vi.spyOn(detachedTexture, 'dispose');

    // Spy on traverse to prove the scene graph was walked.
    const traverseSpy = vi.spyOn(scene, 'traverse');

    expect(() => disposeScene(scene)).not.toThrow();
    expect(traverseSpy).toHaveBeenCalledTimes(1);
    expect(geometrySpy).not.toHaveBeenCalled();
    expect(materialSpy).not.toHaveBeenCalled();
    expect(textureSpy).not.toHaveBeenCalled();

    expect(detachedMesh.geometry).toBe(detachedGeometry);
  });

  it('disposes a lone mesh scene', () => {
    const scene = new THREE.Scene();
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial();
    scene.add(new THREE.Mesh(geometry, material));

    const geometrySpy = vi.spyOn(geometry, 'dispose');
    const materialSpy = vi.spyOn(material, 'dispose');

    disposeScene(scene);

    expect(geometrySpy).toHaveBeenCalledTimes(1);
    expect(materialSpy).toHaveBeenCalledTimes(1);
  });
});
