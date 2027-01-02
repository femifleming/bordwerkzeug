// The interface is written for a Mac. A few words of it name keys and things that are different here; they are changed
// while the files are served, so the interface itself stays one and the same.
use crate::net::re;

const HERE: [(&str, &str); 16] = [
    ("the calendar cannot be read: macOS does not allow it any more", "the calendar cannot be read"),
    ("used() && permission && !granted()", "used() && permission && permission !== 'unavailable' && !granted()"),
    ("macOS did not allow it", "there is no calendar on this computer to connect to"),
    ("{ denied: 'not allowed', writeonly: 'may only write' }[permission]", "{ denied: 'not allowed', writeonly: 'may only write', unavailable: 'only on a Mac' }[permission]"),
    ("reads the calendars that this Mac knows; macOS asks you once", "the calendars of the system can only be read on a Mac"),
    ("Shows your Google calendar in the planner, through the account in System Settings, Internet Accounts. iCloud works too. macOS asks for permission once.", "The calendars of the system can only be read on a Mac. Everything else in the planner works here."),
    ("the Notes app did not answer: allow Flugschreiber under System Settings > Privacy > Automation", "the Notes app is only on a Mac"),
    ("Import from the Notes app'", "Import from the Notes app (only on a Mac)'"),
    ("macOS holds them back: allow Flugschreiber in System Settings, Notifications. Click to try again.", "the system holds them back. Click to try again."),
    ("macOS tells you before deadlines and shows. Click to turn it off.", "you are told before deadlines and shows while Flugschreiber is running. Click to turn it off."),
    ("allow Flugschreiber in System Settings, Notifications", "allow Flugschreiber in the notification settings of the system"),
    ("notifications from the Mac, also when this window is closed", "notifications while Flugschreiber is running"),
    ("the Mac is not online", "this computer is not online"),
    ("auto follows the Mac", "auto follows the system"),
    ("a name found by the Mac", "a name that was found"),
    ("Move sections with ctrl-cmd-up and ctrl-cmd-down", "Move sections with ctrl-shift-up and ctrl-shift-down"),
];

pub fn applies(path: &str) -> bool { (path.starts_with("js/ui/") && path.ends_with(".js")) || path == "js/core/model.js" }

pub fn change(text: &str) -> String {
    let mut t = text.to_string();
    for (a, b) in HERE { if t.contains(a) { t = t.replace(a, b); } }
    let t = t.replace("this Mac", "this computer").replace("⌥", "alt ").replace("shift-cmd-", "ctrl-shift-").replace("cmd-alt-", "ctrl-alt-");
    let t = re!(r"\bcmd-([A-Za-z0-9.;,])").replace_all(&t, "ctrl-$1");
    // the hints at the right of a row: 'shift cmd N'
    re!(r"'(shift |opt )?cmd ([A-Z0-9;,.])'").replace_all(&t, |c: &regex::Captures| format!("'ctrl {}{}'", match c.get(1).map(|m| m.as_str()) { Some("shift ") => "shift ", Some(_) => "alt ", None => "" }, &c[2])).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_words_are_still_there() {
        assert_eq!(change("row('new', 'shift cmd N', 'opt cmd N', 'cmd ;') shift-cmd-; cmd-click cmd-alt-up"), "row('new', 'ctrl shift N', 'ctrl alt N', 'ctrl ;') ctrl-shift-; ctrl-click ctrl-alt-up");
        // when the interface changes, this says which of the words above no longer fit
        let web = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../web");
        let mut all = std::fs::read_to_string(web.join("js/core/model.js")).unwrap();
        for f in crate::store::list(&web.join("js/ui")).into_iter().filter(|f| f.extension().map_or(false, |x| x == "js")) { all += &std::fs::read_to_string(f).unwrap(); }
        for (a, _) in HERE { if !all.contains(a) { println!("not in the interface any more: {a}"); } }
        let after = change(&all);
        for l in after.lines().filter(|l| !l.trim_start().starts_with("//") && (l.contains("macOS") || re!(r"\bcmd[- ][A-Za-z;.]").is_match(l))) { println!("still speaks of a Mac: {}", l.trim().chars().take(260).collect::<String>()); }
    }
}
