// Modul: ONLY THE PARTS OF PIXI THE MAP USES. A namespace import of 'pixi.js'
// pulled the whole library into the lazy chunk (960 kB); named exports from
// this module let the bundler drop filters, meshes, sprites sheets and the
// rest. VillageMap imports this file dynamically, so none of it is in the
// entry bundle either.
import 'pixi.js/events';
export { Application, Container, Graphics, Matrix, Sprite, Text, Texture } from 'pixi.js';
