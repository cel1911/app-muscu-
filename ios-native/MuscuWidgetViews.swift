import SwiftUI
import AppIntents
import WidgetKit

// ---------- Données (écrites par widgetState() dans glass.js) ----------
struct Snapshot: Codable {
    struct Next: Codable { var name: String; var count: Int; var time: String; var exercises: [String] }
    struct Muscle: Codable { var label: String; var last: Double; var full: Double }
    struct Water: Codable { var day: String; var n: Int; var goal: Int }
    var active: String?
    var next: Next?
    var after: String?
    var goal: Int
    var workouts: [Double]
    var muscles: [Muscle]
    var water: Water

    static func load() -> Snapshot? {
        guard let s = MuscuStore.read("etat") else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: Data(s.utf8))
    }
    static var calendar: Calendar { var c = Calendar(identifier: .gregorian); c.firstWeekday = 2; c.minimumDaysInFirstWeek = 4; return c }
    private var dates: [Date] { workouts.map { Date(timeIntervalSince1970: $0 / 1000) } }
    private func monday(_ d: Date) -> Date { Snapshot.calendar.dateInterval(of: .weekOfYear, for: d)?.start ?? d }
    func week(_ now: Date) -> [Date] { dates.filter { monday($0) == monday(now) } }
    func doneDays(_ now: Date) -> Set<Int> { Set(week(now).map(Snapshot.weekday)) }
    static func weekday(_ d: Date) -> Int { (calendar.component(.weekday, from: d) + 5) % 7 }
    func streak(_ now: Date) -> Int {
        let weeks = Set(dates.map(monday)); var w = monday(now), n = 0
        func previous(_ d: Date) -> Date { monday(Snapshot.calendar.date(byAdding: .day, value: -3, to: d) ?? d) }
        if !weeks.contains(w) { w = previous(w) }
        while weeks.contains(w) { n += 1; w = previous(w) }
        return n
    }
    static func recovered(_ m: Muscle, _ now: Date) -> Double {
        m.last <= 0 ? 1 : min(1, max(0, (now.timeIntervalSince1970 - m.last / 1000) / 3600 / m.full))
    }
    func glasses(_ now: Date, _ taps: [String: Int]) -> Int {
        let day = MuscuStore.dayKey(now)
        return max(0, (water.day == day ? water.n : 0) + (taps[day] ?? 0))
    }
}

// ---------- Style ----------
enum Skin {
    static let ice = Color(red: 0.80, green: 0.92, blue: 1.0)
    static let soft = Color.white.opacity(0.85)
    static let blue = Color(red: 0.30, green: 0.79, blue: 1.0)
    static let dim = Color.white.opacity(0.62)
    static let grad = LinearGradient(colors: [.white.opacity(0.46), .white.opacity(0.18)], startPoint: .top, endPoint: .bottom)
    static let line = LinearGradient(colors: [.white, ice], startPoint: .topLeading, endPoint: .bottomTrailing)
    static let night = LinearGradient(colors: [Color(red: 0.13, green: 0.24, blue: 0.44), Color(red: 0.04, green: 0.07, blue: 0.14)], startPoint: .topTrailing, endPoint: .bottomLeading)
}
struct Knight: View {
    var body: some View {
        ZStack {
            Color(red: 0.05, green: 0.04, blue: 0.10)
            if let p = Bundle.main.path(forResource: "cavalier", ofType: "jpg"), let img = UIImage(contentsOfFile: p) {
                Color.clear.overlay(Image(uiImage: img).resizable().scaledToFill()).clipped()
            }
            LinearGradient(colors: [.black.opacity(0.5), .black.opacity(0.4), Color(red: 0.03, green: 0.05, blue: 0.11).opacity(0.94)], startPoint: .top, endPoint: .bottom)
        }
    }
}
struct Ring<Inside: View>: View {
    var value: Double; var width: CGFloat; var style = AnyShapeStyle(Skin.line)
    @ViewBuilder var inside: Inside
    var body: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.13), lineWidth: width)
            Circle().trim(from: 0, to: min(1, max(0.001, value))).stroke(style, style: StrokeStyle(lineWidth: width, lineCap: .round)).rotationEffect(.degrees(-90))
            inside
        }
        .padding(width / 2)
    }
}
struct Head: View {
    var icon: String; var text: String; var color = Skin.soft
    var body: some View { Label(text, systemImage: icon).font(.system(size: 12, weight: .bold)).foregroundStyle(color).lineLimit(1).shadow(color: .black.opacity(0.9), radius: 3) }
}
struct EmptyState: View {
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: "dumbbell.fill").font(.title2).foregroundStyle(Skin.soft)
            Text("Ouvre Muscu une fois pour remplir ce widget").font(.system(size: 12, weight: .semibold)).multilineTextAlignment(.center).foregroundStyle(.white)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// ---------- Prochaine séance ----------
struct NextSmall: View {
    var s: Snapshot
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Head(icon: s.active == nil ? "dumbbell.fill" : "bolt.fill", text: s.active == nil ? "Prochaine" : "En cours", color: s.active == nil ? Skin.soft : .yellow)
            Spacer(minLength: 0)
            Text(s.active ?? s.next?.name ?? "Rotation vide").font(.system(size: 21, weight: .bold)).foregroundStyle(.white).lineLimit(2).minimumScaleFactor(0.7)
            if let n = s.next, s.active == nil { Text("\(n.count) exos · \(n.time)").font(.system(size: 12, weight: .medium)).foregroundStyle(Skin.dim).lineLimit(1) }
            if let a = s.after, s.active == nil { Text("Puis \(a)").font(.system(size: 12, weight: .semibold)).foregroundStyle(Skin.soft).lineLimit(1) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}
struct NextMedium: View {
    var s: Snapshot
    var body: some View {
        HStack(alignment: .bottom, spacing: 12) {
            NextSmall(s: s)
            VStack(alignment: .trailing, spacing: 4) {
                ForEach(Array((s.next?.exercises ?? []).prefix(3).enumerated()), id: \.offset) { _, e in
                    Text(e).font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
                }
                Spacer(minLength: 4)
                Link(destination: URL(string: "fr.muscu.app://start")!) {
                    Label(s.active == nil ? "Commencer" : "Reprendre", systemImage: "play.fill").font(.system(size: 14, weight: .bold)).foregroundStyle(.white)
                        .padding(.horizontal, 14).padding(.vertical, 9).background(Skin.grad, in: Capsule()).overlay(Capsule().strokeBorder(.white.opacity(0.45), lineWidth: 1))
                }
            }
        }
    }
}

// ---------- Semaine ----------
struct WeekSmall: View {
    var s: Snapshot; var now: Date
    var body: some View {
        let n = s.week(now).count, streak = s.streak(now)
        VStack(spacing: 8) {
            Ring(value: Double(n) / Double(max(1, s.goal)), width: 11) {
                VStack(spacing: -2) {
                    HStack(alignment: .firstTextBaseline, spacing: 0) {
                        Text("\(n)").font(.system(size: 30, weight: .bold, design: .rounded)).foregroundStyle(.white)
                        Text("/\(s.goal)").font(.system(size: 15, weight: .semibold, design: .rounded)).foregroundStyle(Skin.dim)
                    }
                    Text("semaine").font(.system(size: 10, weight: .semibold)).foregroundStyle(Skin.dim)
                }
            }
            Label(streak > 1 ? "\(streak) semaines" : "\(streak) semaine", systemImage: "flame.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(.orange)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
struct Days: View {
    var s: Snapshot; var now: Date; var size: CGFloat = 25
    var body: some View {
        let done = s.doneDays(now), today = Snapshot.weekday(now), names = ["L", "M", "M", "J", "V", "S", "D"]
        HStack(spacing: 0) {
            ForEach(0..<7, id: \.self) { i in
                VStack(spacing: 5) {
                    ZStack {
                        if done.contains(i) {
                            Circle().fill(Skin.grad).overlay(Circle().strokeBorder(.white.opacity(0.45), lineWidth: 1))
                            Image(systemName: "checkmark").font(.system(size: size * 0.42, weight: .heavy)).foregroundStyle(.white)
                        } else { Circle().strokeBorder(.white.opacity(i == today ? 0.8 : 0.2), lineWidth: 2) }
                    }
                    .frame(width: size, height: size)
                    Text(names[i]).font(.system(size: 11, weight: .bold)).foregroundStyle(i == today ? .white : Skin.dim)
                }
                .frame(maxWidth: .infinity)
            }
        }
    }
}
struct WeekMedium: View {
    var s: Snapshot; var now: Date
    var body: some View {
        let n = s.week(now).count
        HStack(spacing: 14) {
            WeekSmall(s: s, now: now).frame(width: 104)
            VStack(alignment: .leading, spacing: 12) {
                Text(n >= s.goal ? "Objectif atteint 🎉" : "Encore \(s.goal - n) cette semaine").font(.system(size: 15, weight: .bold)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.8)
                Days(s: s, now: now)
                if let next = s.next { Text("Prochaine : \(next.name)").font(.system(size: 12, weight: .semibold)).foregroundStyle(Skin.soft).lineLimit(1) }
            }
        }
    }
}

// ---------- Récupération ----------
struct Muscles: View {
    var s: Snapshot; var now: Date; var small = false
    var body: some View {
        let sorted = small ? Array(s.muscles.sorted { Snapshot.recovered($0, now) < Snapshot.recovered($1, now) }.prefix(4)) : s.muscles
        VStack(spacing: small ? 9 : 2.5) {
            ForEach(sorted, id: \.label) { m in
                let v = Snapshot.recovered(m, now), color: Color = v >= 0.9 ? .green : v >= 0.55 ? .yellow : .red
                if small {
                    VStack(spacing: 3) { HStack { name(m); Spacer(); percent(v) }; bar(v, color) }
                } else {
                    HStack(spacing: 10) { name(m).frame(width: 72, alignment: .leading); bar(v, color); percent(v).frame(width: 36, alignment: .trailing) }
                }
            }
        }
    }
    private func name(_ m: Snapshot.Muscle) -> some View { Text(m.label).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white).lineLimit(1) }
    private func percent(_ v: Double) -> some View { Text("\(Int(v * 100))%").font(.system(size: 11, weight: .bold)).monospacedDigit().foregroundStyle(Skin.dim) }
    private func bar(_ v: Double, _ color: Color) -> some View {
        GeometryReader { g in
            ZStack(alignment: .leading) { Capsule().fill(.white.opacity(0.13)); Capsule().fill(color.gradient).frame(width: max(5, g.size.width * v)) }
        }.frame(height: 5)
    }
}
struct RecoveryView: View {
    var s: Snapshot; var now: Date; var small = false
    var body: some View {
        VStack(alignment: .leading, spacing: small ? 9 : 5) { Head(icon: "bolt.heart.fill", text: "Récupération", color: .green); Muscles(s: s, now: now, small: small) }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

// ---------- Eau ----------
@available(iOS 17.0, *)
struct AddWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "Ajouter un verre d'eau"
    static var isDiscoverable: Bool = false
    func perform() async throws -> some IntentResult {
        var taps = MuscuStore.waterTaps(); taps[MuscuStore.dayKey(Date()), default: 0] += 1
        MuscuStore.setWaterTaps(taps)
        return .result()
    }
}
@available(iOS 17.0, *)
struct WaterView: View {
    var s: Snapshot; var now: Date; var taps: [String: Int]
    var body: some View {
        let n = s.glasses(now, taps), liters = (Double(n) * 0.25).formatted(.number.precision(.fractionLength(0...2)).locale(Locale(identifier: "fr_FR")))
        VStack(spacing: 8) {
            Ring(value: Double(n) / Double(max(1, s.water.goal)), width: 10, style: AnyShapeStyle(LinearGradient(colors: [Skin.blue, Color(red: 0.18, green: 0.5, blue: 1)], startPoint: .top, endPoint: .bottom))) {
                VStack(spacing: -1) {
                    HStack(alignment: .firstTextBaseline, spacing: 2) { Text(liters).font(.system(size: 23, weight: .bold, design: .rounded)); Text("L").font(.system(size: 13, weight: .bold)) }.foregroundStyle(.white)
                    Text("\(n)/\(s.water.goal)").font(.system(size: 11, weight: .semibold)).foregroundStyle(Skin.dim)
                }
            }
            Button(intent: AddWaterIntent()) {
                Label("Verre", systemImage: "plus").font(.system(size: 13, weight: .bold)).foregroundStyle(Skin.blue)
                    .frame(maxWidth: .infinity).padding(.vertical, 7).background(Skin.blue.opacity(0.2), in: Capsule())
            }.buttonStyle(.plain)
        }
    }
}

// ---------- Tableau de bord ----------
struct DashView: View {
    var s: Snapshot; var now: Date
    var body: some View {
        VStack(spacing: 11) {
            NextMedium(s: s).frame(height: 108)
            Divider().overlay(.white.opacity(0.2))
            Days(s: s, now: now, size: 25)
            Muscles(s: s, now: now)
        }
    }
}

// MARK: Musique dans la Dynamic Island

struct Cover: View {
    let song: Song
    let round: Bool
    var body: some View {
        GeometryReader { g in
            let shape = RoundedRectangle(cornerRadius: round ? g.size.width / 2 : g.size.width * 0.24, style: .continuous)
            if let d = song.cover, let pic = UIImage(data: d) { Image(uiImage: pic).resizable().scaledToFill().frame(width: g.size.width, height: g.size.height).clipShape(shape) }
            else { shape.fill(.white.opacity(0.18)).overlay(Image(systemName: "music.note").font(.system(size: g.size.width * 0.45, weight: .bold)).foregroundStyle(.white)) }
        }
    }
}
struct MusicRow: View {
    let song: Song
    var body: some View {
        HStack(spacing: 10) {
            Cover(song: song, round: false).frame(width: 36, height: 36)
            VStack(alignment: .leading, spacing: 1) {
                Text(song.title).font(.system(size: 14, weight: .bold)).foregroundStyle(.white).lineLimit(1)
                Text(song.artist).font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.65)).lineLimit(1)
            }
            Spacer(minLength: 4)
            button("prev", "backward.fill", 15, "Précédent"); button("toggle", song.playing ? "pause.fill" : "play.fill", 20, song.playing ? "Pause" : "Lecture"); button("next", "forward.fill", 15, "Suivant")
        }
    }
    private func button(_ action: String, _ icon: String, _ size: CGFloat, _ label: String) -> some View {
        Button(intent: MusicIntent(action)) { Image(systemName: icon).font(.system(size: size, weight: .bold)).foregroundStyle(.white).frame(width: 34, height: 36).contentShape(Rectangle()) }
            .buttonStyle(.plain).accessibilityLabel(label)
    }
}
