// Reading one page of the web, when the person gives a link to an open call. The page is fetched once, without cookies
// and without leaving anything behind. If it comes back nearly empty (many sites write their text with scripts) or is
// refused, it is loaded once more in a web view nobody sees, which has no way to reach the app, and is then thrown away.
import Cocoa
import PDFKit
import WebKit

final class PageRead: NSObject, URLSessionDataDelegate {
    static let cap = 8 * 1024 * 1024          // bytes
    static let wait: TimeInterval = 20        // for the fetch, redirects included
    static let little = 600                   // fewer visible characters than this: try the web view
    static let agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)"   // what a web view on this Mac says
    private static var running: Set<PageRead> = []

    // reply comes once, on the main thread
    static func read(_ address: String, reply: @escaping ([String: Any]) -> Void) {
        let r = PageRead(reply)
        running.insert(r)
        r.start(address)
    }

    private var reply: (([String: Any]) -> Void)?
    private var session: URLSession?
    private var data = Data()
    private var response: HTTPURLResponse?
    private var refused = ""                  // why this side stopped the transfer
    private var hops = 0, cut = false, secondTry: URL?, firstError: Error?
    private var began = Date()
    private var viewer: HiddenPage?
    private var out: [String: Any] = ["ok": false, "status": 0, "url": "", "type": "html", "html": "", "text": "", "rendered": false, "error": ""]

    private init(_ reply: @escaping ([String: Any]) -> Void) { self.reply = reply }

    private func finish(_ more: [String: Any] = [:]) {
        guard let reply = reply else { return }
        self.reply = nil
        out.merge(more) { $1 }
        session?.invalidateAndCancel(); session = nil
        viewer?.close(); viewer = nil
        PageRead.running.remove(self)
        reply(out)
    }

    // MARK: addresses
    // typed without a scheme ("example.org/call") is taken as https; anything that is not a web address is refused
    static func webURL(_ text: String) -> URL? {
        var t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.range(of: "^[A-Za-z0-9.-]+\\.[A-Za-z]{2,}(:[0-9]+)?([/?#]|$)", options: .regularExpression) != nil { t = "https://" + t }
        guard let u = URL(string: t), ok(u) else { return nil }
        return u
    }
    static func ok(_ u: URL) -> Bool { ["http", "https"].contains(u.scheme?.lowercased() ?? "") && !(u.host ?? "").isEmpty }
    static func here(_ u: URL) -> Bool {      // this computer
        let h = (u.host ?? "").lowercased()
        return h == "localhost" || h.hasSuffix(".localhost") || h == "::1" || h == "[::1]" || h == "0.0.0.0" || h.range(of: "^127\\.[0-9.]+$", options: .regularExpression) != nil
    }
    static func near(_ u: URL) -> Bool {      // this computer or the network of the house
        let h = (u.host ?? "").lowercased()
        return here(u) || h.hasSuffix(".local") || !h.contains(".") || h.range(of: "^\\[?(f[cd][0-9a-f]{2}|fe80|::ffff):", options: .regularExpression) != nil
            || h.range(of: "^(10\\.|192\\.168\\.|169\\.254\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.)[0-9.]+$", options: .regularExpression) != nil
    }
    private static func with(_ scheme: String, _ u: URL) -> URL {
        var c = URLComponents(url: u, resolvingAgainstBaseURL: true)
        c?.scheme = scheme
        if (scheme == "https" && c?.port == 80) { c?.port = nil }
        return c?.url ?? u
    }

    // MARK: the fetch
    private func start(_ address: String) {
        guard let u = PageRead.webURL(address) else { out["url"] = address; finish(["error": "this is not a web address"]); return }
        out["url"] = u.absoluteString
        // whatever happens, there is an answer
        DispatchQueue.main.asyncAfter(deadline: .now() + PageRead.wait + HiddenPage.wait + 8) { [weak self] in self?.finish(["error": "the page took too long"]) }
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpCookieStorage = nil; cfg.httpShouldSetCookies = false; cfg.httpCookieAcceptPolicy = .never
        cfg.urlCache = nil; cfg.urlCredentialStorage = nil
        session = URLSession(configuration: cfg, delegate: self, delegateQueue: .main)
        if u.scheme?.lowercased() == "http" && !PageRead.here(u) { secondTry = u; load(PageRead.with("https", u), 10) } else { load(u, PageRead.wait) }
    }

    private func load(_ u: URL, _ seconds: TimeInterval) {
        data = Data(); response = nil; refused = ""; hops = 0; cut = false
        var req = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: seconds)
        req.setValue(PageRead.agent, forHTTPHeaderField: "User-Agent")
        req.setValue("text/html,application/xhtml+xml,application/pdf;q=0.9,text/plain;q=0.8,*/*;q=0.5", forHTTPHeaderField: "Accept")
        guard let task = session?.dataTask(with: req) else { return }
        task.resume()
        // timeoutInterval only counts silence; a page that trickles in is stopped here
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self, weak task] in
            guard let self = self, let task = task, task.state != .completed, self.reply != nil else { return }
            self.refused = "the page took too long"; task.cancel()
        }
    }

    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest, completionHandler go: @escaping (URLRequest?) -> Void) {
        hops += 1
        guard var to = newRequest.url, PageRead.ok(to) else { refused = "the page leads to an address that is not a web page"; go(nil); task.cancel(); return }
        if hops > 10 { refused = "the page keeps leading somewhere else"; go(nil); task.cancel(); return }
        if let from = r.url, !PageRead.near(from), PageRead.near(to) { refused = "the page leads to an address inside this network"; go(nil); task.cancel(); return }
        if to.scheme?.lowercased() == "http" && !PageRead.near(to) { to = PageRead.with("https", to) }
        var next = newRequest; next.url = to
        go(next)
    }

    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive r: URLResponse, completionHandler go: @escaping (URLSession.ResponseDisposition) -> Void) {
        response = r as? HTTPURLResponse
        go(.allow)
    }

    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive d: Data) {
        guard !cut else { return }
        data.append(d)
        if data.count > PageRead.cap { data = data.prefix(PageRead.cap); cut = true; dataTask.cancel() }
    }

    func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard reply != nil else { return }
        if !refused.isEmpty || (error != nil && !cut) {
            if let plain = secondTry, refused.isEmpty || response == nil { secondTry = nil; firstError = error; load(plain, max(3, PageRead.wait - Date().timeIntervalSince(began))); return }
            finish(["error": refused.isEmpty ? PageRead.say(error, after: firstError) : refused, "status": response?.statusCode ?? 0]); return
        }
        guard let r = response else { finish(["error": "no answer from the page"]); return }
        let status = r.statusCode, at = r.url ?? URL(string: "about:blank")!
        out["status"] = status; out["url"] = at.absoluteString
        let mime = (r.mimeType ?? "").lowercased(), bytes = data, charset = r.textEncodingName, wasCut = cut
        DispatchQueue.global(qos: .userInitiated).async {
            let got = PageRead.understand(bytes, mime: mime, charset: charset, cut: wasCut)
            let seen = got["type"] as? String == "html" ? PageRead.visible(got["html"] as? String ?? "") : PageRead.little
            DispatchQueue.main.async { self.settle(got, seen: seen, status: status, at: at) }
        }
    }

    private func settle(_ got: [String: Any], seen: Int, status: Int, at: URL) {
        guard reply != nil else { return }
        out.merge(got) { $1 }
        let failed = (got["error"] as? String ?? "") != ""
        func end() {
            let s = out["status"] as? Int ?? 0
            if s >= 400 { finish(["ok": false, "error": s == 403 || s == 429 ? "the site does not let the app read this page (\(s))" : s == 404 || s == 410 ? "there is no page at this address (\(s))" : "the site answered with an error (\(s))"]) }
            else { finish(["ok": !failed]) }
        }
        let refusedByStatus = status == 403 || status == 429
        guard refusedByStatus || (!failed && status < 400 && out["type"] as? String == "html" && seen < PageRead.little) else { end(); return }
        viewer = HiddenPage(at) { [weak self] r in
            guard let self = self, self.reply != nil else { return }
            // the second look only counts if it shows more than the first, or gets in where the first did not
            if let r = r, r.seen > seen || (refusedByStatus && r.status < 400 && r.seen > 0), !(refusedByStatus && r.status >= 400) {
                self.out.merge(["html": r.html, "text": "", "type": "html", "url": r.url, "status": r.status, "rendered": true, "error": ""]) { $1 }
                self.finish(["ok": true]); return
            }
            end()
        }
    }

    // MARK: what came back
    private static func understand(_ d: Data, mime: String, charset: String?, cut: Bool) -> [String: Any] {
        let head = String(decoding: d.prefix(1024), as: UTF8.self).lowercased()
        if mime == "application/pdf" || head.hasPrefix("%pdf-") {
            if cut { return ["type": "pdf", "error": "the PDF is larger than 8 MB; download it and paste its text"] }
            guard let doc = PDFDocument(data: d) else { return ["type": "pdf", "error": "the PDF cannot be read"] }
            if doc.isLocked && !doc.unlock(withPassword: "") { return ["type": "pdf", "error": "the PDF is locked with a password"] }
            var parts: [String] = []
            for p in 0..<min(doc.pageCount, 80) { if let t = doc.page(at: p)?.string { parts.append(t) } }
            let text = parts.joined(separator: "\n\n")
            return ["type": "pdf", "text": text, "error": text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "the PDF holds pictures, not text" : ""]
        }
        if d.isEmpty { return ["type": "html", "html": ""] }
        let looksHtml = head.contains("<html") || head.contains("<!doctype html") || head.contains("<head") || head.contains("<body")
        if mime.contains("html") || mime.hasSuffix("/xml") || mime.hasSuffix("+xml") || ((mime.isEmpty || mime == "application/octet-stream") && looksHtml) {
            return ["type": "html", "html": decode(d, charset, meta: true)]
        }
        if mime.hasPrefix("text/") || mime == "application/json" { return ["type": "text", "text": decode(d, charset, meta: false)] }
        if mime.isEmpty, let t = String(data: d, encoding: .utf8), !t.contains("\0") { return ["type": "text", "text": t] }
        return ["type": "text", "error": "this is a file, not a page (\(mime.isEmpty ? "unknown kind" : mime))"]
    }

    // the letters: a byte order mark, then real UTF-8 (nothing else looks like it), then what the header or the page says
    static func decode(_ d: Data, _ header: String?, meta: Bool) -> String {
        if d.starts(with: [0xEF, 0xBB, 0xBF]) { return String(decoding: d.dropFirst(3), as: UTF8.self) }
        if d.starts(with: [0xFF, 0xFE]) || d.starts(with: [0xFE, 0xFF]) { if let s = String(data: d, encoding: .utf16) { return s } }
        let utf8 = String(data: d, encoding: .utf8)
        if let s = utf8, s.utf8.contains(where: { $0 >= 0x80 }) { return s }
        var name = header
        if name == nil && meta {
            let head = String(data: d.prefix(4096), encoding: .isoLatin1) ?? ""
            if let r = head.range(of: "(charset|encoding)\\s*=\\s*[\"']?[A-Za-z0-9_:.-]+", options: [.regularExpression, .caseInsensitive]) {
                name = String(head[r]).components(separatedBy: "=").last?.trimmingCharacters(in: CharacterSet(charactersIn: " \"'"))
            }
        }
        if let n = name?.lowercased(), !n.hasPrefix("utf-8"), n != "utf8" {
            // on the web latin-1 means windows-1252
            let enc = ["iso-8859-1", "latin1", "latin-1", "us-ascii", "ascii"].contains(n) ? CFStringBuiltInEncodings.windowsLatin1.rawValue : CFStringConvertIANACharSetNameToEncoding(n as CFString)
            if enc != kCFStringEncodingInvalidId, let s = String(data: d, encoding: String.Encoding(rawValue: CFStringConvertEncodingToNSStringEncoding(enc))) { return s }
        } else if name != nil { return String(decoding: d, as: UTF8.self) }
        return utf8 ?? String(data: d, encoding: .windowsCP1252) ?? String(data: d, encoding: .isoLatin1) ?? String(decoding: d, as: UTF8.self)
    }

    // roughly how many characters a reader would see
    static func visible(_ html: String) -> Int {
        var t = html
        for p in ["(?is)<!--.*?-->", "(?is)<(script|style|noscript|template|head|svg)\\b.*?</\\1\\s*>", "(?s)<[^>]*>", "&[#A-Za-z0-9]+;"] {
            t = t.replacingOccurrences(of: p, with: " ", options: .regularExpression)
        }
        return t.split(whereSeparator: { $0.isWhitespace }).reduce(0) { $0 + $1.count + 1 }
    }

    private static func say(_ error: Error?, after first: Error? = nil) -> String {
        // the Mac blocks plain http before it even looks for the site; what the https try ran into says more
        if (error as? URLError)?.code == .appTransportSecurityRequiresSecureConnection, let f = first as? URLError,
           [.notConnectedToInternet, .cannotFindHost, .dnsLookupFailed, .timedOut].contains(f.code) { return say(f) }
        switch (error as? URLError)?.code {
        case .notConnectedToInternet?, .networkConnectionLost?, .dataNotAllowed?: return "no connection to the internet"
        case .cannotFindHost?, .dnsLookupFailed?: return "there is no site at this address"
        case .cannotConnectToHost?: return "the site does not answer"
        case .timedOut?: return "the page took too long"
        case .noPermissionsToReadFile?, .unsupportedURL?: return "the page leads to an address that is not a web page"
        case .httpTooManyRedirects?: return "the page keeps leading somewhere else"
        case .appTransportSecurityRequiresSecureConnection?: return "this site has no secure address (https), and the app opens only those"
        case .secureConnectionFailed?, .serverCertificateUntrusted?, .serverCertificateHasBadDate?, .serverCertificateNotYetValid?, .serverCertificateHasUnknownRoot?: return "the secure connection to this site failed"
        default: return error?.localizedDescription ?? "the page could not be read"
        }
    }
}

// the web view nobody sees: its own empty store, no message handlers, no flug://, no sound, no windows, web addresses only
final class HiddenPage: NSObject, WKNavigationDelegate {
    static let wait: TimeInterval = 12        // all of it
    private var web: WKWebView?
    private var done: (((html: String, seen: Int, url: String, status: Int)?) -> Void)?
    private let first: URL
    private var status = 200, last = -1, still = 0, loaded = false
    private let end = Date().addingTimeInterval(HiddenPage.wait)

    init(_ url: URL, done: @escaping ((html: String, seen: Int, url: String, status: Int)?) -> Void) {
        first = url; self.done = done
        super.init()
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.mediaTypesRequiringUserActionForPlayback = .all
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = false
        if #available(macOS 14.0, *) { cfg.preferences.inactiveSchedulingPolicy = .none }
        // nothing is drawn here, so the Mac never calls for a next frame; pages that build themselves on one get a timer
        cfg.userContentController.addUserScript(WKUserScript(source: "window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16); window.cancelAnimationFrame = (n) => clearTimeout(n);", injectionTime: .atDocumentStart, forMainFrameOnly: false))
        let frame = NSRect(x: 0, y: 0, width: 1200, height: 2400)
        let v = WKWebView(frame: frame, configuration: cfg)
        v.navigationDelegate = self
        web = v
        v.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: HiddenPage.wait))
        look()
        // a page that hangs in its own script never answers a look: do not wait for it
        DispatchQueue.main.asyncAfter(deadline: .now() + HiddenPage.wait + 2) { [weak self] in self?.answer(nil) }
    }

    func close() {
        done = nil
        web?.stopLoading(); web?.navigationDelegate = nil; web = nil
    }

    private func answer(_ r: (html: String, seen: Int, url: String, status: Int)?) {
        guard let d = done else { return }
        done = nil
        d(r)
        close()
    }

    // look every 400 ms: enough text that has stopped growing, or as much as there is when the time is up
    private func look() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
            guard let self = self, self.done != nil, let web = self.web else { return }
            let late = Date() >= self.end
            web.evaluateJavaScript("document.body ? document.body.innerText.trim().length : 0", in: nil, in: .defaultClient) { [weak self] r in
                guard let self = self, self.done != nil else { return }
                let n = ((try? r.get()) as? NSNumber)?.intValue ?? 0
                self.still = n == self.last ? self.still + 1 : 0
                self.last = n
                if late || (self.loaded && self.still >= (n >= PageRead.little ? 2 : 10)) { self.take(n) } else { self.look() }
            }
        }
    }

    private func take(_ n: Int) {
        guard let web = web, n > 0 else { answer(nil); return }
        let status = self.status
        web.evaluateJavaScript("document.documentElement.outerHTML.slice(0, \(PageRead.cap))", in: nil, in: .defaultClient) { [weak self] r in
            guard let self = self else { return }
            guard let html = (try? r.get()) as? String, let u = self.web?.url, PageRead.ok(u) else { self.answer(nil); return }
            self.answer((html, n, u.absoluteString, status))
        }
    }

    func webView(_ v: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = action.request.url, action.targetFrame != nil else { decisionHandler(.cancel); return }
        let main = action.targetFrame?.isMainFrame ?? true
        let fine = PageRead.ok(u) ? (PageRead.near(first) || !PageRead.near(u)) : (!main && ["about", "data", "blob"].contains(u.scheme?.lowercased() ?? ""))
        decisionHandler(fine ? .allow : .cancel)
    }
    func webView(_ v: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if r.isForMainFrame, let h = r.response as? HTTPURLResponse { status = h.statusCode }
        decisionHandler(r.canShowMIMEType ? .allow : .cancel)
    }
    func webView(_ v: WKWebView, didStartProvisionalNavigation n: WKNavigation!) { loaded = false }
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) { loaded = true }
    func webView(_ v: WKWebView, didFail n: WKNavigation!, withError e: Error) { loaded = true }
    func webView(_ v: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { loaded = true; if v.url == nil { answer(nil) } }
    func webViewWebContentProcessDidTerminate(_ v: WKWebView) { answer(nil) }
}
