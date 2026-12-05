// Content collections: typed Markdown that Astro validates at build time.
// `changelog` is generated from CHANGELOG.md by scripts/split-changelog.mjs; `docs` is hand-written (Task 5).
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const changelog = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/changelog' }),
  schema: z.object({ version: z.string(), title: z.string(), date: z.coerce.date() }),
});

const docs = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/docs' }),
  schema: z.object({ title: z.string(), description: z.string(), order: z.number() }),
});

export const collections = { changelog, docs };
