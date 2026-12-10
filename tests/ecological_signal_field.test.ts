import { describe, expect, it } from 'vitest';
import { EcologicalSignalField } from '../src/ecology/events/EcologicalSignalField';
import { Vector3D } from '../src/space/physical/Vector3D';

describe('EcologicalSignalField', () => {
  it('decays signals deterministically by their half-life', () => {
    const field = new EcologicalSignalField();
    const signal = field.emit('feeding', new Vector3D(0, 0, 0), 1, 4);
    field.update(4);
    expect(signal.intensity).toBeCloseTo(0.5, 10);
  });

  it('returns only spatially local signals and reuses caller storage', () => {
    const field = new EcologicalSignalField();
    field.emit('alarm', new Vector3D(0, 0, 0), 1, 5);
    field.emit('feeding', new Vector3D(20, 0, 0), 1, 5);
    const out = [{ } as any];
    expect(field.queryInto(new Vector3D(0, 0, 0), 2, out)).toHaveLength(1);
    expect(out[0].type).toBe('alarm');
    expect(field.queryInto(new Vector3D(20, 0, 0), 2, out)).toHaveLength(1);
    expect(out[0].type).toBe('feeding');
  });

  it('enforces a deterministic bounded capacity and validates inputs', () => {
    const field = new EcologicalSignalField(2);
    field.emit('feeding', new Vector3D(0, 0, 0), 1, 4);
    field.emit('feeding', new Vector3D(1, 0, 0), 1, 4);
    field.emit('feeding', new Vector3D(2, 0, 0), 1, 4);
    expect(field.size).toBe(2);
    expect(field.emit('feeding', new Vector3D(3, 0, 0), Number.NaN, 4).intensity).toBe(0);
  });

  it('removes negligible traces without depending on render cadence', () => {
    const a = new EcologicalSignalField();
    const b = new EcologicalSignalField();
    a.emit('sediment', new Vector3D(0, 0, 0), 0.8, 1);
    b.emit('sediment', new Vector3D(0, 0, 0), 0.8, 1);
    a.update(2); a.update(3);
    b.update(5);
    expect(a.size).toBe(b.size);
    expect(a.size).toBe(0);
  });
});
