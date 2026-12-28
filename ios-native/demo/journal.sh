#!/bin/bash
# Recopie dans le journal ce que l'appli a dit, et les photos en petit
for c in console1 console2; do echo "== $c"; grep -E "DEMO|MUSIQUE|REPOS|MAJ|PONT|LiveActivity|rror" $c.txt | cut -c1-300 | head -70; done
echo "== site"; tail -5 site.txt 2>/dev/null
for f in photos/*.png; do
  sips -Z 1100 -s format jpeg -s formatOptions 70 "$f" --out p.jpg >/dev/null 2>&1 || continue
  echo "PHOTO-DEBUT $(basename "$f" .png)"; base64 -b 4000 -i p.jpg; echo "PHOTO-FIN"
done
exit 0
