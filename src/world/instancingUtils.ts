import * as THREE from 'three';

export interface ModelTransform {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  scaleX?: number;
  scaleZ?: number;
  tintHex?: number;
}

/**
 * Renders a list of transforms for any multi-material/multi-mesh GLB Group
 * using GPU InstancedMesh (preserving every submesh's local transform and material).
 */
export function buildInstancedFromGroup(
  parent: THREE.Group,
  template: THREE.Group,
  transforms: ModelTransform[],
  castShadow = true,
  receiveShadow = true,
  disposables?: Array<{ dispose: () => void }>,
): THREE.InstancedMesh[] {
  if (transforms.length === 0) return [];

  template.updateMatrixWorld(true);
  const subMeshes: Array<{
    geometry: THREE.BufferGeometry;
    material: THREE.Material | THREE.Material[];
    localMatrix: THREE.Matrix4;
  }> = [];

  template.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      subMeshes.push({
        geometry: mesh.geometry,
        material: mesh.material,
        localMatrix: mesh.matrixWorld.clone(),
      });
    }
  });

  const dummy = new THREE.Object3D();
  const instanceWorld = new THREE.Matrix4();
  const finalMatrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const hasTints = transforms.some((t) => t.tintHex !== undefined);
  const created: THREE.InstancedMesh[] = [];

  for (const sub of subMeshes) {
    const inst = new THREE.InstancedMesh(
      sub.geometry,
      sub.material,
      transforms.length,
    );
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;

    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.scale * (t.scaleX ?? 1), t.scale, t.scale * (t.scaleZ ?? 1));
      dummy.updateMatrix();
      instanceWorld.copy(dummy.matrix);
      finalMatrix.multiplyMatrices(instanceWorld, sub.localMatrix);
      inst.setMatrixAt(i, finalMatrix);

      if (hasTints) {
        color.setHex(t.tintHex ?? 0xffffff);
        inst.setColorAt(i, color);
      }
    }

    inst.instanceMatrix.needsUpdate = true;
    if (hasTints && inst.instanceColor) {
      inst.instanceColor.needsUpdate = true;
    }
    inst.computeBoundingSphere();
    parent.add(inst);
    created.push(inst);
    disposables?.push(inst);
  }

  return created;
}
