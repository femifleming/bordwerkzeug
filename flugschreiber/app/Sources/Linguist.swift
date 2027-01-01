// The Mac's own language tools, all offline: the system spelling and grammar checker, the part-of-speech tagger,
// word embeddings for "nearby words", and word completion. Ranges go to the page as UTF-16 offsets, which is what
// a JavaScript string index is.
import Cocoa
import NaturalLanguage

final class Linguist {
    private let checker = NSSpellChecker.shared
    private let tag = NSSpellChecker.uniqueSpellDocumentTag()
    private var embeddings: [String: NLEmbedding] = [:]
    // Guesses take tens of milliseconds a word. On the main queue they held the whole app (and every key press) for
    // seconds after each pause in a long note, so they are made on a queue of their own and kept per word.
    private let work = DispatchQueue(label: "linguist.guesses", qos: .userInitiated)
    private var guessed: [String: [String]] = [:]       // touched on `work` only

    func languages() -> [String] { checker.availableLanguages }

    func check(text: String, language: String, grammar: Bool, reply: @escaping ([String: Any]) -> Void) {
        let ns = text as NSString
        if ns.length == 0 { reply(["issues": [], "language": ""]); return }
        var types: NSTextCheckingTypes = NSTextCheckingResult.CheckingType.spelling.rawValue
        if grammar { types |= NSTextCheckingResult.CheckingType.grammar.rawValue }
        let auto = language.isEmpty || language == "auto"
        checker.automaticallyIdentifiesLanguages = auto
        if !auto { _ = checker.setLanguage(language) }
        let docTag = tag
        checker.requestChecking(of: text, range: NSRange(location: 0, length: ns.length), types: types, options: nil,
                                inSpellDocumentWithTag: docTag) { [weak self] _, results, orthography, _ in
            self?.work.async {
                guard let self = self else { return }
                var issues: [[String: Any]] = []
                var fresh = 0
                for r in results {
                    if r.resultType == .spelling {
                        guard r.range.location != NSNotFound, NSMaxRange(r.range) <= ns.length else { continue }
                        var guesses: [String] = []
                        let key = language + "\u{1}" + ns.substring(with: r.range)
                        if let g = self.guessed[key] { guesses = g }
                        else if fresh < 300 {
                            fresh += 1
                            guesses = Array((self.checker.guesses(forWordRange: r.range, in: text, language: auto ? nil : language,
                                                                  inSpellDocumentWithTag: docTag) ?? []).prefix(6))
                            if self.guessed.count > 20000 { self.guessed.removeAll() }
                            self.guessed[key] = guesses
                        }
                        issues.append(["start": r.range.location, "len": r.range.length, "kind": "spelling", "rule": "spelling",
                                       "message": "not in the dictionary", "fixes": Array(guesses.prefix(6))])
                    } else if r.resultType == .grammar {
                        for d in r.grammarDetails ?? [] {
                            guard let rv = d[NSGrammarRange] as? NSValue else { continue }
                            // the detail's range counts from the start of the sentence the checker reported
                            var gr = rv.rangeValue
                            gr.location += r.range.location
                            guard gr.length > 0, NSMaxRange(gr) <= ns.length else { continue }
                            let msg = (d[NSGrammarUserDescription] as? String) ?? "grammar"
                            let fixes = (d[NSGrammarCorrections] as? [String]) ?? []
                            issues.append(["start": gr.location, "len": gr.length, "kind": "grammar", "rule": "system-grammar",
                                           "message": msg, "fixes": Array(fixes.prefix(6))])
                        }
                    }
                }
                let out: [String: Any] = ["issues": issues, "language": orthography.dominantLanguage]
                DispatchQueue.main.async { reply(out) }
            }
        }
    }

    // [[start, length, "Noun"], ...]
    func partsOfSpeech(text: String) -> [[Any]] {
        var out: [[Any]] = []
        let tagger = NLTagger(tagSchemes: [.lexicalClass])
        tagger.string = text
        tagger.enumerateTags(in: text.startIndex..<text.endIndex, unit: .word, scheme: .lexicalClass,
                             options: [.omitWhitespace]) { t, range in
            if let t = t {
                let r = NSRange(range, in: text)
                out.append([r.location, r.length, t.rawValue])
            }
            return true
        }
        return out
    }

    func neighbors(word: String, language: String) -> [String] {
        // a single word is too little to guess a language from: the page passes the language of the note
        let lang: NLLanguage = language.isEmpty || language == "auto" ? .english : NLLanguage(rawValue: String(language.prefix(2)))
        var emb = embeddings[lang.rawValue]
        if emb == nil { emb = NLEmbedding.wordEmbedding(for: lang) ?? NLEmbedding.wordEmbedding(for: .english); embeddings[lang.rawValue] = emb }
        guard let e = emb else { return [] }
        let w = word.lowercased()
        var seen = Set<String>([w])
        var out: [String] = []
        for (n, _) in e.neighbors(for: w, maximumCount: 24) {
            // leave out the word's own inflections: they are not alternatives
            if n.hasPrefix(w) || w.hasPrefix(n) || seen.contains(n) { continue }
            seen.insert(n); out.append(n)
            if out.count >= 14 { break }
        }
        return out
    }

    func complete(prefix: String) -> [String] {
        let ns = prefix as NSString
        guard ns.length >= 2 else { return [] }
        let c = checker.completions(forPartialWordRange: NSRange(location: 0, length: ns.length), in: prefix, language: nil,
                                    inSpellDocumentWithTag: tag) ?? []
        return Array(c.prefix(8))
    }

    // The people, places and organisations named in each text: [[ [text, type, soft] ]], one list per text. The tagger
    // leans on capitals. A text written without any is read a second time with a capital on every word, and what is only
    // found that way is marked soft: a guess, not a finding. Offline, and it holds no state, so it may run off the main queue.
    static func names(texts: [String]) -> [[[String: Any]]] {
        let kinds: [NLTag: String] = [.personalName: "person", .placeName: "place", .organizationName: "org"]
        let tagger = NLTagger(tagSchemes: [.nameType])
        func read(_ text: String, soft: Bool) -> [[String: Any]] {
            var out: [[String: Any]] = []
            tagger.string = text
            tagger.enumerateTags(in: text.startIndex..<text.endIndex, unit: .word, scheme: .nameType,
                                 options: [.omitPunctuation, .omitWhitespace, .omitOther, .joinNames]) { tag, range in
                if let t = tag, let kind = kinds[t] {
                    var one: [String: Any] = ["text": String(text[range]), "type": kind]
                    if soft { one["soft"] = true }
                    out.append(one)
                }
                return out.count < 40
            }
            return out
        }
        return texts.map { whole in
            autoreleasepool {
                let text = String(whole.prefix(2000))
                if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return [] }
                let found = read(text, soft: false)
                if !found.isEmpty || text != text.lowercased() || text.count > 200 { return found }
                return read(text.capitalized, soft: true)
            }
        }
    }
}
