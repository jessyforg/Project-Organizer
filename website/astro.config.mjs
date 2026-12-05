// Astro config: static output, with Tailwind wired in as a Vite plugin (Tailwind 4 has no Astro integration).
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Used for canonical URLs; change it once the real domain is known.
  site: 'https://katha.vercel.app',
  vite: { plugins: [tailwindcss()] },
});
