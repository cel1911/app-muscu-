import AVFoundation
import AudioToolbox
import Capacitor
import UIKit
import UserNotifications

/// Sonnerie de fin de repos. Elle suit la sortie audio en cours (écouteurs, enceinte, haut-parleur), se mélange à la
/// musique en la baissant un instant, et sonne même écran verrouillé ou téléphone en silencieux.
/// Pendant le repos, un son vide garde l'appli éveillée. Si iOS la ferme quand même, la notification sonne à sa place.
@objc(RestSoundPlugin)
public class RestSoundPlugin: CAPPlugin, CAPBridgedPlugin, AVAudioPlayerDelegate {
    public let identifier = "RestSoundPlugin"
    public let jsName = "RestSound"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]
    private var bell: AVAudioPlayer?
    private var silence: AVAudioPlayer?
    private var timers: [DispatchSourceTimer] = []

    /// Garde l'appli éveillée pendant la séance, pour suivre la musique (MusicPlugin.swift)
    static weak var shared: RestSoundPlugin?
    private var awake = false
    func keepAwake(_ on: Bool) {
        guard on != awake else { return }
        awake = on
        NSLog("MUSIQUE eveil=%d", on ? 1 : 0)
        if on { if silence == nil && bell == nil { hush() } } else if timers.isEmpty && bell == nil { finish() }
    }
    private func hush() {
        session(duck: false)
        silence = player("silence")
        silence?.numberOfLoops = -1
        silence?.play()
    }

    public override func load() {
        Self.shared = self
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted), name: AVAudioSession.interruptionNotification, object: nil)
    }

    /// at : heure de fin en millisecondes ; une heure passée fait sonner tout de suite
    @objc func start(_ call: CAPPluginCall) {
        let end = Date(timeIntervalSince1970: (call.getDouble("at") ?? 0) / 1000)
        DispatchQueue.main.async {
            self.clear()
            if end.timeIntervalSinceNow > 0.1 {
                self.hush()
                self.after(end.timeIntervalSinceNow - 1.5) { self.muteNotification(end) }
                self.after(end.timeIntervalSinceNow) { self.ring() }
            } else { self.ring() }
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { if self.bell != nil || self.silence != nil { self.finish() }; call.resolve() }
    }

    private func ring() {
        session(duck: true)
        bell = player("repos")
        bell?.delegate = self
        bell?.volume = 1
        let ok = bell?.play() ?? false
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        let out = AVAudioSession.sharedInstance().currentRoute.outputs.map { $0.portType.rawValue }.joined(separator: ",")
        NSLog("REPOS sonne=%d etat=%d sortie=%@", ok ? 1 : 0, UIApplication.shared.applicationState.rawValue, out)
        if !ok { finish() }
    }

    public func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        DispatchQueue.main.async { if player === self.bell { self.finish() } }
    }

    /// L'appli est éveillée et va sonner elle-même : la notification garde son message et sa vibration, sans doubler le son
    private func muteNotification(_ end: Date) {
        guard UIApplication.shared.applicationState != .active, silence?.isPlaying == true else { return }
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { list in
            guard let old = list.first(where: { $0.identifier == "1" }), let content = old.content.mutableCopy() as? UNMutableNotificationContent else { return }
            content.sound = UNNotificationSound(named: UNNotificationSoundName("silence.wav"))
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(0.1, end.timeIntervalSinceNow), repeats: false)
            center.add(UNNotificationRequest(identifier: "1", content: content, trigger: trigger))
        }
    }

    @objc private func interrupted(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, raw == AVAudioSession.InterruptionType.ended.rawValue else { return }
        DispatchQueue.main.async { if let s = self.silence { self.session(duck: false); s.play() } }
    }

    private func session(duck: Bool) {
        let s = AVAudioSession.sharedInstance()
        do {
            try s.setCategory(.playback, mode: .default, options: duck ? [.duckOthers] : [.mixWithOthers])
            try s.setActive(true)
        } catch { NSLog("REPOS session : %@", error.localizedDescription) }
    }

    private func player(_ name: String) -> AVAudioPlayer? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "wav") else { NSLog("REPOS son absent : %@", name); return nil }
        return try? AVAudioPlayer(contentsOf: url)
    }

    private func after(_ seconds: TimeInterval, _ work: @escaping () -> Void) {
        let t = DispatchSource.makeTimerSource(queue: .main)
        t.schedule(wallDeadline: .now() + max(0, seconds), leeway: .milliseconds(20))
        t.setEventHandler(handler: work)
        t.resume()
        timers.append(t)
    }

    private func clear() {
        timers.forEach { $0.cancel() }
        timers = []
        bell?.stop(); bell = nil
        silence?.stop(); silence = nil
    }

    /// Rend la main : la musique des autres applis retrouve son volume
    private func finish() {
        clear()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        if awake { hush() }
    }
}
