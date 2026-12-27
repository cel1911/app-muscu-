import Foundation
import Network

/// Liaison directe entre l'appli et ses widgets, sans aucun droit de signature.
/// Une appli installée avec Sideloadly n'a souvent ni dossier ni trousseau partagés : le widget demande alors ses données
/// à l'appli par une connexion interne au téléphone (127.0.0.1), puis en garde une copie pour quand l'appli est fermée.
enum MuscuBridge {
    static let port: NWEndpoint.Port = 47821
    static let copy = "muscu.pont.etat", water = "muscu.pont.eau"
    struct Ask: Codable { var taps: [String: Int]; var have: Double; var from: String }

    /// Côté widget : récupère l'état et remet les verres d'eau ajoutés depuis le widget
    @discardableResult
    static func fetch() async -> Bool {
        let d = UserDefaults.standard
        let taps = d.dictionary(forKey: water) as? [String: Int] ?? [:]
        let have = d.data(forKey: copy).flatMap { MuscuStore.time($0) } ?? 0
        guard var ask = try? JSONEncoder().encode(Ask(taps: taps, have: have, from: Bundle.main.bundleIdentifier ?? "")) else { return false }
        ask.append(10)
        guard let answer = await exchange(ask), MuscuStore.time(answer) != nil else { return false }
        d.set(answer, forKey: copy)
        // seuls les verres remis sont retirés : un appui pendant l'échange n'est pas perdu
        var left = d.dictionary(forKey: water) as? [String: Int] ?? [:]
        for (day, n) in taps { left[day] = max(0, (left[day] ?? 0) - n) }
        d.set(left.filter { $0.value > 0 }, forKey: water)
        return true
    }

    // Tout se passe sur la file « queue » : aucun accès simultané
    private final class Box: @unchecked Sendable { var finished = false; var got = Data() }
    private static func exchange(_ ask: Data) async -> Data? {
        await withCheckedContinuation { (done: CheckedContinuation<Data?, Never>) in
            let queue = DispatchQueue(label: "muscu.pont.widget"), link = NWConnection(host: "127.0.0.1", port: port, using: .tcp)
            let box = Box()
            @Sendable func finish(_ data: Data?) { if box.finished { return }; box.finished = true; link.cancel(); done.resume(returning: data) }
            @Sendable func more() {
                link.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { data, _, end, error in
                    if let data = data { box.got.append(data) }
                    if end { finish(box.got) } else if error != nil || box.got.count > 2_000_000 { finish(nil) } else { more() }
                }
            }
            link.stateUpdateHandler = { state in
                switch state {
                case .ready: link.send(content: ask, completion: .contentProcessed { if $0 != nil { finish(nil) } }); more()
                case .waiting, .failed: finish(nil) // appli fermée
                default: break
                }
            }
            queue.asyncAfter(deadline: .now() + 3) { finish(nil) }
            link.start(queue: queue)
        }
    }
}
