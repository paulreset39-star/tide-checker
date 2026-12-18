import AppIntents
import SwiftUI
import WidgetKit

// MARK: Choosing a spot (press and hold the widget → Edit Widget)

struct SpotEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Spot"
    static let defaultQuery = SpotQuery()
    let id: String
    let name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct SpotQuery: EntityQuery {
    func entities(for ids: [String]) async throws -> [SpotEntity] { all.filter { ids.contains($0.id) } }
    func suggestedEntities() async throws -> [SpotEntity] { all }
    func defaultResult() async -> SpotEntity? { all.first }
    private var all: [SpotEntity] { SharedStore.spots.map { SpotEntity(id: $0.key, name: $0.name) } }
}

struct ChooseSpot: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Choose a spot"
    static let description = IntentDescription("Shows tides for one of your saved spots.")
    @Parameter(title: "Spot") var spot: SpotEntity?
}

// MARK: Timeline

struct TideEntry: TimelineEntry {
    let date: Date
    let spot: SharedSpot?
}

struct TideProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> TideEntry { TideEntry(date: .now, spot: nil) }

    func snapshot(for choice: ChooseSpot, in context: Context) async -> TideEntry { TideEntry(date: .now, spot: pick(choice)) }

    func timeline(for choice: ChooseSpot, in context: Context) async -> Timeline<TideEntry> {
        guard var spot = pick(choice) else { return Timeline(entries: [TideEntry(date: .now, spot: nil)], policy: .after(.now + 3600)) }
        // if the app hasn't been opened for a while, get the next days straight from NOAA
        if (spot.events.last?.t ?? 0) < Date.now.timeIntervalSince1970 + 2 * 86400, let fresh = try? await Self.fetch(spot) { spot.events = fresh }
        let quarter = (Date.now.timeIntervalSince1970 / 900).rounded(.down) * 900
        let entries = [TideEntry(date: .now, spot: spot)] + (1...48).map { TideEntry(date: Date(timeIntervalSince1970: quarter + Double($0) * 900), spot: spot) }
        return Timeline(entries: entries, policy: .after(.now + 6 * 3600))
    }

    private func pick(_ choice: ChooseSpot) -> SharedSpot? {
        let all = SharedStore.spots
        return all.first { $0.key == choice.spot?.id } ?? all.first
    }

    private struct Answer: Decodable {
        struct Item: Decodable { let t: String; let v: String; let type: String }
        let predictions: [Item]
    }

    private static func fetch(_ spot: SharedSpot) async throws -> [TideEvent] {
        let day = DateFormatter()
        day.timeZone = TimeZone(secondsFromGMT: 0)
        day.locale = Locale(identifier: "en_US_POSIX")
        day.dateFormat = "yyyyMMdd"
        var url = URLComponents(string: "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter")!
        url.queryItems = ["product": "predictions", "application": "tide_watcher", "datum": "MLLW", "units": "english", "format": "json", "interval": "hilo", "time_zone": "gmt",
                          "station": spot.station, "begin_date": day.string(from: .now - 86400), "end_date": day.string(from: .now + 6 * 86400)].map { URLQueryItem(name: $0.key, value: $0.value) }
        let (data, _) = try await URLSession.shared.data(from: url.url!)
        day.dateFormat = "yyyy-MM-dd HH:mm"
        // the local clock offset carries over from the last day the app saved
        let offset = spot.events.last?.o ?? 0
        return try JSONDecoder().decode(Answer.self, from: data).predictions.compactMap { p in
            guard let t = day.date(from: p.t), let v = Double(p.v) else { return nil }
            return TideEvent(t: t.timeIntervalSince1970, v: v, h: p.type == "H", o: offset)
        }
    }
}

// MARK: Views

private let tideBlue = Color(red: 0.44, green: 0.84, blue: 0.96)
private let sand = Color(red: 1, green: 0.77, blue: 0.42)
private func feet(_ v: Double) -> String { String(format: "%.1f", v) }

// The next 24 hours of water, with a dot for now
struct Curve: View {
    let spot: SharedSpot
    let now: Date

    var body: some View {
        GeometryReader { g in
            let start = now - 4 * 3600, span = 24.0 * 3600
            let points = stride(from: 0.0, through: span, by: 1200).compactMap { s in spot.height(at: start + s).map { (s / span, $0) } }
            let low = points.map(\.1).min() ?? 0, high = points.map(\.1).max() ?? 1
            let place = { (x: Double, v: Double) in CGPoint(x: x * g.size.width, y: 5 + (g.size.height - 10) * (1 - (v - low) / max(high - low, 0.1))) }
            let line = Path { p in p.addLines(points.map { place($0.0, $0.1) }) }
            if points.count > 2 {
                Path { p in
                    p.addPath(line)
                    p.addLine(to: CGPoint(x: points.last!.0 * g.size.width, y: g.size.height))
                    p.addLine(to: CGPoint(x: points.first!.0 * g.size.width, y: g.size.height))
                }
                .fill(LinearGradient(colors: [tideBlue.opacity(0.45), tideBlue.opacity(0.02)], startPoint: .top, endPoint: .bottom))
                line.stroke(tideBlue, style: StrokeStyle(lineWidth: 2, lineJoin: .round))
                if let h = spot.height(at: now) {
                    Circle().fill(sand).frame(width: 9, height: 9).position(place(4.0 / 24, h))
                }
            }
        }
        .accessibilityHidden(true)
    }
}

struct TideWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: TideEntry

    var body: some View {
        if let spot = entry.spot, let next = spot.next(after: entry.date), let height = spot.height(at: entry.date) {
            content(spot, next, height).widgetURL(URL(string: "tides://spot/\(spot.key)"))
        } else {
            Text(family == .accessoryCircular ? "–" : "Open the app and save a spot").font(.caption).multilineTextAlignment(.center)
        }
    }

    @ViewBuilder private func content(_ spot: SharedSpot, _ next: TideEvent, _ height: Double) -> some View {
        let arrow = next.h ? "arrow.up" : "arrow.down", kind = next.h ? "High" : "Low"
        switch family {
        case .accessoryInline:
            Label("\(feet(height)) ft, \(kind.lowercased()) \(spot.clock(next.t))", systemImage: arrow)
        case .accessoryCircular:
            let previous = spot.events.last { $0.t <= entry.date.timeIntervalSince1970 }?.v ?? height
            Gauge(value: height, in: min(previous, next.v, height)...max(previous, next.v, height + 0.01)) {
                Image(systemName: arrow)
            } currentValueLabel: { Text(feet(height)) }
            .gaugeStyle(.accessoryCircular)
            .accessibilityLabel("Tide \(feet(height)) feet, \(next.h ? "rising" : "falling")")
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(spot.name).font(.headline).lineLimit(1).widgetAccentable()
                Label("\(feet(height)) ft \(next.h ? "rising" : "falling")", systemImage: arrow)
                Text("\(kind) \(feet(next.v)) ft at \(spot.clock(next.t))").foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .systemMedium:
            HStack(spacing: 16) {
                now(spot, next, height).frame(width: 118, alignment: .leading)
                VStack(alignment: .leading, spacing: 6) {
                    Curve(spot: spot, now: entry.date)
                    HStack {
                        ForEach(spot.events.filter { $0.t > entry.date.timeIntervalSince1970 }.prefix(2), id: \.t) { e in
                            VStack(alignment: .leading, spacing: 0) {
                                Text("\(e.h ? "High" : "Low") \(feet(e.v))").font(.caption.weight(.semibold))
                                Text(spot.clock(e.t)).font(.caption2).opacity(0.75)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    if let w = spot.window(after: entry.date) {
                        Text("Fish \(spot.day(w.from, from: entry.date))\(spot.clock(w.from)) to \(spot.clock(w.to))").font(.caption2).foregroundStyle(Color(red: 0.49, green: 0.91, blue: 0.64)).lineLimit(1).minimumScaleFactor(0.8)
                    }
                }
            }
            .foregroundStyle(.white)
        default:
            now(spot, next, height).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).foregroundStyle(.white)
        }
    }

    private func now(_ spot: SharedSpot, _ next: TideEvent, _ height: Double) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(spot.name).font(.footnote.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.85)
            Spacer(minLength: 0)
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(feet(height)).font(.system(size: 42, weight: .light)).monospacedDigit()
                Text("ft").font(.footnote)
                Image(systemName: next.h ? "arrow.up" : "arrow.down").font(.footnote.weight(.bold)).foregroundStyle(tideBlue)
            }
            .lineLimit(1).minimumScaleFactor(0.7)
            Text("\(next.h ? "High" : "Low") \(feet(next.v)) ft").font(.caption.weight(.semibold))
            Text("at \(spot.clock(next.t))").font(.caption).opacity(0.8)
        }
    }
}

@main
struct TideWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "TideWidget", intent: ChooseSpot.self, provider: TideProvider()) { entry in
            TideWidgetView(entry: entry)
                .containerBackground(for: .widget) {
                    LinearGradient(colors: [Color(red: 0.05, green: 0.15, blue: 0.38), Color(red: 0.07, green: 0.31, blue: 0.5), Color(red: 0.04, green: 0.39, blue: 0.47)], startPoint: .top, endPoint: .bottom)
                }
        }
        .configurationDisplayName("Tide now")
        .description("The tide, which way it's moving, and what's next.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
