import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CRAB_DISTAL_REACH_FRACTION,
  CRAB_HINGE_LIMITS,
  CRAB_IK_OPERATIONAL_LIMITS,
  CRAB_LEG_LENGTH_SCALE,
  CRAB_RADIAL_FAN_ANGLE_PER_PAIR,
  CRAB_REST_ANGLES,
  CRAB_TC_ROM_RAD,
  CRAB_WALKING_LEG_ANATOMY,
  getCrabCoxaConstraint,
} from '../src/articulation/CrabLegArticulation';
import { CRAB_GAIT_CONFIG } from '../src/simulation/crabGait';

type JsonSchemaNode = {
  const?: unknown;
  type?: string | string[];
  enum?: unknown[];
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, JsonSchemaNode>;
  items?: JsonSchemaNode;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  minimum?: number;
  exclusiveMinimum?: number;
  pattern?: string;
  format?: string;
};

function matchesJsonType(value: unknown, expectedType: string): boolean {
  if (expectedType === 'null') return value === null;
  if (expectedType === 'array') return Array.isArray(value);
  if (expectedType === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
  if (expectedType === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (expectedType === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === expectedType;
}

function validateAgainstSchema(value: unknown, schema: JsonSchemaNode, path = '$'): string[] {
  const errors: string[] = [];

  if ('const' in schema && JSON.stringify(value) !== JSON.stringify(schema.const)) {
    errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
  }

  if (schema.type !== undefined) {
    const allowedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowedTypes.some((type) => matchesJsonType(value, type))) {
      errors.push(`${path}: expected type ${allowedTypes.join('|')}, got ${value === null ? 'null' : typeof value}`);
      return errors;
    }
  }

  if (schema.enum && !schema.enum.some((candidate) => JSON.stringify(candidate) === JSON.stringify(value))) {
    errors.push(`${path}: value ${JSON.stringify(value)} not in enum ${JSON.stringify(schema.enum)}`);
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path}: string shorter than minLength ${schema.minLength}`);
    }
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${path}: string "${value}" does not match pattern ${schema.pattern}`);
    }
    if (schema.format === 'uri') {
      try {
        new URL(value);
      } catch {
        errors.push(`${path}: invalid URI "${value}"`);
      }
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${path}: ${value} < minimum ${schema.minimum}`);
    }
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
      errors.push(`${path}: ${value} <= exclusiveMinimum ${schema.exclusiveMinimum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path}: array length ${value.length} < minItems ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${path}: array length ${value.length} > maxItems ${schema.maxItems}`);
    }
    if (schema.items) {
      value.forEach((item, index) => {
        errors.push(...validateAgainstSchema(item, schema.items!, `${path}[${index}]`));
      });
    }
  }

  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (schema.required) {
      for (const reqKey of schema.required) {
        if (!(reqKey in record)) {
          errors.push(`${path}: missing required key "${reqKey}"`);
        }
      }
    }
    if (schema.properties) {
      for (const [key, propSchema] of Object.entries(schema.properties)) {
        if (key in record) {
          errors.push(...validateAgainstSchema(record[key], propSchema, `${path}.${key}`));
        }
      }
      if (schema.additionalProperties === false) {
        for (const key of Object.keys(record)) {
          if (!(key in schema.properties)) {
            errors.push(`${path}: unexpected additional property "${key}"`);
          }
        }
      }
    }
  }

  return errors;
}

function readJson<T>(relativePath: string): T {
  const fullPath = resolve(process.cwd(), relativePath);
  return JSON.parse(readFileSync(fullPath, 'utf8')) as T;
}

function parseBibEntries(bibSource: string): Array<{ key: string; body: string; fields: Map<string, string> }> {
  const entries: Array<{ key: string; body: string; fields: Map<string, string> }> = [];
  const headerRe = /@[a-zA-Z]+\{([^,\s]+),/g;
  let match: RegExpExecArray | null;
  while ((match = headerRe.exec(bibSource)) !== null) {
    const key = match[1]!;
    let depth = 1;
    let index = headerRe.lastIndex;
    const bodyStart = index;
    while (index < bibSource.length && depth > 0) {
      const ch = bibSource[index]!;
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      index++;
    }
    expect(depth, `Unbalanced braces in BibTeX entry ${key}`).toBe(0);
    const body = bibSource.slice(bodyStart, index - 1);
    const fields = new Map<string, string>();
    const fieldRe = /([a-zA-Z]+)\s*=\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g;
    let fieldMatch: RegExpExecArray | null;
    while ((fieldMatch = fieldRe.exec(body)) !== null) {
      fields.set(fieldMatch[1]!.toLowerCase(), fieldMatch[2]!.trim());
    }
    entries.push({ key, body, fields });
  }
  return entries;
}

describe('CRAB-0.2 evidence register, provenance schema and bibliographic integrity', () => {
  it('validates the Vidal-Gadea Fig. 1B pending dataset strictly against its JSON schema without fabricated samples', () => {
    const schema = readJson<JsonSchemaNode>('reference/literature/carcinus-kinematics.schema.json');
    const dataset = readJson<{
      digitisation: { status: string; sourceImageChecksum: string | null; independentSecondPass: boolean };
      traces: Array<{ joint: string; samples: unknown[] }>;
      stanceIntervals: unknown[];
    }>('reference/literature/datasets/vidal-gadea-2008-fig1b-carcinus-l4-leading.json');

    expect(validateAgainstSchema(dataset, schema)).toEqual([]);
    expect(dataset.digitisation.status).toBe('pending');
    expect(dataset.digitisation.sourceImageChecksum).toBeNull();
    expect(dataset.digitisation.independentSecondPass).toBe(false);
    expect(dataset.stanceIntervals).toEqual([]);
    expect(dataset.traces.map((t) => t.joint)).toEqual(['TC', 'CB', 'MC', 'CP', 'PD']);
    for (const trace of dataset.traces) {
      expect(trace.samples, `Pending Fig. 1B ${trace.joint} trace must contain no invented samples`).toEqual([]);
    }
  });

  it('validates crab-parameter-provenance.json against crab-parameter-provenance.schema.json and verifies consumer/test files', () => {
    const schema = readJson<JsonSchemaNode>('reference/literature/crab-parameter-provenance.schema.json');
    const ledger = readJson<{
      records: Array<{
        identifier: string;
        evidenceClass: string;
        status: string;
        value: unknown;
        missingDataNote?: string | null;
        sourceLocator: { referenceType: string; doiOrUrl: string; bibKey?: string | null };
        codeConsumer: { file: string; symbol: string; valueMatchKey?: string | null } | null;
        validationTest: { file: string; description: string } | null;
      }>;
    }>('reference/literature/crab-parameter-provenance.json');

    expect(validateAgainstSchema(ledger, schema)).toEqual([]);
    const ids = ledger.records.map((r) => r.identifier);
    expect(new Set(ids).size).toBe(ids.length);

    const bibEntries = parseBibEntries(readFileSync(resolve(process.cwd(), 'reference/literature/crab-locomotion.bib'), 'utf8'));
    const bibKeys = new Set(bibEntries.map((e) => e.key));

    for (const record of ledger.records) {
      expect(
        record.sourceLocator.doiOrUrl.startsWith('https://'),
        `${record.identifier} locator must use HTTPS DOI or repository URL`
      ).toBe(true);
      if (record.sourceLocator.bibKey) {
        expect(bibKeys.has(record.sourceLocator.bibKey), `Missing BibTeX key ${record.sourceLocator.bibKey}`).toBe(true);
      }
      if (record.codeConsumer) {
        expect(existsSync(resolve(process.cwd(), record.codeConsumer.file)), `Missing consumer file ${record.codeConsumer.file}`).toBe(true);
      }
      if (record.validationTest) {
        expect(existsSync(resolve(process.cwd(), record.validationTest.file)), `Missing test file ${record.validationTest.file}`).toBe(true);
      }
      if (record.status === 'pending_extraction' || record.status === 'missing') {
        expect(record.value, `Pending/missing record ${record.identifier} must keep value=null`).toBeNull();
        expect(record.missingDataNote?.trim().length ?? 0, `Pending/missing record ${record.identifier} needs missingDataNote`).toBeGreaterThan(0);
      }
      if (record.status === 'active') {
        expect(record.codeConsumer, `Active record ${record.identifier} must link a runtime code consumer`).not.toBeNull();
        expect(record.validationTest, `Active record ${record.identifier} must link an executable validation test`).not.toBeNull();
      }
    }
  });

  it('matches active runtime crab anatomy, ROM, posture and gait constants byte-for-byte in valueMatchKey records', () => {
    const ledger = readJson<{
      records: Array<{
        identifier: string;
        value: unknown;
        codeConsumer: { valueMatchKey?: string | null } | null;
      }>;
    }>('reference/literature/crab-parameter-provenance.json');

    const podomeres = new Map(CRAB_WALKING_LEG_ANATOMY.podomeres.map((p) => [p.id, p.segmentLength]));
    const coxa = getCrabCoxaConstraint() as { polar: number[]; twist: number[] };

    const runtimeValues: Record<string, unknown> = {
      podomereCount: CRAB_WALKING_LEG_ANATOMY.podomeres.length,
      podomeresDistal: {
        merus: podomeres.get('merus'),
        carpus: podomeres.get('carpus'),
        propodus: podomeres.get('propodus'),
      },
      podomeresExtremities: {
        coxa: podomeres.get('coxa'),
        basiischium: podomeres.get('basiischium'),
        dactylus: podomeres.get('dactylus'),
      },
      CRAB_LEG_LENGTH_SCALE,
      CRAB_TC_ROM_RAD,
      'CRAB_HINGE_LIMITS.basiischium': [...CRAB_HINGE_LIMITS.basiischium],
      'CRAB_HINGE_LIMITS.merus': [...CRAB_HINGE_LIMITS.merus],
      'CRAB_HINGE_LIMITS.carpus': [...CRAB_HINGE_LIMITS.carpus],
      'CRAB_HINGE_LIMITS.propodus': [...CRAB_HINGE_LIMITS.propodus],
      'CRAB_HINGE_LIMITS.dactylus': [...CRAB_HINGE_LIMITS.dactylus],
      'CRAB_IK_OPERATIONAL_LIMITS.merus': [...CRAB_IK_OPERATIONAL_LIMITS.merus],
      coxaPolarAndTwist: { polar: [...coxa.polar], twist: [...coxa.twist] },
      CRAB_REST_ANGLES: { ...CRAB_REST_ANGLES },
      CRAB_RADIAL_FAN_ANGLE_PER_PAIR,
      CRAB_DISTAL_REACH_FRACTION,
      'CRAB_GAIT_CONFIG.shore_crab': {
        strideLength: CRAB_GAIT_CONFIG.shore_crab.strideLength,
        swingFraction: CRAB_GAIT_CONFIG.shore_crab.swingFraction,
        clampedSwingRange: [0.4, 0.44],
      },
      'CRAB_GAIT_CONFIG.hermit_crab': {
        legPairs: 3,
        strideLength: CRAB_GAIT_CONFIG.hermit_crab.strideLength,
        swingFraction: CRAB_GAIT_CONFIG.hermit_crab.swingFraction,
      },
    };

    const matchedKeys = new Set<string>();
    for (const record of ledger.records) {
      const matchKey = record.codeConsumer?.valueMatchKey;
      if (!matchKey) continue;
      expect(matchKey in runtimeValues, `Unknown valueMatchKey "${matchKey}"`).toBe(true);
      matchedKeys.add(matchKey);
      expect(record.value, `Provenance mismatch for ${record.identifier}`).toEqual(runtimeValues[matchKey]);
    }
    expect(matchedKeys.size).toBe(Object.keys(runtimeValues).length);
  });

  it('validates crab-locomotion.bib syntax, deduplication, DOIs/URLs and evidence-role classification', () => {
    const bibSource = readFileSync(resolve(process.cwd(), 'reference/literature/crab-locomotion.bib'), 'utf8');
    expect(bibSource).not.toContain('{c{c}}');
    const entries = parseBibEntries(bibSource);
    expect(entries.length).toBeGreaterThanOrEqual(20);

    const keys = entries.map((e) => e.key);
    expect(new Set(keys).size, 'Duplicate BibTeX citekeys detected').toBe(keys.length);

    const validCategories = new Set([
      'primary-carcinus',
      'comparative-decapod',
      'review-synthesis',
      'robotics-ik-analogue',
    ]);
    for (const entry of entries) {
      expect(entry.fields.has('year'), `BibTeX entry ${entry.key} missing year`).toBe(true);
      expect(
        entry.fields.has('doi') || entry.fields.has('url'),
        `BibTeX entry ${entry.key} missing verifiable DOI or URL`
      ).toBe(true);
      const category = entry.fields.get('keywords');
      expect(category && validCategories.has(category), `BibTeX entry ${entry.key} missing valid keywords category`).toBe(true);
    }

    const byKey = new Map(entries.map((e) => [e.key, e]));
    for (const roboticsKey of [
      'Wampler1986InverseKinematics',
      'AristidouLasenby2011FABRIK',
      'Kenwright2012CCD',
      'AristidouChrysanthouLasenby2016FABRIKConstraints',
      'Hu2024AmphibiousCrabRobot',
    ]) {
      expect(byKey.get(roboticsKey)?.fields.get('keywords')).toBe('robotics-ik-analogue');
    }
    expect(byKey.get('VidalGadea2008SkeletalAdaptations')?.fields.get('keywords')).toBe('primary-carcinus');
    expect(byKey.get('Chapple2012HermitKinematics')?.fields.get('keywords')).toBe('comparative-decapod');
  });
});
