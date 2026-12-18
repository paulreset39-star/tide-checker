import Capacitor
import CoreLocation
import UIKit
import UserNotifications
import WidgetKit

// Native features the page can call: haptics, location, Apple Maps, alerts and widgets.
@objc(TideNative)
class TideNative: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    let identifier = "TideNative"
    let jsName = "TideNative"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(#selector(haptic(_:))),
        CAPPluginMethod(#selector(locationStatus(_:))),
        CAPPluginMethod(#selector(locate(_:))),
        CAPPluginMethod(#selector(openMap(_:))),
        CAPPluginMethod(#selector(allowAlerts(_:))),
        CAPPluginMethod(#selector(scheduleAlerts(_:))),
        CAPPluginMethod(#selector(shareSpots(_:))),
        CAPPluginMethod(#selector(launchSpot(_:)))
    ]

    private let tick = UISelectionFeedbackGenerator()
    private let light = UIImpactFeedbackGenerator(style: .light)
    private var manager: CLLocationManager?
    private var waiting: [CAPPluginCall] = []

    @objc func haptic(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "tick"
        DispatchQueue.main.async {
            switch kind {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "light": self.light.impactOccurred()
            default: self.tick.selectionChanged(); self.tick.prepare()
            }
            call.resolve()
        }
    }

    // MARK: Location. Used on the phone to find the nearest stations; never sent anywhere.

    @objc func locationStatus(_ call: CAPPluginCall) {
        let status = CLLocationManager().authorizationStatus
        call.resolve(["allowed": status == .authorizedWhenInUse || status == .authorizedAlways])
    }

    @objc func locate(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.waiting.append(call)
            if self.manager == nil {
                let m = CLLocationManager()
                m.desiredAccuracy = kCLLocationAccuracyHundredMeters
                self.manager = m
                m.delegate = self   // reports the current permission straight away
            } else {
                self.locationManagerDidChangeAuthorization(self.manager!)
            }
        }
    }

    func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        guard !waiting.isEmpty else { return }
        switch m.authorizationStatus {
        case .notDetermined: m.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways: m.requestLocation()
        default: finish(error: "Location is off for this app. Turn it on in the iPhone's Settings app, under T!DE WATCHER, or search instead.")
        }
    }

    func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let c = locations.last?.coordinate else { return }
        waiting.forEach { $0.resolve(["lat": c.latitude, "lng": c.longitude]) }
        waiting = []
    }

    func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {
        finish(error: "Couldn't get your location right now. Try again outside, or search instead.")
    }

    private func finish(error: String) {
        waiting.forEach { $0.reject(error) }
        waiting = []
    }

    // MARK: Map

    @objc func openMap(_ call: CAPPluginCall) {
        func pins(_ name: String, saved: Bool) -> [Pin] {
            (call.getArray(name) ?? []).compactMap { item in
                guard let o = item as? JSObject, let key = o["key"] as? String, let name = o["name"] as? String,
                      let lat = (o["lat"] as? NSNumber)?.doubleValue, let lng = (o["lng"] as? NSNumber)?.doubleValue else { return nil }
                return Pin(key: key, name: name, at: CLLocationCoordinate2D(latitude: lat, longitude: lng), saved: saved)
            }
        }
        let saved = pins("saved", saved: true), keys = Set(saved.map(\.key))
        let all = pins("stations", saved: false).filter { !keys.contains($0.key) } + saved
        let center = CLLocationCoordinate2D(latitude: call.getDouble("lat") ?? 37, longitude: call.getDouble("lng") ?? -96)
        let close = (call.getDouble("zoom") ?? 4) > 6
        DispatchQueue.main.async {
            let map = MapScreen(pins: all, center: center, close: close) { choice in
                switch choice {
                case .place(let key): call.resolve(["key": key])
                case .point(let c): call.resolve(["lat": c.latitude, "lng": c.longitude])
                case .none: call.resolve()
                }
            }
            let nav = UINavigationController(rootViewController: map)
            nav.modalPresentationStyle = .fullScreen
            nav.overrideUserInterfaceStyle = .dark
            self.bridge?.viewController?.present(nav, animated: true)
        }
    }

    // MARK: Alerts

    @objc func allowAlerts(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { ok, _ in
            call.resolve(["allowed": ok])
        }
    }

    @objc func scheduleAlerts(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        for (i, item) in (call.getArray("items") ?? []).enumerated() {
            guard let o = item as? JSObject, let at = (o["at"] as? NSNumber)?.doubleValue, let title = o["title"] as? String else { continue }
            let delay = at - Date().timeIntervalSince1970
            guard delay > 1 else { continue }
            let content = UNMutableNotificationContent()
            content.title = title
            content.body = o["body"] as? String ?? ""
            content.sound = .default
            content.userInfo = ["spot": o["spot"] as? String ?? ""]
            center.add(UNNotificationRequest(identifier: "tide-\(i)", content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)))
        }
        call.resolve()
    }

    // MARK: Widgets

    @objc func shareSpots(_ call: CAPPluginCall) {
        guard let raw = call.getArray("spots"), let data = try? JSONSerialization.data(withJSONObject: raw),
              let spots = try? JSONDecoder().decode([SharedSpot].self, from: data) else { return call.reject("bad spots") }
        SharedStore.spots = spots
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func launchSpot(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(SpotLink.shared.pageReady().map { ["spot": $0] } ?? [:])
        }
    }
}

// Opens a spot from a widget or an alert, whether or not the page has loaded yet.
final class SpotLink: NSObject, UNUserNotificationCenterDelegate {
    static let shared = SpotLink()
    weak var web: CAPBridgeViewController?
    private var pending: String?
    private var ready = false

    func pageReady() -> String? {
        ready = true
        defer { pending = nil }
        return pending
    }

    // tides://spot/s9413745
    func open(_ url: URL) -> Bool {
        guard url.scheme == "tides", url.host == "spot" else { return false }
        open(spot: url.lastPathComponent)
        return true
    }

    func open(spot: String) {
        guard spot.range(of: "^[sp][A-Za-z0-9]+$", options: .regularExpression) != nil else { return }
        guard ready, let web else { pending = spot; return }
        web.dismiss(animated: false)
        web.webView?.evaluateJavaScript("window.openSpot && openSpot('\(spot)')")
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async {
        let spot = r.notification.request.content.userInfo["spot"] as? String ?? ""
        await MainActor.run { self.open(spot: spot) }
    }
}
