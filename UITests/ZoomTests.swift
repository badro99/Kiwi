import XCTest
final class ZoomTests: XCTestCase {
  let base = "http://localhost:4101"
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let kiwi = XCUIApplication(bundleIdentifier: "com.kiwios.pro")
  var n = 0
  override func setUp() { continueAfterFailure = true }

  func http(_ path: String, _ body: [String: Any]? = nil) -> [String: Any] {
    var r = URLRequest(url: URL(string: base + path)!); r.timeoutInterval = 5
    if let b = body { r.httpMethod = "POST"; r.httpBody = try? JSONSerialization.data(withJSONObject: b) }
    let s = DispatchSemaphore(value: 0); var o: [String: Any] = [:]
    URLSession.shared.dataTask(with: r) { d, _, e in
      if let d = d, let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { o = j }
      if let e = e { print("HTTP", e.localizedDescription) }
      s.signal() }.resume()
    _ = s.wait(timeout: .now() + 6); return o
  }
  /* A slow runner sometimes misses a read: scale 0 is "no answer", never a zoom. */
  func state() -> [String: Any] { var s: [String: Any] = [:]; for _ in 0..<8 { s = http("/__state"); if num(s["scale"]) > 0 { return s }; usleep(500_000) }; return s }
  func shot(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
  func num(_ v: Any?) -> Double { (v as? NSNumber)?.doubleValue ?? 0 }

  /* Opens a surface fresh and waits until its page says it is ready. */
  func open(_ where_: String, _ page: String) -> Bool {
    n += 1; let id = "\(where_)-\(n)-\(Int(Date().timeIntervalSince1970))"
    if where_ == "app" {
      kiwi.terminate()
      _ = http("/__apppage?set=" + page.addingPercentEncoding(withAllowedCharacters: .alphanumerics)! + "&n=" + id)
      kiwi.launch()
    } else {
      XCUIDevice.shared.system.open(URL(string: "\(base)/\(page)\(page.contains("?") ? "&" : "?")n=\(id)")!)
    }
    for _ in 0..<60 { let s = http("/__state"); if s["n"] as? String == id, s["ready"] as? Bool == true { return true }; usleep(500_000) }
    return false
  }

  func surface(_ where_: String, _ name: String, _ page: String, points: [(Double, Double)]) {
    let app = where_ == "app" ? kiwi : safari
    var offX = 0.0, offY = 0.0, calibrated = false
    guard open(where_, page) else {
      shot("\(where_)-\(name)-NOT-READY")
      _ = http("/__result", ["where": where_, "page": name, "test": "open", "ok": false, "state": http("/__state")]); return }
    let start = http("/__state"); shot("\(where_)-\(name)-start")
    _ = http("/__result", ["where": where_, "page": name, "test": "open", "ok": true, "scale": num(start["scale"]), "viewport": start["viewport"] ?? "", "iw": num(start["iw"]), "sw": num(start["sw"])])
    let W = app.frame.width, H = app.frame.height
    for (i, p) in points.enumerated() {
      if i > 0 && !open(where_, page) { continue }
      let sx = W * p.0, sy = H * p.1
      app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: sx, dy: sy)).doubleTap()
      usleep(1_200_000)
      let s = state(), t = s["touch"] as? [String: Any] ?? [:]
      if !calibrated, t["x"] != nil, num(s["scale"]) == 1 { offX = sx - num(t["x"]); offY = sy - num(t["y"]); calibrated = true }
      _ = http("/__result", ["where": where_, "page": name, "test": "double-tap", "at": "\(Int(p.0*100)),\(Int(p.1*100))", "touched": t["n"] != nil, "scale": num(s["scale"]), "vw": num(s["vw"]), "iw": num(s["iw"]), "el": t["el"] ?? "", "scroller": t["scroller"] ?? ""])
      if num(s["scale"]) > 0 && num(s["scale"]) != 1 { shot("\(where_)-\(name)-doubletap-\(i)-ZOOMED") }
    }
    guard open(where_, page) else { return }
    let list = http("/__state")["inputs"] as? [[String: Any]] ?? []
    if list.isEmpty { _ = http("/__result", ["where": where_, "page": name, "test": "focus", "none": true]) }
    for f in list.prefix(2) {
      if !calibrated { break }
      app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: num(f["x"]) + offX, dy: num(f["y"]) + offY)).tap()
      usleep(2_000_000)
      let s = state()
      _ = http("/__result", ["where": where_, "page": name, "test": "focus", "field": f["id"] ?? "", "font": num(f["font"]), "focused": s["focus"] ?? "", "scale": num(s["scale"]), "vw": num(s["vw"]), "iw": num(s["iw"])])
      shot("\(where_)-\(name)-focus\(num(s["scale"]) > 0 && num(s["scale"]) != 1 ? "-ZOOMED" : "")")
    }
  }

  let grid: [(Double, Double)] = [(0.5, 0.3), (0.3, 0.45), (0.7, 0.55), (0.5, 0.65), (0.25, 0.78)]
  func testSafariDashboard() { surface("safari", "dashboard-home", "dashboard.html", points: grid) }
  func testSafariTransactions() { surface("safari", "dashboard-transactions", "dashboard.html?plan=transactions", points: grid) }
  func testSafariTeamSearch() { surface("safari", "dashboard-team", "dashboard.html?plan=equipe", points: [(0.5, 0.35)]) }
  func testAppTeamSearch() { surface("app", "dashboard-team", "dashboard.html?plan=equipe", points: [(0.5, 0.35)]) }
  /* Control: the same field in small text, which iOS zooms on unless it is capped. */
  func testSafariSmallField() { surface("safari", "small-field", "dashboard.html?plan=equipe&small=1", points: [(0.5, 0.35)]) }
  func testAppSmallField() { surface("app", "small-field", "dashboard.html?plan=equipe&small=1", points: [(0.5, 0.35)]) }
  func testSafariTill() { surface("safari", "till", "kiwi-caisse.html?demo=restaurant&skin=2027", points: grid) }
  func testAppLogin() { surface("app", "login", "shell", points: [(0.5, 0.3), (0.5, 0.6)]) }
  func testAppDashboard() { surface("app", "dashboard-transactions", "dashboard.html?plan=transactions", points: grid) }
  func testAppTill() { surface("app", "till", "kiwi-caisse.html?demo=restaurant&skin=2027", points: grid) }
}
