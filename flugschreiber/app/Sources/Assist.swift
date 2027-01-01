// A language model for the page: the one that comes with macOS 26 and later (the address is the word "apple"), or
// LM Studio and anything else that speaks the OpenAI chat API. The page asks, the answer streams back piece by
// piece. Nothing leaves this computer unless the endpoint in setup says so.
import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

final class Assist {
    private var tasks: [String: Task<Void, Never>] = [:]
    var send: (([String: Any]) -> Void)?

    private func base(_ endpoint: String) -> String {
        var e = endpoint.trimmingCharacters(in: .whitespacesAndNewlines)
        while e.hasSuffix("/") { e.removeLast() }
        return e
    }

    // the Mac's own model: "" when it can be asked, otherwise why it can not
    static func appleTrouble() -> String {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available: return ""
            case .unavailable(.appleIntelligenceNotEnabled): return "Apple Intelligence is turned off in System Settings"
            case .unavailable(.modelNotReady): return "the Mac is still loading its model"
            case .unavailable(.deviceNotEligible): return "this Mac has no model of its own"
            case .unavailable: return "the Mac's model is not available"
            }
        }
        #endif
        return "the Mac's own model needs macOS 26"
    }

    private func appleChat(id: String, messages: [[String: Any]], temperature: Double, emit: @escaping ([String: Any]) -> Void) {
        let why = Assist.appleTrouble()
        if !why.isEmpty { emit(["id": id, "error": why]); return }
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *) {
            let text: (String) -> String = { role in
                messages.filter { ($0["role"] as? String) == role }.compactMap { $0["content"] as? String }.joined(separator: "\n\n")
            }
            let rules = text("system"), ask = text("user")
            tasks[id] = Task {
                do {
                    // the notes are the user's own words being worked on, not questions to the model
                    let model = SystemLanguageModel(guardrails: .permissiveContentTransformations)
                    let session = LanguageModelSession(model: model, instructions: rules)
                    let opts = temperature <= 0 ? GenerationOptions(sampling: .greedy, maximumResponseTokens: 900)
                                                : GenerationOptions(temperature: temperature, maximumResponseTokens: 900)
                    var sent = ""
                    for try await part in session.streamResponse(to: ask, options: opts) {
                        if Task.isCancelled { break }
                        // each part is the whole answer so far
                        let now = part.content
                        if now.hasPrefix(sent) {
                            let more = String(now.dropFirst(sent.count))
                            if !more.isEmpty { emit(["id": id, "delta": more]) }
                            sent = now
                        }
                    }
                    emit(["id": id, "done": true])
                } catch {
                    if Task.isCancelled { emit(["id": id, "done": true]) }
                    else { emit(["id": id, "error": Assist.words(error)]) }
                }
            }
        }
        #endif
    }

    private static func words(_ error: Error) -> String {
        let s = String(describing: error).lowercased()
        if s.contains("contextwindow") || s.contains("contextsize") { return "the text is too long for the Mac's model" }
        if s.contains("guardrail") || s.contains("refusal") { return "the Mac's model declined this text" }
        if s.contains("language") && s.contains("unsupported") { return "the Mac's model does not know this language" }
        if s.contains("ratelimited") || s.contains("concurrent") { return "the Mac's model is busy, try again in a moment" }
        return error.localizedDescription
    }

    func models(endpoint: String, reply: @escaping ([String: Any]) -> Void) {
        if base(endpoint) == "apple" {
            let why = Assist.appleTrouble()
            reply(why.isEmpty ? ["models": ["the Mac's own"]] : ["error": why]); return
        }
        guard let url = URL(string: base(endpoint) + "/models") else { reply(["error": "bad address"]); return }
        var req = URLRequest(url: url); req.timeoutInterval = 4
        URLSession.shared.dataTask(with: req) { data, _, err in
            var out: [String: Any] = [:]
            if let err = err { out["error"] = err.localizedDescription }
            else if let data = data, let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                    let list = j["data"] as? [[String: Any]] {
                out["models"] = list.compactMap { $0["id"] as? String }
            } else { out["error"] = "no model list at this address" }
            DispatchQueue.main.async { reply(out) }
        }.resume()
    }

    func chat(id: String, endpoint: String, model: String, messages: [[String: Any]], temperature: Double) {
        if base(endpoint) == "apple" {
            appleChat(id: id, messages: messages, temperature: temperature) { [weak self] m in DispatchQueue.main.async { self?.send?(m) } }
            return
        }
        guard let url = URL(string: base(endpoint) + "/chat/completions") else {
            send?(["id": id, "error": "bad address"]); return
        }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 600
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        var body: [String: Any] = ["messages": messages, "stream": true, "temperature": temperature]
        if !model.isEmpty { body["model"] = model }
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        let emit: ([String: Any]) -> Void = { [weak self] m in DispatchQueue.main.async { self?.send?(m) } }
        tasks[id] = Task {
            do {
                // one line of the stream; false: that was the last one
                func take(_ line: String) -> Bool {
                    if Task.isCancelled { return false }
                    guard line.hasPrefix("data:") else { return true }
                    let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                    if payload == "[DONE]" { return false }
                    guard let d = payload.data(using: .utf8),
                          let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
                          let choices = j["choices"] as? [[String: Any]], let first = choices.first else { return true }
                    if let delta = first["delta"] as? [String: Any], let c = delta["content"] as? String, !c.isEmpty {
                        emit(["id": id, "delta": c])
                    }
                    return true
                }
                func refused(_ resp: URLResponse?) -> Bool {
                    guard let h = resp as? HTTPURLResponse, h.statusCode >= 400 else { return false }
                    emit(["id": id, "error": "the model answered with HTTP \(h.statusCode)"]); return true
                }
                if #available(macOS 12, *) {
                    let (bytes, resp) = try await URLSession.shared.bytes(for: req)
                    if refused(resp) { return }
                    for try await line in bytes.lines { if !take(line) { break } }
                } else {   // macOS 11 can't read an answer line by line: it comes in one piece at the end
                    let (data, resp): (Data, URLResponse?) = try await withCheckedThrowingContinuation { c in
                        URLSession.shared.dataTask(with: req) { d, r, e in
                            if let e = e { c.resume(throwing: e) } else { c.resume(returning: (d ?? Data(), r)) }
                        }.resume()
                    }
                    if refused(resp) { return }
                    for line in String(decoding: data, as: UTF8.self).split(whereSeparator: \.isNewline) { if !take(String(line)) { break } }
                }
                emit(["id": id, "done": true])
            } catch {
                if !Task.isCancelled { emit(["id": id, "error": error.localizedDescription]) }
                else { emit(["id": id, "done": true]) }
            }
        }
    }

    func cancel(id: String) { tasks[id]?.cancel(); tasks[id] = nil }
}
