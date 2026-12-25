import Foundation
import ActivityKit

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
    }
    var workoutId: String
    var name: String
}
