import SwiftUI
import Capacitor
import UserNotifications

// Swipe from the left edge to go back, like any iPhone app: the spot's page follows the
// finger and uncovers the search screen. WKWebView's own back gesture doesn't start here.
class SwipeBackViewController: CAPBridgeViewController {
    private var page: UIView?

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TideNative())
        SpotLink.shared.web = self
        UNUserNotificationCenter.current().delegate = SpotLink.shared   // Capacitor takes this over while loading
        guard let webView else { return }
        webView.isOpaque = false
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(swipe))
        edge.edges = .left
        webView.addGestureRecognizer(edge)
        webView.scrollView.panGestureRecognizer.require(toFail: edge)
    }

    @objc private func swipe(_ gesture: UIScreenEdgePanGestureRecognizer) {
        guard let webView else { return }
        let width = webView.bounds.width
        let x = max(0, gesture.translation(in: webView).x)

        switch gesture.state {
        case .began:
            // only when a spot is open (its address ends in #s<station id> or #p<saved spot>)
            guard page == nil, ["s", "p"].contains(webView.url?.fragment?.first),
                  let snapshot = webView.snapshotView(afterScreenUpdates: false) else { return }
            snapshot.frame = webView.bounds
            snapshot.layer.shadowOpacity = 0.25
            snapshot.layer.shadowRadius = 12
            webView.addSubview(snapshot)
            page = snapshot
            run("begin")
        case .changed:
            page?.transform = CGAffineTransform(translationX: x, y: 0)
        case .ended, .cancelled, .failed:
            guard let page else { return }
            let goBack = gesture.state == .ended && x + gesture.velocity(in: webView).x * 0.2 > width / 2
            if goBack { run("commit") }
            UIView.animate(withDuration: 0.25, delay: 0, options: .curveEaseOut) {
                page.transform = goBack ? CGAffineTransform(translationX: width + 20, y: 0) : .identity
            } completion: { _ in
                let finish = {
                    page.removeFromSuperview()
                    self.page = nil
                }
                if goBack { finish() } else {
                    // give the page a moment to redraw underneath before uncovering it
                    self.run("cancel") { DispatchQueue.main.asyncAfter(deadline: .now() + 0.1, execute: finish) }
                }
            }
        default:
            break
        }
    }

    private func run(_ step: String, then done: (() -> Void)? = nil) {
        webView?.evaluateJavaScript("window.swipeBack && swipeBack.\(step)()") { _, _ in done?() }
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SwipeBackViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
