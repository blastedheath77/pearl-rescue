import { fileURLToPath } from 'node:url';

// Two pages share one origin (and so one IndexedDB): the game and the Sound Lab.
// base './' keeps every path relative, so the built folder runs from any static host or subfolder.
export default {
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        soundlab: fileURLToPath(new URL('./soundlab.html', import.meta.url)),
      },
    },
  },
};
