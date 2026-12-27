// Copie les fichiers de la web app dans www/ pour Capacitor
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
for (const f of ['index.html', 'style.css', 'data.js', 'gen.js', 'rank.js', 'app.js', 'music.js', 'glass.js', 'lens.js', 'maj.js', 'import.js', 'potes.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(root, f), path.join(out, f));
for (const f of fs.readdirSync(path.join(root, 'icons'))) fs.copyFileSync(path.join(root, 'icons', f), path.join(out, 'icons', f));
fs.cpSync(path.join(root, 'img'), path.join(out, 'img'), { recursive: true });
const info = JSON.parse(fs.readFileSync(path.join(root, 'version.json')));
if (!fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes(`'muscu-v${info.version}'`)) throw new Error('sw.js et version.json n\'ont pas la même version');
require('./maj.js')(out, info);
console.log('www/ prêt, version', info.version);
