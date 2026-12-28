import WidgetKit
import SwiftUI
import ActivityKit

private let tint = Color.white
private let soft = Color.white.opacity(0.85)

private typealias Ctx = ActivityViewContext<MuscuActivityAttributes>

private enum Phase { case rest(ClosedRange<Date>), go, paused(Double), work }
private func phase(_ c: Ctx) -> Phase {
    if let p = c.state.pausedAt { return .paused(p) }
    if let s = c.state.restStart, let e = c.state.restEnd, s < e {
        return c.isStale || e <= Date() ? .go : .rest(s...e)
    }
    return .work
}
private func clock(_ s: Double) -> String {
    let t = Int(s), h = t / 3600, m = t % 3600 / 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, t % 60) : String(format: "%d:%02d", m, t % 60)
}

/// Anneau de repos qui se vide, ou icône de l'état en cours
private struct Badge: View {
    let phase: Phase
    var icon: CGFloat = 12
    var song: Song? = nil
    private var cover: Song? { song.flatMap { $0.playing && $0.cover != nil ? $0 : nil } }
    var body: some View {
        switch phase {
        case .rest(let range):
            ProgressView(timerInterval: range, countsDown: true) { EmptyView() } currentValueLabel: {
                if let c = cover { Cover(song: c, round: true).padding(icon < 12 ? 1 : 2) } else { Image(systemName: "hourglass").font(.system(size: icon, weight: .bold)).foregroundStyle(soft) }
            }
            .progressViewStyle(.circular).tint(.white)
        case .go: Image(systemName: "bolt.fill").font(.system(size: icon + 3, weight: .bold)).foregroundStyle(.yellow)
        case .paused: Image(systemName: "pause.fill").font(.system(size: icon + 3, weight: .bold)).foregroundStyle(.yellow)
        case .work: if let c = cover { Cover(song: c, round: false) } else { Image(systemName: "dumbbell.fill").font(.system(size: icon + 2, weight: .bold)).foregroundStyle(soft) }
        }
    }
}

/// Grand chiffre : repos restant, sinon durée de la séance
private struct BigTime: View {
    let context: Ctx
    var size: CGFloat = 34
    var body: some View {
        Group {
            switch phase(context) {
            case .rest(let range): Text(timerInterval: range, countsDown: true).foregroundStyle(.white)
            case .go: Text("GO !").foregroundStyle(.yellow)
            case .paused(let s): Text(clock(s)).foregroundStyle(.yellow)
            case .work: Text(context.state.clockStart, style: .timer).foregroundStyle(.white)
            }
        }
        .font(.system(size: size, weight: .bold, design: .rounded)).monospacedDigit()
        .multilineTextAlignment(.trailing).lineLimit(1).minimumScaleFactor(0.6)
    }
}
private func title(_ c: Ctx) -> String {
    switch phase(c) {
    case .rest: return c.state.detail == "Échauffement" ? "Échauffement" : "Repos"
    case .go: return "C'est reparti"
    case .paused: return "En pause"
    case .work: return c.attributes.name
    }
}

/// Exercice en cours, exercice suivant et avancement
private struct Details: View {
    let context: Ctx
    var body: some View {
        let s = context.state
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(s.exercise).font(.system(size: 16, weight: .bold)).foregroundStyle(.white).lineLimit(1)
                Spacer(minLength: 8)
                Text(s.detail).font(.system(size: 14, weight: .semibold)).foregroundStyle(soft).lineLimit(1).layoutPriority(1)
            }
            if case .rest(let range) = phase(context) {
                ProgressView(timerInterval: range, countsDown: true) { EmptyView() } currentValueLabel: { EmptyView() }
                    .progressViewStyle(.linear).tint(.white)
            } else {
                ProgressView(value: Double(min(s.done, s.total)), total: Double(max(s.total, 1))).tint(.white)
            }
            if let song = s.song { MusicRow(song: song) } else { HStack {
                if !s.next.isEmpty {
                    Label(s.next, systemImage: "arrow.turn.down.right").lineLimit(1)
                } else {
                    Label("Dernier exercice", systemImage: "flag.checkered")
                }
                Spacer(minLength: 8)
                Text("\(s.done)/\(s.total) séries").monospacedDigit().layoutPriority(1)
            }
            .font(.system(size: 13, weight: .medium)).foregroundStyle(.white.opacity(0.65)) }
        }
    }
}

struct MuscuLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MuscuActivityAttributes.self) { context in
            // Écran verrouillé
            VStack(spacing: 12) {
                HStack(spacing: 12) {
                    Badge(phase: phase(context), icon: 14, song: context.state.song).frame(width: 40, height: 40)
                    Text(title(context)).font(.system(size: 17, weight: .bold)).foregroundStyle(.white).lineLimit(1)
                    Spacer(minLength: 8)
                    BigTime(context: context).frame(maxWidth: 130, alignment: .trailing)
                }
                Details(context: context)
            }
            .padding(.horizontal, 16).padding(.vertical, context.state.song == nil ? 16 : 12)
            .activityBackgroundTint(Color(red: 0.05, green: 0.08, blue: 0.15).opacity(0.5))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                // Appui long : l'île s'agrandit
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 10) {
                        Badge(phase: phase(context), icon: 14, song: context.state.song).frame(width: 42, height: 42)
                        Text(title(context)).font(.system(size: 15, weight: .bold)).foregroundStyle(soft).lineLimit(2).minimumScaleFactor(0.8)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    BigTime(context: context).frame(maxWidth: 120, maxHeight: .infinity, alignment: .trailing).padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Details(context: context).padding(.horizontal, 4).padding(.top, 6)
                }
            } compactLeading: {
                Badge(phase: phase(context), icon: 9, song: context.state.song).frame(width: 24, height: 24)
            } compactTrailing: {
                switch phase(context) {
                case .rest(let range):
                    Text(timerInterval: range, countsDown: true).monospacedDigit().multilineTextAlignment(.trailing)
                        .font(.system(size: 15, weight: .bold, design: .rounded)).foregroundStyle(soft).frame(width: 46)
                case .go: Text("GO !").font(.system(size: 14, weight: .heavy, design: .rounded)).foregroundStyle(.yellow)
                case .paused: Text("Pause").font(.system(size: 13, weight: .bold)).foregroundStyle(.yellow)
                case .work: Text("\(context.state.done)/\(context.state.total)").monospacedDigit()
                        .font(.system(size: 15, weight: .bold, design: .rounded)).foregroundStyle(soft)
                }
            } minimal: {
                Badge(phase: phase(context), icon: 9, song: context.state.song).frame(width: 24, height: 24)
            }
            .keylineTint(tint)
        }
    }
}

@main
struct MuscuLiveBundle: WidgetBundle {
    init() { Task { await MuscuBridge.fetch() } } // la Dynamic Island réveille aussi les widgets
    var body: some Widget {
        NextWidget(); WeekWidget(); RecoveryWidget(); WaterWidget(); DashWidget()
        MuscuLiveActivity()
    }
}
