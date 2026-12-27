import WidgetKit
import SwiftUI

struct MuscuEntry: TimelineEntry { let date: Date; let state: Snapshot?; var taps: [String: Int] = [:] }

struct MuscuProvider: TimelineProvider {
    func placeholder(in context: Context) -> MuscuEntry { MuscuEntry(date: .now, state: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (MuscuEntry) -> Void) {
        let preview = context.isPreview
        Task {
            await MuscuBridge.fetch()
            completion(MuscuEntry(date: .now, state: Snapshot.load() ?? (preview ? .sample : nil), taps: MuscuStore.waterTaps()))
        }
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<MuscuEntry>) -> Void) {
        // L'appli relance les widgets à chaque changement ; ces étapes font avancer la récupération et passer minuit.
        Task {
        await MuscuBridge.fetch()
        let state = Snapshot.load(), taps = MuscuStore.waterTaps(), now = Date()
        let midnight = Calendar.current.startOfDay(for: now).addingTimeInterval(86_460)
        let dates = ([now, midnight] + (1...8).map { now.addingTimeInterval(Double($0) * 10_800) }).sorted()
        completion(Timeline(entries: dates.map { MuscuEntry(date: $0, state: state, taps: taps) }, policy: state == nil ? .after(now.addingTimeInterval(300)) : .atEnd))
        }
    }
}
extension Snapshot {
    static var sample: Snapshot {
        let now = Date().timeIntervalSince1970 * 1000
        return Snapshot(active: nil, next: .init(name: "Haut du corps", count: 6, time: "~55 min", exercises: ["Développé couché", "Rowing barre", "Développé militaire"]),
                        after: "Jambes", goal: 4, workouts: [now, now - 2 * 864e5], muscles: [.init(label: "Dos", last: now - 1.2e8, full: 72)], water: .init(day: MuscuStore.dayKey(Date()), n: 3, goal: 8))
    }
}

private struct Shell<Content: View>: View {
    var entry: MuscuEntry
    @ViewBuilder var content: (Snapshot) -> Content
    var body: some View {
        Group { if let s = entry.state { content(s) } else { EmptyState() } }.widgetURL(URL(string: "fr.muscu.app://home"))
    }
}
private struct NextRoot: View {
    var entry: MuscuEntry
    @Environment(\.widgetFamily) private var family
    var body: some View {
        let name = entry.state?.active ?? entry.state?.next?.name ?? "Muscu"
        Group {
            switch family {
            case .accessoryInline: Label(name, systemImage: "dumbbell.fill")
            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Label(entry.state?.active == nil ? "Prochaine séance" : "Séance en cours", systemImage: "dumbbell.fill").font(.caption2.weight(.bold))
                    Text(name).font(.headline).widgetAccentable().lineLimit(1)
                    if let n = entry.state?.next { Text("\(n.count) exos · \(n.time)").font(.caption).lineLimit(1) }
                }.frame(maxWidth: .infinity, alignment: .leading)
            case .systemMedium: Shell(entry: entry) { NextMedium(s: $0) }
            default: Shell(entry: entry) { NextSmall(s: $0) }
            }
        }
        .containerBackground(for: .widget) { Knight() }
    }
}
private struct WeekRoot: View {
    var entry: MuscuEntry
    @Environment(\.widgetFamily) private var family
    var body: some View {
        Group {
            switch family {
            case .accessoryCircular:
                let n = entry.state?.week(entry.date).count ?? 0, goal = max(1, entry.state?.goal ?? 1)
                Gauge(value: Double(min(n, goal)), in: 0...Double(goal)) { Image(systemName: "dumbbell.fill") } currentValueLabel: { Text("\(n)") }.gaugeStyle(.accessoryCircular)
            case .systemMedium: Shell(entry: entry) { WeekMedium(s: $0, now: entry.date) }
            default: Shell(entry: entry) { WeekSmall(s: $0, now: entry.date) }
            }
        }
        .containerBackground(for: .widget) { Skin.night }
    }
}
private struct RecoveryRoot: View {
    var entry: MuscuEntry
    @Environment(\.widgetFamily) private var family
    var body: some View { Shell(entry: entry) { RecoveryView(s: $0, now: entry.date, small: family == .systemSmall) }.containerBackground(for: .widget) { Skin.night } }
}

struct NextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MuscuNext", provider: MuscuProvider()) { NextRoot(entry: $0) }
            .configurationDisplayName("Prochaine séance").description("Ta prochaine séance dans la rotation.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}
struct WeekWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MuscuWeek", provider: MuscuProvider()) { WeekRoot(entry: $0) }
            .configurationDisplayName("Ma semaine").description("Tes séances de la semaine et ta série.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}
struct RecoveryWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MuscuRecovery", provider: MuscuProvider()) { RecoveryRoot(entry: $0) }
            .configurationDisplayName("Récupération").description("Les muscles prêts à travailler.").supportedFamilies([.systemSmall, .systemMedium])
    }
}
struct WaterWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MuscuWater", provider: MuscuProvider()) { e in
            Shell(entry: e) { WaterView(s: $0, now: e.date, taps: e.taps) }.containerBackground(for: .widget) { Skin.night }
        }
        .configurationDisplayName("Eau").description("Ajoute un verre sans ouvrir l'appli.").supportedFamilies([.systemSmall])
    }
}
struct DashWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MuscuDash", provider: MuscuProvider()) { e in
            Shell(entry: e) { DashView(s: $0, now: e.date) }.containerBackground(for: .widget) { Knight() }
        }
        .configurationDisplayName("Tableau de bord").description("Séance, semaine et récupération réunies.").supportedFamilies([.systemLarge])
    }
}
