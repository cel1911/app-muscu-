import SwiftUI
import UIKit

// Compilation d'essai uniquement (DEMO=1) : enregistre une image de chaque widget dans Documents/.
enum Demo {
    static func run() {
        guard #available(iOS 17.0, *) else { return }
        NSLog("DEMO ecriture directe : %@", MuscuStore.write("essai", "ok"))
        // Pouls : retard du fil principal et des tâches de fond, pour repérer un blocage
        DispatchQueue.global().async {
            while true {
                let t0 = Date()
                DispatchQueue.main.async { let d = Date().timeIntervalSince(t0); if d > 1 { NSLog("DEMO retard principal %.1f s", d) } }
                Task.detached { let d = Date().timeIntervalSince(t0); if d > 1 { NSLog("DEMO retard taches %.1f s", d) } }
                Thread.sleep(forTimeInterval: 5)
            }
        }
        Task { @MainActor in
            for (name, playing) in [("musique", true), ("musique-pause", false)] {
                save(name, CGSize(width: 360, height: 70), MusicRow(song: Song(title: "Titre d'essai assez long pour voir", artist: "Artiste", playing: playing, cover: UIImage(named: "cavalier.jpg")?.jpegData(compressionQuality: 0.3))), Color.black)
            }
            Task { @MainActor in try? await Task.sleep(nanoseconds: 100_000_000_000); MusicHub.shared.demo("Titre d'essai", "Artiste", UIImage(named: "cavalier.jpg")) }
            for i in 1...30 {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                await MuscuBridge.fetch()
                if Snapshot.load() != nil { NSLog("DEMO donnees recues apres %d s", i * 2); return shots() }
            }
            NSLog("DEMO aucune donnee ; brut = %@", MuscuStore.read("etat") ?? "rien")
        }
    }
    @available(iOS 17.0, *) @MainActor static func shots() {
        guard let s = Snapshot.load() else { return }
        let now = Date(), S = CGSize(width: 158, height: 158), M = CGSize(width: 338, height: 158), L = CGSize(width: 338, height: 354)
        save("1-prochaine", S, NextSmall(s: s), Knight()); save("2-prochaine-m", M, NextMedium(s: s), Knight())
        save("3-semaine", S, WeekSmall(s: s, now: now), Skin.night); save("4-semaine-m", M, WeekMedium(s: s, now: now), Skin.night)
        save("5-recup", S, RecoveryView(s: s, now: now, small: true), Skin.night); save("6-recup-m", M, RecoveryView(s: s, now: now), Skin.night)
        save("7-eau", S, WaterView(s: s, now: now, taps: [MuscuStore.dayKey(now): 1]), Skin.night)
        save("8-tableau", L, DashView(s: s, now: now), Knight()); save("9-vide", S, EmptyState(), Skin.night)
    }
    @available(iOS 17.0, *) @MainActor static func save(_ name: String, _ size: CGSize, _ view: some View, _ back: some View) {
        let r = ImageRenderer(content: view.padding(16).frame(width: size.width, height: size.height).background(back).clipShape(RoundedRectangle(cornerRadius: 24)))
        r.scale = 3
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        try? r.uiImage?.pngData()?.write(to: dir.appendingPathComponent("widget-\(name).png"))
    }
}
