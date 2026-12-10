import { defineConfig } from 'vite';

// './' gör att sajten fungerar oavsett vilket repo-namn GitHub Pages använder.
export default defineConfig({
  base: './',
  server: { port: 5199, strictPort: true },
});
