import Foundation
import Network
import UIKit
import WidgetKit

/// Côté appli de MuscuBridge : répond aux widgets tant que l'appli est ouverte, et quelques secondes après qu'on la quitte.
final class BridgeServer {
    static let shared = BridgeServer()
    var onWater: (() -> Void)?
    private let queue = DispatchQueue(label: "muscu.pont.appli")
    private var listener: NWListener?
    private var state: Data?
    private var task = UIBackgroundTaskIdentifier.invalid
    private let pending = "muscu.pont.recus", seenKey = "muscu.pont.vu"
    var seen: Bool { UserDefaults.standard.bool(forKey: seenKey) }

    private init() {
        let center = NotificationCenter.default
        center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            self.endTask(); self.start(); self.refresh()
        }
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in
            self.endTask()
            self.task = UIApplication.shared.beginBackgroundTask(withName: "widgets") { self.endTask() }
            self.refresh()
            DispatchQueue.main.asyncAfter(deadline: .now() + 15) { self.endTask() }
        }
    }
    private func endTask() {
        if task != .invalid { UIApplication.shared.endBackgroundTask(task); task = .invalid }
    }
    private func refresh() { queue.async { if self.state != nil { WidgetCenter.shared.reloadAllTimelines() } } }

    func publish(_ json: String) {
        queue.async { self.state = MuscuStore.record(json); if self.listener == nil { self.open() }; WidgetCenter.shared.reloadAllTimelines() }
    }
    // Un arrêt en arrière-plan peut couper l'écoute sans prévenir : on la rouvre à chaque retour dans l'appli
    private func start() { queue.async { self.listener?.cancel(); self.listener = nil; self.open() } }
    private func open(_ tries: Int = 0) {
        let rules = NWParameters.tcp
        rules.allowLocalEndpointReuse = true
        rules.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: MuscuBridge.port) // invisible depuis le réseau
        guard let l = try? NWListener(using: rules) else { return }
        l.newConnectionHandler = { [weak self] in self?.serve($0) }
        l.stateUpdateHandler = { [weak self, weak l] s in
            guard let self = self, case .failed(let error) = s else { return }
            NSLog("PONT ecoute impossible : %@", error.localizedDescription)
            l?.cancel()
            guard self.listener === l else { return }
            self.listener = nil
            if tries < 5 { self.queue.asyncAfter(deadline: .now() + 1) { if self.listener == nil { self.open(tries + 1) } } }
        }
        listener = l
        l.start(queue: queue)
    }
    private func serve(_ link: NWConnection) {
        var got = Data()
        func more() {
            link.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { data, _, end, error in
                if let data = data { got.append(data) }
                if got.last == 10 { self.answer(got, link) } else if end || error != nil || got.count > 100_000 { link.cancel() } else { more() }
            }
        }
        link.start(queue: queue)
        more()
        queue.asyncAfter(deadline: .now() + 5) { link.cancel() }
    }
    private func answer(_ data: Data, _ link: NWConnection) {
        guard let ask = try? JSONDecoder().decode(MuscuBridge.Ask.self, from: data), let state = state else { return link.cancel() }
        let d = UserDefaults.standard
        let taps = ask.taps.filter { $0.value > 0 && $0.value < 100 }
        if !taps.isEmpty { d.set((d.dictionary(forKey: pending) as? [String: Int] ?? [:]).merging(taps, uniquingKeysWith: +), forKey: pending) }
        d.set(true, forKey: seenKey)
        NSLog("PONT servi a %@ : %d octets, copie precedente=%d, verres=%d", ask.from, state.count, ask.have > 0 ? 1 : 0, taps.values.reduce(0, +))
        link.send(content: state, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in
            self.queue.asyncAfter(deadline: .now() + 1) { link.cancel() }
        })
        if !taps.isEmpty { DispatchQueue.main.async { self.onWater?() } }
    }
    func takeWater() -> [String: Int] {
        queue.sync {
            let taps = UserDefaults.standard.dictionary(forKey: pending) as? [String: Int] ?? [:]
            UserDefaults.standard.removeObject(forKey: pending)
            return taps
        }
    }
}
