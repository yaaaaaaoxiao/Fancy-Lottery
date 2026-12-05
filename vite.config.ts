import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';

/**
 * The page starts with a small script that checks the browser and only then asks for the
 * stage's code, and the fonts are only asked for once the stylesheet has been read. Naming
 * those files in the page itself lets the browser fetch them all at once instead of one
 * after another, which matters when the page is served over the internet.
 */
function preloadStage(): Plugin {
  const fonts = ['inter-latin-wght-normal', 'unbounded-latin-wght-normal'];
  return {
    name: 'preload-stage',
    apply: 'build',
    transformIndexHtml(_html, ctx) {
      const tags: HtmlTagDescriptor[] = [];
      for (const file of Object.values(ctx.bundle ?? {})) {
        const href = './' + file.fileName;
        if (file.type === 'chunk' && file.isDynamicEntry && file.name === 'app') {
          tags.push({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href }, injectTo: 'head' });
        } else if (file.type === 'asset' && fonts.some((name) => file.fileName.includes(name))) {
          tags.push({
            tag: 'link',
            attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href },
            injectTo: 'head',
          });
        }
      }
      return tags;
    },
  };
}

// Relative base so the built files work from any folder of a web server,
// or wrapped in a desktop shell later.
export default defineConfig({
  base: './',
  plugins: [preloadStage()],
  server: { port: 5173, strictPort: true },
  // The stage's chunk is mostly the 3D library, which is that size by nature and is only
  // run after the startup check passes.
  build: { chunkSizeWarningLimit: 700 },
});
