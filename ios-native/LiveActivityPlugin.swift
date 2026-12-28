import UIKit
import Capacitor
import ActivityKit
import WidgetKit

/// Contrôleur principal : enregistre le module « LiveActivity » auprès de Capacitor.
class MuscuViewController: CAPBridgeViewController {
    /// Démarre sur la dernière mise à jour faite dans l'appli, sinon sur la version livrée avec elle
    override open func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        descriptor.appLocation = MajStore.atLaunch()
        return descriptor
    }
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(LiveActivityPlugin())
        bridge?.registerPluginInstance(RestSoundPlugin())
        bridge?.registerPluginInstance(MajPlugin())
        bridge?.registerPluginInstance(VaultPlugin())
        bridge?.registerPluginInstance(MusicPlugin())
    }
}

@objc(LiveActivityPlugin)
public class LiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveActivityPlugin"
    public let jsName = "LiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "widgets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeWater", returnType: CAPPluginReturnPromise)
    ]
    static weak var shared: LiveActivityPlugin?
    public override func load() { Self.shared = self; BridgeServer.shared.onWater = { [weak self] in self?.notifyListeners("water", data: [:]) } }
    // Les appels sont traités un par un, dans l'ordre
    private var queue: Task<Void, Never>?
    private var startedFor: String?
    // Fil principal uniquement
    private var song: Song?, last: Any?

    private func enqueue(_ work: @escaping () async -> Void) {
        let previous = queue
        queue = Task { await previous?.value; await work() }
    }

    /// Change la musique affichée sans toucher au reste
    func setSong(_ new: Song?) {
        guard new != song else { return }
        song = new
        guard #available(iOS 16.2, *), var state = last as? MuscuActivityAttributes.ContentState else { return }
        state.song = new; last = state
        let content = ActivityContent(state: state, staleDate: state.restEnd)
        enqueue { for a in Activity<MuscuActivityAttributes>.activities where a.activityState == .active || a.activityState == .stale { await a.update(content) } }
    }

    @objc func sync(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), ActivityAuthorizationInfo().areActivitiesEnabled else {
            call.resolve(["active": false]); return
        }
        func date(_ key: String) -> Date? { call.getDouble(key).map { Date(timeIntervalSince1970: $0 / 1000) } }
        let id = call.getString("id") ?? "", name = call.getString("name") ?? "Séance"
        var state = MuscuActivityAttributes.ContentState(
            exercise: call.getString("exercise") ?? "", detail: call.getString("detail") ?? "", next: call.getString("next") ?? "",
            done: call.getInt("done") ?? 0, total: call.getInt("total") ?? 0, clockStart: date("clockStart") ?? Date(),
            pausedAt: call.getDouble("pausedAt"), restStart: date("restStart"), restEnd: date("restEnd"))
        DispatchQueue.main.async {
          state.song = self.song; self.last = state
          Task { @MainActor in MusicHub.shared.setWorkout(true) }
          let state = state
          self.enqueue {
            // À la fin du repos le contenu devient « périmé » : l'affichage passe tout seul à « C'est reparti »
            let content = ActivityContent(state: state, staleDate: state.restEnd)
            for old in Activity<MuscuActivityAttributes>.activities where old.attributes.workoutId != id {
                await old.end(nil, dismissalPolicy: .immediate)
            }
            let live = Activity<MuscuActivityAttributes>.activities.first {
                $0.attributes.workoutId == id && ($0.activityState == .active || $0.activityState == .stale)
            }
            if let live = live {
                self.startedFor = id
                await live.update(content)
                call.resolve(["active": true])
            } else if self.startedFor == id {
                call.resolve(["active": false]) // retirée à la main : on ne la remet pas
            } else {
                do {
                    _ = try Activity.request(attributes: MuscuActivityAttributes(workoutId: id, name: name), content: content, pushType: nil)
                    self.startedFor = id
                    call.resolve(["active": true])
                } catch { call.reject(error.localizedDescription) }
            }
          }
        }
    }

    /// Enregistre l'état pour les widgets de l'écran d'accueil et les rafraîchit
    @objc func widgets(_ call: CAPPluginCall) {
        let json = call.getString("json") ?? "{}", channel = MuscuStore.write("etat", json)
        BridgeServer.shared.publish(json) // relance aussi les widgets
        call.resolve(["channel": channel, "seen": BridgeServer.shared.seen])
    }

    /// Verres ajoutés depuis le widget : l'appli les reprend, puis le compteur repart de zéro
    @objc func takeWater(_ call: CAPPluginCall) {
        let taps = MuscuStore.waterTaps()
        if !taps.isEmpty { MuscuStore.setWaterTaps([:]) }
        call.resolve(["taps": taps.merging(BridgeServer.shared.takeWater(), uniquingKeysWith: +)])
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(); return }
        DispatchQueue.main.async {
          self.last = nil
          Task { @MainActor in MusicHub.shared.setWorkout(false) }
          self.enqueue {
            for a in Activity<MuscuActivityAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
            self.startedFor = nil
            call.resolve()
          }
        }
    }
}
