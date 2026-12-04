// Optional: a language model on this Mac (LM Studio or anything else that speaks the OpenAI chat API on
// localhost). The page asks, the answer streams back piece by piece. Nothing is sent anywhere unless the endpoint
// in setup says so, and the default endpoint is this computer.
import Foundation

final class Assist {
    private var tasks: [String: Task<Void, Never>] = [:]
    var send: (([String: Any]) -> Void)?

    private func base(_ endpoint: String) -> String {
        var e = endpoint.trimmingCharacters(in: .whitespacesAndNewlines)
        while e.hasSuffix("/") { e.removeLast() }
        return e
    }

    func models(endpoint: String, reply: @escaping ([String: Any]) -> Void) {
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
                let (bytes, resp) = try await URLSession.shared.bytes(for: req)
                if let h = resp as? HTTPURLResponse, h.statusCode >= 400 {
                    emit(["id": id, "error": "the model answered with HTTP \(h.statusCode)"]); return
                }
                for try await line in bytes.lines {
                    if Task.isCancelled { break }
                    guard line.hasPrefix("data:") else { continue }
                    let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                    if payload == "[DONE]" { break }
                    guard let d = payload.data(using: .utf8),
                          let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
                          let choices = j["choices"] as? [[String: Any]], let first = choices.first else { continue }
                    if let delta = first["delta"] as? [String: Any], let c = delta["content"] as? String, !c.isEmpty {
                        emit(["id": id, "delta": c])
                    }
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
