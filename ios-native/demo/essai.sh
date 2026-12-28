#!/bin/bash
# Essai dans le simulateur (hors branche main). MODE=photos : premier lancement, séance, Dynamic Island, réinstallation.
# MODE=maj : mise à jour dans l'appli pendant une séance avec musique, puis version cassée qui doit être abandonnée.
borne() { perl -e 'alarm shift; exec @ARGV' "$@"; }        # coupe une commande bloquée
sim() { borne 90 xcrun simctl "$@" || echo "simctl $1 : échec ou trop long"; }
photo() { sim io "$ID" screenshot "photos/$1.png" >/dev/null 2>&1; echo "photo $1 $(date +%T)"; }
lancer() { borne 1500 xcrun simctl launch --console-pty "$ID" fr.muscu.app > "$1" 2>&1 & J=$1; }
attendre() { for i in $(seq 1 "${2:-90}"); do grep -q "$1" "$J" && { echo "vu $(date +%T) : $1"; return; }; sleep 2; done; echo "jamais vu : $1"; }
rm -rf ios && npx cap add ios >/dev/null && DEMO=1 ruby ios-native/setup.rb || exit 1
P=ios/App/App/Info.plist
/usr/libexec/PlistBuddy -c "Add :CFBundleURLTypes array" -c "Add :CFBundleURLTypes:0 dict" -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes array" -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string fr.muscu.app" $P
D=ios/App/App/public/demo.js
if [ "$MODE" = maj ]; then # même scénario, sans les pauses pour les photos
  sed -i '' -e '/aller(/{/const aller/!d;}' -e '/activeElement.blur/d' -e 's/demoSuite, 80000/demoSuite, 6000/' -e 's/), 75000)/), 9000)/' -e 's/}, 78000)/}, 13000)/' -e 's/+ 100000/+ 25000/' $D
  sed -i '' 's/100_000_000_000/8_000_000_000/' ios/App/App/Demo.swift
  grep -n 'setTimeout\|rest.end' $D | cut -c1-60
fi
ID=$(xcrun simctl list devices available | grep -E "iPhone 1[6-9] Pro \(|iPhone 1[6-9] Pro Max" | head -1 | grep -oE "[0-9A-F-]{36}")
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
(borne 420 xcrun simctl boot "$ID"; borne 420 xcrun simctl bootstatus "$ID" -b) >/dev/null 2>&1 & B=$!
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination "id=$ID" -derivedDataPath sim CODE_SIGN_IDENTITY=- build | grep -E "error:|BUILD" | tail -30
wait $B; APP=sim/Build/Products/Debug-iphonesimulator/App.app; [ -d $APP ] || exit 1
echo "prêt $(date +%T)"; mkdir -p photos; sim install "$ID" $APP
if [ "$MODE" = maj ]; then
  # faux site de mise à jour : version 100, puis 101 cassée exprès
  cp -R ios/App/App/public site; rm -f site/cordova*.js; cp ios-native/demo/demo-maj.js site/demo.js; node scripts/maj.js site 100
  serveur() { python3 -m http.server 8099 --directory site >> site.txt 2>&1 & SITE=$!; }
  serveur; lancer console1.txt
  attendre "MUSIQUE eveil=1"; sim launch "$ID" com.apple.Preferences; sleep 3
  attendre "REPOS sonne"; sleep 8; sim launch "$ID" fr.muscu.app
  attendre "DEMO version active 100"; sleep 4; photo d-maj
  kill -9 $SITE; sleep 1; echo 'throw new Error("version cassee")' > site/app.js; node scripts/maj.js site 101; serveur
  attendre "MAJ abandon"; sleep 6; photo d-abandon
  # fermée puis rouverte : la version 100 doit rester
  sim terminate "$ID" fr.muscu.app; lancer console2.txt; attendre "DEMO version active"; sleep 4
  borne 5 curl -s -o /dev/null -w "site du Mac : %{http_code}\n" http://localhost:8099/maj.json
else
  lancer console1.txt
  for e in bienvenue nom poids ferme; do attendre "DEMO etape $e"; sleep 1; photo 0-$e; done
  attendre "DEMO donnees"; sleep 20; photo a-accueil
  attendre "LiveActivity sync"; sleep 5; photo b-seance
  sim launch "$ID" com.apple.Preferences; sleep 6; photo c-ile
  attendre "REPOS sonne"
  cp "$(xcrun simctl get_app_container "$ID" fr.muscu.app data)"/Documents/*.png photos/
  # supprimée puis réinstallée : les données doivent être proposées
  sim terminate "$ID" fr.muscu.app; sim uninstall "$ID" fr.muscu.app; sim install "$ID" $APP
  lancer console2.txt; attendre "DEMO coffre"; sleep 4; photo e-recup
fi
exit 0
