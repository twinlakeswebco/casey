import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('public/vendor',{recursive:true});
await copyFile('node_modules/signalsmith-stretch/SignalsmithStretch.mjs','public/vendor/signalsmith-stretch.mjs');
await copyFile('node_modules/@breezystack/lamejs/dist/lamejs.js','public/vendor/lamejs.mjs');
