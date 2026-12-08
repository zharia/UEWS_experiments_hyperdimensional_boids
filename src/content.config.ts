import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
const research = defineCollection({ loader: glob({ pattern: '**/*.md', base: './docs' }) });
export const collections = { research };
