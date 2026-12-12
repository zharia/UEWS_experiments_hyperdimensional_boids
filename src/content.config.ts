import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const research = defineCollection({
  loader: glob({ pattern: '[0-9][0-9]-*.md', base: './docs' }),
  schema: z.object({
    title: z.string().trim().min(1),
    abstract: z.string().trim().min(1).max(600),
    domain: z.enum(['spacetime', 'hydrodynamics', 'morphology-locomotion', 'rendering', 'ecology-ontology', 'simulation-reference', 'biomechanics', 'interaction']),
    tags: z.array(z.string().trim().min(1)).default([]),
    authors: z.array(z.string().trim().min(1)).default([]),
    authorshipStatus: z.enum(['declared', 'unknown']).default('unknown'),
    implementationStatus: z.enum(['implemented', 'partially-implemented', 'proposed', 'not-assessed']).default('not-assessed'),
    evidenceClass: z.enum(['source-linked', 'literature-grounded', 'mixed', 'illustrative', 'not-assessed']).default('not-assessed'),
    lastReviewed: z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).nullable().default(null),
    relatedEntries: z.array(z.string().regex(/^\\d{2}-[a-z0-9-]+$/)).default([]),
    references: z.array(z.object({ title: z.string().trim().min(1), url: z.string().url().optional() })).default([]),
  }),
});

export const collections = { research };
