// The commands of the Mac's menu bar, with ctrl for cmd. The page handles the shortcuts itself (shim.js); on Linux the
// menu bar takes them first, on Windows it only shows them.
use serde_json::{json, Value};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};

// title, command, key, more keys besides ctrl; "-" is a line
pub type Item = (&'static str, &'static str, &'static str, &'static str);
pub const MENUS: [(&str, &[Item]); 7] = [
    ("Flugschreiber", &[
        ("About Flugschreiber", "app:about", "", ""), ("-", "", "", ""), ("Setup…", "page:setup", ",", ""), ("-", "", "", ""), ("Quit", "app:quit", "q", ""),
    ]),
    ("File", &[
        ("New Note", "newNote", "n", ""), ("Quick Thought", "quickThought", "n", "shift"), ("New Notebook", "newNotebook", "", ""), ("New Application", "newApplication", "n", "alt"),
        ("New Application from Call Text…", "fromCall", "", ""), ("Read an Open Call Link…", "readlink", "l", "shift"), ("New Event", "newevent", "e", "shift"), ("New from Template…", "templates", "t", "shift"), ("-", "", "", ""),
        ("Save Version", "saveVersion", "s", ""), ("-", "", "", ""),
        ("Copy Clean Text", "copyClean", "c", "shift"), ("Keep as a Patch (exact text)", "patch", "p", "shift"), ("Export Note…", "exportNote", "e", ""), ("Export Everything…", "exportAll", "", ""), ("-", "", "", ""),
        ("Import a Folder of Documents…", "importFolder", "", ""), ("Bring in Shows from a Web Page…", "shows", "", ""), ("Paste as a New Note", "pasteNew", "v", "shift"), ("-", "", "", ""),
        ("Back Up Notes Now", "backup", "", ""), ("Restore…", "restore", "", ""), ("-", "", "", ""), ("Move Note to Trash", "trashNote", "", ""),
    ]),
    ("Edit", &[
        ("Undo", "undo", "z", ""), ("Redo", "redo", "z", "shift"), ("-", "", "", ""),
        ("Cut", "edit:cut", "", ""), ("Copy", "edit:copy", "", ""), ("Paste", "edit:paste", "", ""), ("Select All", "edit:selectAll", "", ""), ("-", "", "", ""),
        ("Find in Note", "find", "f", ""), ("Search All Notes", "search", "f", "shift"), ("Go to Anything…", "palette", "k", ""),
    ]),
    ("Write", &[
        ("Check Spelling", "check", ";", ""), ("Review One by One", "review", ";", "shift"), ("Fix at Cursor", "fixHere", ".", ""), ("Lens", "lens", "l", ""), ("-", "", "", ""),
        ("Nearby Words", "nearby", "y", "shift"), ("Read Back", "reader", "r", "shift"), ("-", "", "", ""),
        ("Previous Section", "prevMarker", "up", "alt"), ("Next Section", "nextMarker", "down", "alt"), ("Move Section Up", "sectionUp", "up", "shift"), ("Move Section Down", "sectionDown", "down", "shift"),
    ]),
    ("View", &[
        ("Write", "page:write", "1", ""), ("Planner", "page:planner", "2", ""), ("Board", "page:board", "3", ""), ("Dossier", "page:dossier", "4", ""), ("Review", "page:review", "5", ""), ("Setup", "page:setup", "6", ""), ("Organise", "page:organise", "7", ""), ("Ask", "page:ask", "8", ""), ("-", "", "", ""),
        ("Focus", "focus", "\\", ""), ("Inspector", "inspector", "i", ""), ("Sections", "markers", "m", "shift"), ("-", "", "", ""),
        ("Dark / Light", "theme", "d", "shift"), ("Next Colours", "colours", "c", "alt"), ("Bigger Text", "bigger", "+", ""), ("Smaller Text", "smaller", "-", ""),
    ]),
    ("Window", &[("Minimize", "win:min", "", ""), ("Maximize", "win:max", "", "")]),
    ("Help", &[("Flugschreiber Help", "help", "", "")]),
];

fn all() -> impl Iterator<Item = &'static Item> { MENUS.iter().flat_map(|m| m.1.iter()).filter(|i| !i.1.is_empty()) }
fn page(cmd: &str) -> bool { !["app:", "edit:", "win:"].iter().any(|p| cmd.starts_with(p)) }

pub fn commands() -> Value { all().filter(|i| page(i.1)).map(|i| json!(i.1)).collect() }
// in the words of the Mac: cmd is what is ctrl here
pub fn keys() -> Value {
    all().filter(|i| page(i.1) && !i.2.is_empty()).map(|i| {
        let mut m = vec!["cmd"];
        if !i.3.is_empty() { m.push(i.3); }
        json!({ "cmd": i.1, "key": i.2, "mods": m, "title": i.0 })
    }).collect()
}
pub fn for_page() -> Value {
    let mut l: Vec<Value> = all().filter(|i| !i.2.is_empty()).map(|i| json!({ "cmd": i.1, "key": i.2, "shift": i.3 == "shift", "alt": i.3 == "alt" })).collect();
    l.push(json!({ "cmd": "redo", "key": "y", "shift": false, "alt": false }));
    json!(l)
}

fn words(i: &Item) -> String {
    let k = match i.2 { "up" => "Up".into(), "down" => "Down".into(), k => k.to_uppercase() };
    format!("Ctrl+{}{k}", match i.3 { "shift" => "Shift+", "alt" => "Alt+", _ => "" })
}

pub fn build(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::new(app)?;
    for (title, items) in MENUS {
        let sub = Submenu::new(app, title, true)?;
        for i in items {
            if i.0 == "-" { sub.append(&PredefinedMenuItem::separator(app)?)?; continue; }
            if i.1 == "app:about" {
                sub.append(&PredefinedMenuItem::about(app, Some(i.0), Some(AboutMetadata { name: Some("Flugschreiber".into()), version: Some(env!("CARGO_PKG_VERSION").into()), license: Some("MIT".into()), ..Default::default() }))?)?;
                continue;
            }
            let id = if i.1 == "page:setup" { format!("page:setup {}", i.2) } else { i.1.into() };
            let (text, accel) = if i.2.is_empty() { (i.0.to_string(), None) } else if cfg!(windows) { (format!("{}\t{}", i.0, words(i)), None) }
                else { (i.0.to_string(), Some(words(i).replace("++", "+=").replace(",", "Comma").replace(".", "Period").replace(";", "Semicolon").replace("\\", "Backslash"))) };
            sub.append(&MenuItem::with_id(app, id, text, true, accel)?)?;
        }
        menu.append(&sub)?;
    }
    Ok(menu)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_shortcut_twice() {
        let mut seen = std::collections::HashSet::new();
        for i in all().filter(|i| !i.2.is_empty()) { assert!(seen.insert((i.2, i.3)), "{} {}", i.0, words(i)); }
        assert!(commands().as_array().unwrap().len() > 30);
        assert_eq!(keys()[1], json!({ "cmd": "newNote", "key": "n", "mods": ["cmd"], "title": "New Note" }));
    }
}
