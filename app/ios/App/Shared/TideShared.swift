import Foundation

// Data the app hands to its widgets through the shared App Group container.
struct TideEvent: Codable {
    let t: Double   // seconds since 1970
    let v: Double   // feet above mean lower low water
    let h: Bool     // high tide?
    let o: Double   // local clock offset from UTC in seconds
}

struct FishingWindow: Codable {
    let from: Double
    let to: Double
    let score: Int
}

struct SharedSpot: Codable {
    let key: String
    let name: String
    let station: String
    var events: [TideEvent]
    let wins: [FishingWindow]

    func next(after date: Date) -> TideEvent? {
        events.first { $0.t > date.timeIntervalSince1970 }
    }

    // NOAA's own highs and lows, joined with a cosine curve
    func height(at date: Date) -> Double? {
        let t = date.timeIntervalSince1970
        guard let i = events.firstIndex(where: { $0.t >= t }), i > 0 else { return nil }
        let a = events[i - 1], b = events[i]
        return a.v + (b.v - a.v) * (1 - cos(.pi * (t - a.t) / (b.t - a.t))) / 2
    }

    func window(after date: Date) -> FishingWindow? {
        wins.first { $0.to > date.timeIntervalSince1970 }
    }

    // Times are always the spot's own local time
    func clock(_ seconds: Double) -> String { format(seconds, "h:mm a") }

    // "Sat " when the time falls on another day than `now`, otherwise nothing
    func day(_ seconds: Double, from now: Date) -> String {
        format(seconds, "yyyyMMdd") == format(now.timeIntervalSince1970, "yyyyMMdd") ? "" : format(seconds, "EEE ")
    }

    private func format(_ seconds: Double, _ pattern: String) -> String {
        let offset = events.min { abs($0.t - seconds) < abs($1.t - seconds) }?.o ?? 0
        let f = DateFormatter()
        f.timeZone = TimeZone(secondsFromGMT: Int(offset))
        f.locale = Locale(identifier: "en_US")
        f.dateFormat = pattern
        return f.string(from: Date(timeIntervalSince1970: seconds))
    }
}

enum SharedStore {
    static let group = "group.com.paulreset39.tides"
    static var defaults: UserDefaults? { UserDefaults(suiteName: group) }

    static var spots: [SharedSpot] {
        get {
            guard let data = defaults?.data(forKey: "spots") else { return [] }
            return (try? JSONDecoder().decode([SharedSpot].self, from: data)) ?? []
        }
        set { defaults?.set(try? JSONEncoder().encode(newValue), forKey: "spots") }
    }
}
