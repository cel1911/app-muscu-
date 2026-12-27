import AuthenticationServices
import Capacitor
import CryptoKit
import MediaPlayer
import UIKit

/// Musique en cours, pour l'appli et la Dynamic Island.
/// Spotify : page de connexion officielle (l'appli ne voit jamais le mot de passe), puis API web. Apple Music : lecteur du téléphone.
/// Tout se passe ici, et pas dans la page web, pour que la Dynamic Island suive la musique écran verrouillé.
@MainActor
final class MusicHub: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = MusicHub()
    struct Failure: LocalizedError { let errorDescription: String? }
    private static let redirect = "fr.muscu.app://spotify"

    var onChange: (([String: Any]) -> Void)?
    private(set) var source: String? = UserDefaults.standard.string(forKey: "musique.source")
    private var login: ASWebAuthenticationSession?
    private var access = "", accessEnd = Date.distantPast
    private var timer: Timer?, polling = false, pauseUntil = Date.distantPast
    private var workout = false, lastHeard = Date()
    // Titre affiché
    private var id = "", title = "", artist = "", image = "", playing = false, length = 0.0, position = 0.0, at = Date()
    private var cover: Data?
    private var here: Bool { UIApplication.shared.applicationState != .background }

    func start() {
        let c = NotificationCenter.default
        c.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in Task { @MainActor in MusicHub.shared.poll() } }
        for n in [Notification.Name.MPMusicPlayerControllerNowPlayingItemDidChange, .MPMusicPlayerControllerPlaybackStateDidChange] {
            c.addObserver(forName: n, object: nil, queue: .main) { _ in Task { @MainActor in if MusicHub.shared.source == "apple" { MusicHub.shared.poll() } } }
        }
        if source == "spotify" && saved == nil { setSource(nil) }
        if source == "apple" { listen() }
        poll()
    }

    // MARK: Connexion

    func connect(_ wanted: String, client: String) async throws {
        if wanted == "apple" {
            let s = await withCheckedContinuation { (done: CheckedContinuation<MPMediaLibraryAuthorizationStatus, Never>) in MPMediaLibrary.requestAuthorization { done.resume(returning: $0) } }
            guard s == .authorized else { throw Failure(errorDescription: "Autorise Muscu dans Réglages, puis Apps, Muscu, Médias et Apple Music") }
            forget(); setSource("apple"); listen()
        } else {
            guard !client.isEmpty else { throw Failure(errorDescription: "Identifiant Spotify manquant") }
            let verifier = Self.random(), state = Self.random()
            let challenge = Self.b64(Data(SHA256.hash(data: Data(verifier.utf8))))
            var u = URLComponents(string: "https://accounts.spotify.com/authorize")!
            u.queryItems = ["response_type": "code", "client_id": client, "scope": "user-read-currently-playing user-read-playback-state user-modify-playback-state", "redirect_uri": Self.redirect,
                            "code_challenge_method": "S256", "code_challenge": challenge, "state": state].map { URLQueryItem(name: $0.key, value: $0.value) }
            let back = try await ask(u.url!)
            let q = URLComponents(url: back, resolvingAgainstBaseURL: false)?.queryItems ?? []
            guard q.first(where: { $0.name == "state" })?.value == state, let code = q.first(where: { $0.name == "code" })?.value else { throw Failure(errorDescription: "Connexion Spotify refusée") }
            forget()
            try await token(["grant_type": "authorization_code", "code": code, "redirect_uri": Self.redirect, "client_id": client, "code_verifier": verifier], client: client)
            setSource("spotify")
        }
        poll()
    }
    /// Reprend la connexion faite avec l'ancienne version
    func adopt(refresh: String, client: String) { if source == nil { saved = ["refresh": refresh, "client": client]; setSource("spotify"); poll() } }
    func disconnect() { forget(); setSource(nil); send() }

    private func ask(_ url: URL) async throws -> URL {
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<URL, Error>) in
            let s = ASWebAuthenticationSession(url: url, callbackURLScheme: "fr.muscu.app") { back, error in
                if let back = back { done.resume(returning: back) }
                else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { done.resume(throwing: Failure(errorDescription: "Connexion annulée")) }
                else { done.resume(throwing: Failure(errorDescription: "Page Spotify impossible à ouvrir")) }
            }
            s.presentationContextProvider = self
            login = s
            if !s.start() { NSLog("MUSIQUE page de connexion non ouverte") }
        }
    }
    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated { UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }.first { $0.isKeyWindow } ?? ASPresentationAnchor() }
    }
    private func setSource(_ s: String?) {
        source = s; UserDefaults.standard.set(s, forKey: "musique.source"); lastHeard = Date()
        if s == nil { timer?.invalidate(); timer = nil }
        awake()
    }
    private func forget() {
        if source == "apple" { MPMusicPlayerController.systemMusicPlayer.endGeneratingPlaybackNotifications() }
        saved = nil; access = ""; accessEnd = .distantPast; clear()
    }
    private func listen() { MPMusicPlayerController.systemMusicPlayer.beginGeneratingPlaybackNotifications() }

    // MARK: Suivi

    func setWorkout(_ on: Bool) { if on { lastHeard = Date() }; if on != workout { workout = on; awake(); poll() } }
    /// Pendant une séance, l'appli reste éveillée pour suivre les titres ; sans musique depuis 15 min, elle se rendort
    private func awake() { RestSoundPlugin.shared?.keepAwake(workout && source != nil && Date().timeIntervalSince(lastHeard) < 900) }

    func poll() {
        timer?.invalidate(); timer = nil
        guard source != nil, here || workout, !polling else { return }
        polling = true
        Task {
            if source == "apple" { readApple() } else if Date() >= pauseUntil { await readSpotify() }
            polling = false
            if playing { lastHeard = Date() }
            awake()
            guard source != nil else { return }
            var wait = playing ? (here ? 5.0 : 10.0) : (here ? 6.0 : 20.0)
            let left = length - now
            if playing, length > 0, left < wait { wait = max(1, left + 0.8) } // le titre suivant s'affiche dès qu'il commence
            timer = Timer.scheduledTimer(withTimeInterval: wait, repeats: false) { _ in Task { @MainActor in MusicHub.shared.poll() } }
        }
    }
    private var now: Double { playing ? min(length > 0 ? length : .infinity, position + Date().timeIntervalSince(at)) : position }

    private func readApple() {
        let p = MPMusicPlayerController.systemMusicPlayer
        guard let item = p.nowPlayingItem, let name = item.title, !name.isEmpty else { if !id.isEmpty { clear(); send() }; return }
        let key = "\(item.persistentID)|\(item.playbackStoreID)|\(name)", new = key != id
        if new || cover == nil, let art = item.artwork?.image(at: CGSize(width: 300, height: 300)) {
            cover = Self.thumb(art); image = art.jpegData(compressionQuality: 0.7).map { "data:image/jpeg;base64," + $0.base64EncodedString() } ?? ""
        } else if new { cover = nil; image = "" }
        let t = p.currentPlaybackTime
        show(key, name, item.artist ?? "", p.playbackState == .playing, item.playbackDuration, t.isFinite ? t : 0)
    }
    private func readSpotify() async {
        let (status, data) = await spotify("GET", "?additional_types=episode")
        guard source == "spotify" else { return }
        if status == 204 { if !id.isEmpty { clear(); send() }; return }
        guard status == 200, let j = data as? [String: Any] else { return } // coupure réseau : on garde le dernier titre
        guard let item = j["item"] as? [String: Any], let name = item["name"] as? String else { if !id.isEmpty { clear(); send() }; return }
        let key = item["id"] as? String ?? name, show = item["show"] as? [String: Any]
        let artists = (item["artists"] as? [[String: Any]] ?? []).compactMap { $0["name"] as? String }.joined(separator: ", ")
        let holder = item["album"] as? [String: Any] ?? item, pics = (holder["images"] as? [[String: Any]] ?? []).compactMap { $0["url"] as? String }
        let new = key != id
        if new { cover = nil; image = pics.count > 1 ? pics[1] : pics.first ?? "" }
        self.show(key, name, artists.isEmpty ? show?["name"] as? String ?? "" : artists, j["is_playing"] as? Bool ?? false, (item["duration_ms"] as? Double ?? 0) / 1000, (j["progress_ms"] as? Double ?? 0) / 1000)
        if cover == nil, let last = pics.last, let url = URL(string: last), url.scheme == "https",
           let (d, _) = try? await URLSession.shared.data(from: url), id == key, let pic = UIImage(data: d) { cover = Self.thumb(pic); island() }
    }
    private var sent = ""
    private func show(_ key: String, _ name: String, _ by: String, _ on: Bool, _ len: Double, _ pos: Double) {
        let jump = abs(pos - now) > 3
        id = key; title = name; artist = by; playing = on; length = len; position = pos; at = Date()
        let mark = "\(key)|\(on)|\(image.count)"
        if mark != sent || jump { sent = mark; send() }
    }
    private func clear() { id = ""; title = ""; artist = ""; image = ""; playing = false; length = 0; position = 0; cover = nil; sent = "" }

    var state: [String: Any] {
        guard let s = source else { return [:] }
        return id.isEmpty ? ["source": s, "none": true] : ["source": s, "id": id, "title": title, "artist": artist, "img": image, "playing": playing, "dur": length * 1000, "prog": now * 1000]
    }
    private func send() { onChange?(state); island() }
    private func island() {
        LiveActivityPlugin.shared?.setSong(source == nil || id.isEmpty ? nil : Song(title: String(title.prefix(60)), artist: String(artist.prefix(60)), playing: playing, cover: cover))
    }
    #if DEBUG
    func demo(_ name: String, _ by: String, _ pic: UIImage?) { source = "essai"; cover = pic.flatMap(Self.thumb); show("essai", name, by, true, 200, 40) }
    #endif

    // MARK: Commandes

    /// Renvoie un message si la commande n'a pas marché
    func control(_ wanted: String) async -> String? {
        let action = wanted == "toggle" ? (playing ? "pause" : "play") : wanted
        lastHeard = Date()
        if source == "apple" {
            let p = MPMusicPlayerController.systemMusicPlayer
            switch action { case "play": p.play(); case "pause": p.pause(); case "next": p.skipToNextItem(); default: p.skipToPreviousItem() }
        } else {
            guard source == "spotify" else { return nil }
            let path = ["play": "/play", "pause": "/pause", "next": "/next", "prev": "/previous"][action] ?? "/next"
            let (status, _) = await spotify(action == "play" || action == "pause" ? "PUT" : "POST", path)
            if status == 403 { poll(); return "Les boutons demandent Spotify Premium" }
            if status == 404 { return "Lance d'abord la musique dans Spotify" }
            if !(200..<300).contains(status) { return "Spotify ne répond pas, réessaie" }
        }
        if action == "play" || action == "pause" { position = now; at = Date(); playing = action == "play"; send() }
        try? await Task.sleep(nanoseconds: 700_000_000)
        poll()
        return nil
    }

    // MARK: Spotify

    private func spotify(_ method: String, _ path: String) async -> (Int, Any?) {
        if Date() >= accessEnd { guard await renew() else { return (0, nil) } }
        guard let url = URL(string: "https://api.spotify.com/v1/me/player" + path) else { return (0, nil) }
        var r = URLRequest(url: url, timeoutInterval: 10)
        r.httpMethod = method; r.setValue("Bearer " + access, forHTTPHeaderField: "Authorization")
        guard let (d, a) = try? await URLSession.shared.data(for: r), let http = a as? HTTPURLResponse else { return (0, nil) }
        if http.statusCode == 401 { accessEnd = .distantPast }
        if http.statusCode == 429 { pauseUntil = Date().addingTimeInterval(Double(http.value(forHTTPHeaderField: "Retry-After") ?? "") ?? 30) }
        return (http.statusCode, try? JSONSerialization.jsonObject(with: d))
    }
    private var renewing: Task<Bool, Never>?
    private func renew() async -> Bool {
        if let r = renewing { return await r.value } // deux demandes en même temps useraient la même clé deux fois
        guard let s = saved, let refresh = s["refresh"], let client = s["client"] else { return false }
        let t = Task { () -> Bool in (try? await token(["grant_type": "refresh_token", "refresh_token": refresh, "client_id": client], client: client)) != nil }
        renewing = t
        let ok = await t.value
        renewing = nil
        return ok
    }
    private func token(_ form: [String: String], client: String) async throws {
        var r = URLRequest(url: URL(string: "https://accounts.spotify.com/api/token")!, timeoutInterval: 15)
        r.httpMethod = "POST"; r.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let safe = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        r.httpBody = Data(form.map { $0.key + "=" + ($0.value.addingPercentEncoding(withAllowedCharacters: safe) ?? "") }.joined(separator: "&").utf8)
        guard let (d, _) = try? await URLSession.shared.data(for: r), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { throw Failure(errorDescription: "Pas de connexion, réessaie") }
        guard let a = j["access_token"] as? String else {
            if j["error"] as? String == "invalid_grant", form["grant_type"] == "refresh_token" { disconnect(); onChange?(["lost": true]) }
            throw Failure(errorDescription: "Connexion Spotify impossible")
        }
        access = a; accessEnd = Date().addingTimeInterval((j["expires_in"] as? Double ?? 3600) - 60)
        if let n = j["refresh_token"] as? String ?? form["refresh_token"] { saved = ["refresh": n, "client": client] }
    }

    // MARK: Outils

    /// Clé Spotify, gardée dans le trousseau de l'iPhone
    private var saved: [String: String]? {
        get {
            var out: CFTypeRef?
            var q = Self.item; q[kSecReturnData as String] = true
            guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
            return try? JSONDecoder().decode([String: String].self, from: d)
        }
        set {
            SecItemDelete(Self.item as CFDictionary)
            guard let v = newValue, let d = try? JSONEncoder().encode(v) else { return }
            var q = Self.item; q[kSecValueData as String] = d; q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            let s = SecItemAdd(q as CFDictionary, nil)
            if s != errSecSuccess { NSLog("MUSIQUE trousseau : %d", s) }
        }
    }
    private static let item: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "muscu.musique", kSecAttrAccount as String: "spotify"]
    private static func b64(_ d: Data) -> String { d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "") }
    private static func random() -> String { b64(Data((0..<48).map { _ in UInt8.random(in: 0...255) })) }
    /// La Dynamic Island n'accepte que 4 Ko en tout : la pochette est réduite à moins de 1,8 Ko
    private static func thumb(_ pic: UIImage) -> Data? {
        for side in [64.0, 48, 36] {
            let f = UIGraphicsImageRendererFormat(); f.scale = 1; f.opaque = true
            let k = side / max(1, min(pic.size.width, pic.size.height)), w = pic.size.width * k, h = pic.size.height * k
            let small = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: f).image { _ in pic.draw(in: CGRect(x: (side - w) / 2, y: (side - h) / 2, width: w, height: h)) }
            for q in [0.7, 0.5, 0.35, 0.2] { if let d = small.jpegData(compressionQuality: q), d.count <= 1800 { return d } }
        }
        return nil
    }
}

@objc(MusicPlugin)
public class MusicPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MusicPlugin"
    public let jsName = "Music"
    public let pluginMethods: [CAPPluginMethod] = ["connect", "adopt", "disconnect", "control", "state"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    public override func load() {
        MusicRemote.run = { action in _ = await MusicHub.shared.control(action) }
        Task { @MainActor in
            MusicHub.shared.onChange = { [weak self] in self?.notifyListeners("music", data: $0) }
            MusicHub.shared.start()
        }
    }
    @objc func connect(_ call: CAPPluginCall) {
        Task { @MainActor in
            do { try await MusicHub.shared.connect(call.getString("source") ?? "", client: call.getString("client") ?? ""); call.resolve(MusicHub.shared.state) }
            catch { call.resolve(["error": error.localizedDescription]) }
        }
    }
    @objc func adopt(_ call: CAPPluginCall) {
        Task { @MainActor in
            if let r = call.getString("refresh"), let c = call.getString("client") { MusicHub.shared.adopt(refresh: r, client: c) }
            call.resolve(MusicHub.shared.state)
        }
    }
    @objc func disconnect(_ call: CAPPluginCall) { Task { @MainActor in MusicHub.shared.disconnect(); call.resolve() } }
    @objc func state(_ call: CAPPluginCall) { Task { @MainActor in call.resolve(MusicHub.shared.state) } }
    @objc func control(_ call: CAPPluginCall) {
        Task { @MainActor in
            let e = await MusicHub.shared.control(call.getString("action") ?? "toggle")
            call.resolve(e.map { ["error": $0] } ?? [:])
        }
    }
}
