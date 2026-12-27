// Écrit maj.json dans un dossier web : version, nouveautés et empreinte de chaque fichier (lu par ios-native/MajPlugin.swift).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
module.exports = (dir, info) => {
  const files = {};
  (function walk(rel) {
    for (const f of fs.readdirSync(path.join(dir, rel)).sort()) {
      const r = rel ? rel + '/' + f : f;
      if (fs.statSync(path.join(dir, r)).isDirectory()) walk(r);
      else if (r !== 'maj.json') files[r] = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, r))).digest('hex');
    }
  })('');
  fs.writeFileSync(path.join(dir, 'maj.json'), JSON.stringify({ ...info, files }));
  return Object.keys(files).length;
};
if (require.main === module) { // essai : node scripts/maj.js <dossier> <version>
  const info = JSON.parse(fs.readFileSync(path.join(__dirname, '../version.json')));
  console.log(module.exports(process.argv[2], { ...info, version: +process.argv[3] || info.version }), 'fichiers');
}
