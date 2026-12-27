import Foundation
import Security

/// Données partagées entre l'appli et les widgets.
/// Une appli re-signée (Sideloadly, AltStore) peut voir son groupe renommé ou refusé : on écrit donc partout où
/// c'est permis (dossiers de groupe et trousseau partagé) et on relit la version la plus récente.
enum MuscuStore {
    private struct Record: Codable { var t: Double; var v: String }
    private static let service = "muscu.widgets"

    /// Droits réellement accordés, lus dans le profil de signature embarqué
    private static let rights: [String: Any] = {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"), let data = try? Data(contentsOf: url),
              let a = data.range(of: Data("<?xml".utf8)), let b = data.range(of: Data("</plist>".utf8), in: a.lowerBound..<data.endIndex),
              let plist = try? PropertyListSerialization.propertyList(from: data[a.lowerBound..<b.upperBound], format: nil) as? [String: Any]
        else { return [:] }
        return plist["Entitlements"] as? [String: Any] ?? [:]
    }()
    // Compilation d'essai : se comporte comme une appli re-signée sans aucun partage
    private static let alone = Bundle.main.infoDictionary?["MuscuSansPartage"] != nil
    private static let folders: [URL] = {
        if alone { return [] }
        let groups = (rights["com.apple.security.application-groups"] as? [String] ?? []) + ["group.fr.muscu.app"]
        return Array(Set(groups)).compactMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
    }()
    private static let keychains: [String] = {
        if alone { return [] }
        var out: [String] = []
        for g in rights["keychain-access-groups"] as? [String] ?? [] {
            out.append(g)
            if g.hasSuffix(".*") { out.append(String(g.dropLast(1)) + "fr.muscu.shared") }
        }
        return out
    }()

    /// Renvoie le canal qui a fonctionné : « dossier », « trousseau » ou « aucun »
    @discardableResult
    static func write(_ key: String, _ value: String) -> String {
        guard let data = try? JSONEncoder().encode(Record(t: Date().timeIntervalSince1970, v: value)) else { return "aucun" }
        let inFolder = folders.filter { (try? data.write(to: $0.appendingPathComponent("muscu-\(key).json"), options: .atomic)) != nil }
        let inKeychain = keychains.filter { group in
            let query = item(key, group)
            let values: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
            let status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
            if status == errSecSuccess { return true }
            return status == errSecItemNotFound && SecItemAdd(query.merging(values) { $1 } as CFDictionary, nil) == errSecSuccess
        }
        return !inFolder.isEmpty ? "dossier" : !inKeychain.isEmpty ? "trousseau" : "aucun"
    }
    static func record(_ value: String) -> Data? { try? JSONEncoder().encode(Record(t: Date().timeIntervalSince1970, v: value)) }
    static func time(_ data: Data) -> Double? { (try? JSONDecoder().decode(Record.self, from: data))?.t }

    static func read(_ key: String) -> String? {
        var found = stored(key)
        if key == "etat", let copy = UserDefaults.standard.data(forKey: MuscuBridge.copy) { found.append(copy) }
        return found.compactMap { try? JSONDecoder().decode(Record.self, from: $0) }.max { $0.t < $1.t }?.v
    }
    private static func stored(_ key: String) -> [Data] {
        var found = folders.compactMap { try? Data(contentsOf: $0.appendingPathComponent("muscu-\(key).json")) }
        for group in keychains {
            var query = item(key, group), result: CFTypeRef?
            query[kSecReturnData as String] = true
            if SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let d = result as? Data { found.append(d) }
        }
        return found
    }
    private static func item(_ key: String, _ group: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key, kSecAttrAccessGroup as String: group]
    }

    // Verres d'eau ajoutés depuis le widget, en attente d'être repris par l'appli : jour -> nombre
    // Sans espace partagé avec l'appli, ils attendent chez le widget et partent par MuscuBridge
    private static var shared: Bool { !stored("etat").isEmpty }
    static func waterTaps() -> [String: Int] {
        if !shared { return UserDefaults.standard.dictionary(forKey: MuscuBridge.water) as? [String: Int] ?? [:] }
        guard let s = read("eau"), let d = try? JSONDecoder().decode([String: Int].self, from: Data(s.utf8)) else { return [:] }
        return d
    }
    static func setWaterTaps(_ taps: [String: Int]) {
        if !shared { UserDefaults.standard.set(taps, forKey: MuscuBridge.water); return }
        if let d = try? JSONEncoder().encode(taps) { write("eau", String(decoding: d, as: UTF8.self)) }
    }
    /// Même format que dayKey() dans app.js
    static func dayKey(_ date: Date) -> String {
        let c = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        return "\(c.year ?? 0)-\(c.month ?? 0)-\(c.day ?? 0)"
    }
}
