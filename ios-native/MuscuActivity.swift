import Foundation
import ActivityKit
import AppIntents

/// Titre en cours d'écoute
struct Song: Codable, Hashable { var title: String; var artist: String; var playing: Bool; var cover: Data? }

/// Boutons de musique de la Dynamic Island : iOS exécute cette action dans l'appli, pas dans l'extension
enum MusicRemote { static var run: ((String) async -> Void)? }
@available(iOS 17.0, *)
struct MusicIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Musique"
    static var isDiscoverable = false
    @Parameter(title: "Action") var action: String
    init() {}
    init(_ action: String) { self.action = action }
    func perform() async throws -> some IntentResult { await MusicRemote.run?(action); return .result() }
}

// Partagé entre l'appli et l'extension : ce que montre la Dynamic Island.
@available(iOS 16.2, *)
struct MuscuActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var exercise: String
        var detail: String
        var next: String
        var done: Int
        var total: Int
        /// Début du chrono, pauses déduites
        var clockStart: Date
        /// Secondes écoulées quand la séance est en pause, sinon nil
        var pausedAt: Double?
        var restStart: Date?
        var restEnd: Date?
        var song: Song?
    }
    var workoutId: String
    var name: String
}
