/**
 * The way in. It is deliberately tiny: it checks that this browser can draw
 * the stage before loading the stage itself, so a browser that cannot gets an
 * explanation instead of a black screen.
 */
import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import './style.css';
import { L, applyStatic } from './i18n';

declare global {
  interface Window {
    /** Set here so the fallback script in index.html knows the app took over. */
    __starDrawRunning?: boolean;
  }
}

/**
 * Can this browser start the graphics the stage is drawn with? It needs
 * WebGL2, and buffers that hold brightness above plain white for the glow.
 */
function graphicsWork(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const ok = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    // Hand the test context back at once; browsers allow only a few at a time.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

/** Replace the page with an explanation: a heading, one paragraph, and an optional second one. */
function showFailure(title: string, detail: string, tips = ''): void {
  const box = document.getElementById('failure')!;
  box.querySelector('h1')!.textContent = title;
  const [first, second, third] = Array.from(box.querySelectorAll('p'));
  first.textContent = detail;
  second.textContent = tips;
  second.hidden = !tips;
  third.hidden = true;
  const reload = box.querySelector('button')!;
  reload.textContent = L.reload;
  reload.hidden = false;
  reload.addEventListener('click', () => location.reload());
  box.hidden = false;
  document.body.classList.add('failed');
}

async function start(): Promise<void> {
  window.__starDrawRunning = true;
  applyStatic();

  // For trying the failure screen during development: add ?fail=graphics or ?fail=crash to the address.
  const pretend = import.meta.env.DEV ? new URLSearchParams(location.search).get('fail') : null;

  if (pretend === 'graphics' || !graphicsWork()) {
    showFailure(L.failTitle, L.failGraphics, L.failTips);
    return;
  }
  try {
    if (pretend === 'crash') throw new Error('Pretend crash');
    const app = await import('./app');
    await app.ready;
  } catch (error) {
    console.error(error);
    showFailure(L.failCrashTitle, L.failCrash);
  }
}

void start();
