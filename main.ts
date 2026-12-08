// Node 22, standard library only.
// Copies the game files in this same folder into
// process.env.MAKEFUN_OUTPUT_DIR ?? '/output'.
const fs = require('node:fs');
const path = require('node:path');

const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
fs.mkdirSync(outDir, { recursive: true });

for (const f of ['index.html', 'style.css', 'game.js']) {
  fs.copyFileSync(path.join(__dirname, f), path.join(outDir, f));
}

console.log('Copied game files ->', outDir);
console.log('Files:', fs.readdirSync(outDir).sort().join(', '));
