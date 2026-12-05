// Astro config: static output, with Tailwind wired in as a Vite plugin (Tailwind 4 has no Astro integration).
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // The live address, used for canonical links. Change it if the site moves to its own domain.
  site: 'https://katha-kappa.vercel.app',
  vite: { plugins: [tailwindcss()] },
});
