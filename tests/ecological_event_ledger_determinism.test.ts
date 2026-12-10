import { describe, expect, it } from 'vitest';
import { EcologicalEventLedger } from '../src/history/EcologicalEventLedger';

function record(ledger: EcologicalEventLedger, timestamp = 1) {
  return ledger.recordEvent({
    eventType: 'FEEDING',
    timestamp,
    phase: 'COLONISATION',
    description: 'A deterministic test event',
  });
}

describe('EcologicalEventLedger deterministic identity', () => {
  it('assigns identical IDs for identical event sequences', () => {
    const a = new EcologicalEventLedger();
    const b = new EcologicalEventLedger();
    expect([record(a).id, record(a).id]).toEqual([record(b).id, record(b).id]);
  });

  it('keeps same-time events unique and respects explicit IDs', () => {
    const ledger = new EcologicalEventLedger();
    const first = record(ledger, 2);
    const explicit = ledger.recordEvent({
      eventType: 'PERTURBATION',
      timestamp: 2,
      phase: 'COLONISATION',
      description: 'Explicit identity',
      id: 'externally-defined',
    });
    const third = record(ledger, 2);
    expect(first.id).not.toBe(third.id);
    expect(explicit.id).toBe('externally-defined');
  });

  it('preserves the next identifier across serialization and resets cleanly', () => {
    const ledger = new EcologicalEventLedger();
    record(ledger, 4);
    const restored = new EcologicalEventLedger();
    restored.fromJSON(ledger.toJSON());
    expect(record(restored, 4).id).toBe(record(ledger, 4).id);
    restored.clear();
    expect(record(restored, 4).id).toBe('evt_4.000_1');
  });
});
