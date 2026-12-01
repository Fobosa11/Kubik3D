import wasmBinary from 'manifold-3d/manifold.wasm';
import { initCsg } from './core/csg.js';
import { App } from './app.js';

async function boot() {
  try {
    await initCsg(wasmBinary);
  } catch (error) {
    console.warn('Булевы операции: используется резервный движок', error);
  }

  try {
    window.kubik = new App();
  } catch (error) {
    console.error(error);
    const box = document.createElement('div');
    box.style.cssText =
      'position:fixed;inset:0;display:grid;place-items:center;padding:30px;background:#0b0e13;color:#e8ebf1;font:14px/1.5 Segoe UI,sans-serif;text-align:center;z-index:9999';
    box.innerHTML = `<div><h2>Не удалось запустить Кубик3D</h2><p style="color:#8b95a9">${String(
      error?.message || error,
    )}</p><p style="color:#626c80">Проверьте, что видеокарта поддерживает WebGL2, и перезапустите приложение.</p></div>`;
    document.body.appendChild(box);
  }
}

boot();
