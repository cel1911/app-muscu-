// Copie les fichiers de la web app dans www/ pour Capacitor
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
for (const f of ['index.html', 'style.css', 'data.js', 'gen.js', 'app.js', 'music.js', 'glass.js', 'lens.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(root, f), path.join(out, f));
for (const f of fs.readdirSync(path.join(root, 'icons'))) fs.copyFileSync(path.join(root, 'icons', f), path.join(out, 'icons', f));
fs.cpSync(path.join(root, 'img'), path.join(out, 'img'), { recursive: true });
console.log('www/ prêt');
