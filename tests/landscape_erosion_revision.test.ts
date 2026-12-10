import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { LandscapeEvolutionSystem } from '../src/landscape/LandscapeEvolutionSystem';
import { LandscapeProjection } from '../src/landscape/LandscapeProjection';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';

describe('LandscapeProjection erosion revision cache', () => {
  it('samples the volumetric erosion map only when its field revision changes', () => {
    const evolution = new LandscapeEvolutionSystem(701);
    const projection = new LandscapeProjection(evolution);
    const sampleErosion = vi.fn(() => 0.08);
    const field = {
      revision: 0,
      getErosionDisplacementAt: sampleErosion,
    } as unknown as VolumetricEcologyField;
    projection.attachVolumetricField(field);

    const geometry = new THREE.PlaneGeometry(16, 8, 4, 4);
    const mesh = new THREE.Mesh(geometry);
    mesh.position.y = -6.8;

    projection.projectOntoMesh(mesh, true);
    const firstSampleCount = sampleErosion.mock.calls.length;
    expect(firstSampleCount).toBe(25);

    evolution.time4D = 0.01;
    projection.projectOntoMesh(mesh);
    expect(sampleErosion).toHaveBeenCalledTimes(firstSampleCount);

    field.revision++;
    projection.projectOntoMesh(mesh);
    expect(sampleErosion).toHaveBeenCalledTimes(firstSampleCount * 2);

    geometry.dispose();
  });
});
