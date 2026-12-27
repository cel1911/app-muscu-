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
    public override func load() { BridgeServer.shared.onWater = { [weak self] in self?.notifyListeners("water", data: [:]) } }
    // Les appels sont traités un par un, dans l'ordre
    private var queue: Task<Void, Never>?
    private var startedFor: String?

    private func enqueue(_ work: @escaping () async -> Void) {
        let previous = queue
        queue = Task { await previous?.value; await work() }
    }

    @objc func sync(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), ActivityAuthorizationInfo().areActivitiesEnabled else {
            call.resolve(["active": false]); return
        }
        func date(_ key: String) -> Date? { call.getDouble(key).map { Date(timeIntervalSince1970: $0 / 1000) } }
        let id = call.getString("id") ?? "", name = call.getString("name") ?? "Séance"
        let state = MuscuActivityAttributes.ContentState(
            exercise: call.getString("exercise") ?? "", detail: call.getString("detail") ?? "", next: call.getString("next") ?? "",
            done: call.getInt("done") ?? 0, total: call.getInt("total") ?? 0, clockStart: date("clockStart") ?? Date(),
            pausedAt: call.getDouble("pausedAt"), restStart: date("restStart"), restEnd: date("restEnd"))
        enqueue {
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
        enqueue {
            for a in Activity<MuscuActivityAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
            self.startedFor = nil
            call.resolve()
        }
    }
}
