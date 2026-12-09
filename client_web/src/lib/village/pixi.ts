// Modul: ONLY THE PARTS OF PIXI THE MAP USES. A namespace import of 'pixi.js'
// pulled the whole library into the lazy chunk (960 kB); named exports from
// this module let the bundler drop filters, meshes, sprites sheets and the
// rest. VillageMap imports this file dynamically, so none of it is in the
// entry bundle either.
import 'pixi.js/events';
// Modul: THE PRODUCTION CSP FORBIDS unsafe-eval (ops/oracle/caddy/Caddyfile),
// and Pixi v8 builds its shader-uniform sync with `new Function` unless this
// module swaps in precompiled versions. Without it the WebGL renderer threw
// "Current environment does not allow unsafe-eval" on EVERY device in
// production, the map fell back to "could not start on this device", and no
// check noticed: the vite dev server sends no CSP, so every local run passed.
import 'pixi.js/unsafe-eval';
export { Application, Container, Graphics, ImageSource, Matrix, Sprite, Text, Texture } from 'pixi.js';
