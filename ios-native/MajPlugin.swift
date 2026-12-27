import Capacitor
import CryptoKit
import Foundation

/// Version web installée par une mise à jour faite dans l'appli. Elle ne sert que pour l'appli qui l'a téléchargée :
/// après une réinstallation d'un autre fichier IPA, la version livrée avec lui reprend la main.
enum MajStore {
    private static let d = UserDefaults.standard
    static let root: URL = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("NoCloud/maj", isDirectory: true)
    static let bundled: URL = Bundle.main.bundleURL.appendingPathComponent("public", isDirectory: true)
    private static let binary = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "?"
    static var trying: Bool { get { d.bool(forKey: "maj.essai") } set { d.set(newValue, forKey: "maj.essai") } }
    static var refused: Int { d.integer(forKey: "maj.refusee") }

    private static func folder(_ key: String) -> URL? {
        guard d.string(forKey: "maj.appli") == binary, let name = d.string(forKey: key), !name.isEmpty else { return nil }
        let dir = root.appendingPathComponent(name, isDirectory: true)
        return FileManager.default.fileExists(atPath: dir.appendingPathComponent("index.html").path) ? dir : nil
    }
    static var current: URL { folder("maj.dossier") ?? bundled }

    /// Au lancement : une mise à jour qui n'a jamais confirmé son démarrage est abandonnée
    static func atLaunch() -> URL { if trying { giveUp() }; return current }

    static func use(_ name: String) {
        let before = folder("maj.dossier")?.lastPathComponent ?? ""
        d.set(before, forKey: "maj.avant"); d.set(name, forKey: "maj.dossier"); d.set(binary, forKey: "maj.appli")
        trying = true
        for f in (try? FileManager.default.contentsOfDirectory(atPath: root.path)) ?? [] where f != name && f != before {
            try? FileManager.default.removeItem(at: root.appendingPathComponent(f))
        }
    }
    static func giveUp() {
        d.set(manifest(current)?.version ?? 0, forKey: "maj.refusee")
        NSLog("MAJ abandon de la version %d", refused)
        d.set(d.string(forKey: "maj.avant") ?? "", forKey: "maj.dossier"); d.set("", forKey: "maj.avant")
        trying = false
    }

    struct Manifest: Decodable { let version: Int; let natif: Int; let min: Int; let nouveautes: String; let files: [String: String] }
    static func manifest(_ dir: URL) -> Manifest? {
        (try? Data(contentsOf: dir.appendingPathComponent("maj.json"))).flatMap { try? JSONDecoder().decode(Manifest.self, from: $0) }
    }
}

@objc(MajPlugin)
public class MajPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MajPlugin"
    public let jsName = "Maj"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "check", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "install", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ready", returnType: CAPPluginReturnPromise)
    ]
    private struct Problem: LocalizedError { let errorDescription: String? }
    // Adresse fixée à la compilation : la page web ne peut pas la changer
    private let source = URL(string: Bundle.main.infoDictionary?["MuscuMaj"] as? String ?? "")
    private let natif = Bundle.main.infoDictionary?["MuscuNatif"] as? Int ?? 0
    private var busy = false

    private func download(_ path: String, _ tag: String) async throws -> Data {
        guard let source = source, var parts = URLComponents(url: source.appendingPathComponent(path), resolvingAgainstBaseURL: false) else { throw Problem(errorDescription: "Adresse absente") }
        parts.queryItems = [URLQueryItem(name: "v", value: tag)]
        let (data, answer) = try await URLSession.shared.data(for: URLRequest(url: parts.url!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))
        guard (answer as? HTTPURLResponse)?.statusCode == 200 else { throw Problem(errorDescription: "Fichier indisponible : \(path)") }
        return data
    }
    private func latest() async throws -> (MajStore.Manifest, Data) {
        let data = try await download("maj.json", String(Int(Date().timeIntervalSince1970)))
        return (try JSONDecoder().decode(MajStore.Manifest.self, from: data), data)
    }

    @objc func check(_ call: CAPPluginCall) {
        let mine = MajStore.manifest(MajStore.current)?.version ?? 0
        Task {
            do {
                let (m, _) = try await latest()
                call.resolve(["version": mine, "latest": m.version, "news": m.nouveautes,
                              "available": m.version > mine && m.min <= natif && m.version != MajStore.refused, "reinstall": m.natif > natif])
            } catch { call.resolve(["version": mine, "error": error.localizedDescription]) }
        }
    }

    /// Prépare la nouvelle version à côté de l'ancienne, vérifie chaque fichier, puis bascule d'un coup
    @objc func install(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard !self.busy else { call.reject("Déjà en cours"); return }
            self.busy = true
            Task {
                do { let dir = try await self.prepare(); call.resolve(); await MainActor.run { self.busy = false; self.launch(dir) } }
                catch { await MainActor.run { self.busy = false }; NSLog("MAJ echec : %@", error.localizedDescription); call.reject(error.localizedDescription) }
            }
        }
    }

    private func prepare() async throws -> URL {
        let fm = FileManager.default, (m, raw) = try await latest(), from = MajStore.current
        guard m.min <= natif else { throw Problem(errorDescription: "Cette version demande de réinstaller l'appli") }
        guard m.version > MajStore.manifest(from)?.version ?? 0, m.files["index.html"] != nil else { throw Problem(errorDescription: "Rien de nouveau") }
        try fm.createDirectory(at: MajStore.root, withIntermediateDirectories: true)
        var folder = MajStore.root, flags = URLResourceValues()
        flags.isExcludedFromBackup = true; try? folder.setResourceValues(flags)
        let dir = MajStore.root.appendingPathComponent("v\(m.version)-\(Int(Date().timeIntervalSince1970))", isDirectory: true)
        do {
            try fm.copyItem(at: from, to: dir)
            var changed: [(String, String)] = []
            for (path, sha) in m.files {
                guard path.range(of: "^[A-Za-z0-9_][A-Za-z0-9_./-]*$", options: .regularExpression) != nil, !path.contains("..") else { throw Problem(errorDescription: "Nom de fichier refusé") }
                if (try? Data(contentsOf: dir.appendingPathComponent(path))).map(Self.sha) != sha { changed.append((path, sha)) }
            }
            for (i, (path, sha)) in changed.enumerated() {
                let data = try await download(path, sha)
                guard Self.sha(data) == sha else { throw Problem(errorDescription: "La mise à jour est encore en cours de publication, réessaie dans quelques minutes") }
                let file = dir.appendingPathComponent(path)
                try fm.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: file)
                notifyListeners("progress", data: ["pct": (i + 1) * 100 / changed.count])
            }
            try raw.write(to: dir.appendingPathComponent("maj.json"))
            NSLog("MAJ version %d prete, %d fichiers telecharges", m.version, changed.count)
            return dir
        } catch { try? fm.removeItem(at: dir); throw error }
    }
    private static func sha(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }

    private func launch(_ dir: URL) {
        MajStore.use(dir.lastPathComponent)
        show(MajStore.current)
        // Sans confirmation de la nouvelle version, on remet la précédente
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { if MajStore.trying { MajStore.giveUp(); self.show(MajStore.current) } }
    }
    private func show(_ dir: URL) { (bridge?.viewController as? CAPBridgeViewController)?.setServerBasePath(path: dir.path) }

    /// Appelé par la page quand elle s'est affichée correctement
    @objc func ready(_ call: CAPPluginCall) { MajStore.trying = false; call.resolve() }
}

/// Copie de secours des données dans le trousseau, qu'iOS conserve quand l'appli est supprimée.
@objc(VaultPlugin)
public class VaultPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VaultPlugin"
    public let jsName = "Vault"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]
    private let queue = DispatchQueue(label: "muscu.vault")
    private func item(_ slot: String?) -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "fr.muscu.sauvegarde"]
        if let slot = slot { q[kSecAttrAccount as String] = slot }
        return q
    }
    @objc func save(_ call: CAPPluginCall) {
        let slot = call.getString("slot") ?? "courante"
        guard let json = call.getString("json"), let data = try? (Data(json.utf8) as NSData).compressed(using: .zlib) as Data else { call.reject("Rien à garder"); return }
        queue.async {
            let values: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
            var status = SecItemUpdate(self.item(slot) as CFDictionary, values as CFDictionary)
            if status == errSecItemNotFound { status = SecItemAdd(self.item(slot).merging(values) { $1 } as CFDictionary, nil) }
            call.resolve(["ok": status == errSecSuccess, "status": Int(status)])
        }
    }
    @objc func load(_ call: CAPPluginCall) {
        let slot = call.getString("slot") ?? "courante"
        queue.async {
            var out: CFTypeRef?
            let query = self.item(slot).merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]) { $1 }
            guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess, let data = out as? Data,
                  let plain = try? (data as NSData).decompressed(using: .zlib) as Data else { call.resolve([:]); return }
            call.resolve(["json": String(decoding: plain, as: UTF8.self)])
        }
    }
    @objc func clear(_ call: CAPPluginCall) { queue.async { SecItemDelete(self.item(nil) as CFDictionary); call.resolve() } }
}
