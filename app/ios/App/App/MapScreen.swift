import MapKit
import UIKit

final class Pin: NSObject, MKAnnotation {
    let key: String
    let title: String?
    let coordinate: CLLocationCoordinate2D
    let saved: Bool

    init(key: String, name: String, at: CLLocationCoordinate2D, saved: Bool) {
        self.key = key
        title = name
        coordinate = at
        self.saved = saved
    }
}

// Every NOAA tide station on Apple Maps. Tap one for its tides, or press and hold the water
// to save a fishing spot.
final class MapScreen: UIViewController, MKMapViewDelegate {
    enum Choice { case place(String), point(CLLocationCoordinate2D), none }

    private let map = MKMapView()
    private let pins: [Pin]
    private let start: MKCoordinateRegion
    private var done: ((Choice) -> Void)?

    init(pins: [Pin], center: CLLocationCoordinate2D, close: Bool, done: @escaping (Choice) -> Void) {
        self.pins = pins
        self.done = done
        start = MKCoordinateRegion(center: center, span: close ? .init(latitudeDelta: 0.5, longitudeDelta: 0.5) : .init(latitudeDelta: 34, longitudeDelta: 50))
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Tide stations"
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .close, target: self, action: #selector(close))
        let layers = UIBarButtonItem(image: UIImage(systemName: "square.2.layers.3d"), style: .plain, target: self, action: #selector(switchLayer))
        layers.accessibilityLabel = "Switch between map and satellite"
        navigationItem.rightBarButtonItem = layers

        map.delegate = self
        map.pointOfInterestFilter = MKPointOfInterestFilter(including: [.beach, .marina])
        map.register(MKMarkerAnnotationView.self, forAnnotationViewWithReuseIdentifier: "pin")
        map.register(MKMarkerAnnotationView.self, forAnnotationViewWithReuseIdentifier: MKMapViewDefaultClusterAnnotationViewReuseIdentifier)
        map.region = start
        let status = CLLocationManager().authorizationStatus
        map.showsUserLocation = status == .authorizedWhenInUse || status == .authorizedAlways
        map.addAnnotations(pins.filter(\.saved))
        showVisible()
        map.addGestureRecognizer(UILongPressGestureRecognizer(target: self, action: #selector(held)))
        view.addSubview(map)

        let hint = UILabel()
        hint.text = "Zoom in for more. Hold to save a spot."
        hint.font = .preferredFont(forTextStyle: .footnote)
        hint.textAlignment = .center
        hint.backgroundColor = UIColor(red: 0.03, green: 0.13, blue: 0.26, alpha: 0.88)
        hint.textColor = .white
        hint.layer.cornerRadius = 17
        hint.clipsToBounds = true
        view.addSubview(hint)

        for v in [map, hint] { v.translatesAutoresizingMaskIntoConstraints = false }
        NSLayoutConstraint.activate([
            map.topAnchor.constraint(equalTo: view.topAnchor), map.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            map.leadingAnchor.constraint(equalTo: view.leadingAnchor), map.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            hint.centerXAnchor.constraint(equalTo: view.centerXAnchor), hint.heightAnchor.constraint(equalToConstant: 34),
            hint.widthAnchor.constraint(equalTo: hint.heightAnchor, multiplier: 8.4), hint.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -28)
        ])
    }

    func mapView(_ map: MKMapView, regionDidChangeAnimated animated: Bool) { showVisible() }

    // Only stations on or near the screen are on the map. Zoomed far out, a spread-out sample
    // stands in for the rest, which keeps panning smooth with about 3,500 stations.
    private func showVisible() {
        let r = map.visibleMapRect, area = r.insetBy(dx: -r.width * 0.25, dy: -r.height * 0.25)
        var want = pins.filter { !$0.saved && area.contains(MKMapPoint($0.coordinate)) }
        if want.count > 250 {
            let cell = area.width / 14
            var seen = Set<[Int]>()
            want = want.filter { let p = MKMapPoint($0.coordinate); return seen.insert([Int(p.x / cell), Int(p.y / cell)]).inserted }
        }
        let keep = Set(want), now = Set(map.annotations.compactMap { $0 as? Pin }.filter { !$0.saved })
        map.removeAnnotations(Array(now.subtracting(keep)))
        map.addAnnotations(Array(keep.subtracting(now)))
    }

    func mapView(_ map: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
        if annotation is MKClusterAnnotation {
            let v = map.dequeueReusableAnnotationView(withIdentifier: MKMapViewDefaultClusterAnnotationViewReuseIdentifier, for: annotation)
            (v as? MKMarkerAnnotationView)?.markerTintColor = UIColor(red: 0.04, green: 0.5, blue: 0.62, alpha: 1)
            return v
        }
        guard let pin = annotation as? Pin else { return nil }   // Apple draws the blue dot
        let v = map.dequeueReusableAnnotationView(withIdentifier: "pin", for: pin) as? MKMarkerAnnotationView
        v?.markerTintColor = pin.saved ? UIColor(red: 0.88, green: 0.54, blue: 0, alpha: 1) : UIColor(red: 0.04, green: 0.5, blue: 0.62, alpha: 1)
        v?.glyphImage = UIImage(systemName: pin.saved ? "star.fill" : "water.waves")
        v?.clusteringIdentifier = pin.saved ? nil : "stations"
        v?.displayPriority = pin.saved ? .required : .defaultHigh
        v?.canShowCallout = true
        let go = UIButton(type: .system)
        go.setTitle("See tides", for: .normal)
        go.sizeToFit()
        v?.rightCalloutAccessoryView = go
        return v
    }

    func mapView(_ map: MKMapView, annotationView view: MKAnnotationView, calloutAccessoryControlTapped control: UIControl) {
        if let pin = view.annotation as? Pin { finish(.place(pin.key)) }
    }

    func mapView(_ map: MKMapView, didSelect view: MKAnnotationView) {
        guard let cluster = view.annotation as? MKClusterAnnotation else { return }
        map.deselectAnnotation(cluster, animated: false)
        map.showAnnotations(cluster.memberAnnotations, animated: true)
    }

    @objc private func held(_ g: UILongPressGestureRecognizer) {
        guard g.state == .began else { return }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        finish(.point(map.convert(g.location(in: map), toCoordinateFrom: map)))
    }

    @objc private func switchLayer() { map.mapType = map.mapType == .standard ? .hybrid : .standard }
    @objc private func close() { finish(.none) }

    private func finish(_ choice: Choice) {
        let done = self.done
        self.done = nil
        dismiss(animated: true) { done?(choice) }
    }
}
