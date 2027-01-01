# One colour theme for every app

The suite reads the themes of [hundredrabbits/Themes](https://github.com/hundredrabbits/Themes): an svg in which nine
shapes have an id and a fill. 45 of them are bundled (`svg/`, MIT, see `LICENSE`). Until a theme is chosen each app
keeps its own look. Choosing one in any app, or dropping a theme file on its window, writes one shared file; the other
apps read it when they start and when their window gets the focus. Choosing an app's own look removes the file.

| system | the shared file |
|---|---|
| macOS | `~/Library/Application Support/bordwerkzeug/theme.svg` |
| Windows | `%APPDATA%\bordwerkzeug\theme.svg` |
| Linux | `$XDG_DATA_HOME/bordwerkzeug/theme.svg`, else `~/.local/share/bordwerkzeug/theme.svg` |

`BORDWERKZEUG_THEME_DIR` names another folder. Tests must set it, or read no theme at all.
A file is untrusted: 64 KB at most, only `#rgb` / `#rrggbb` fills of the nine ids are read, it is never shown or run.

## From nine colours to the roles of LOOK.md

| role | from |
|---|---|
| `c`, the deepest field, head and footer | `background` |
| `a`, `b`, the other fields | `background` towards `b_low`, as far as type on them stays readable |
| `ink` | `f_high` |
| `soft`, secondary type | `f_med` |
| `dim`, marks that may be faint | `f_low` |
| `accent` | `b_inv`, else the first of `b_med`, `b_high`, `f_low`, `f_med` that stands out |
| `onAccent` | `f_inv` |
| `signal`, the accent as type | `accent` |
| `bad`, `good` | the suite's own red and green, in the shade that reads |

A colour that cannot be read where it is used (4.5 : 1 for type, 3 : 1 for `dim` and `accent`) gives way to the nearest
readable slot of the same theme. `roles(s, true)` is always dark, for a device screen.

## Adding it to an app

Copy the reader in by hand once (the paths are in `sync.mjs`); after that `node sync.mjs` keeps the copies in step.

**Web app:** load `themes.js`, then

```js
BordThemes.start({ text: window.MY_THEME || '', save: text => sendToShell('theme', text), change: applyTheme, bad: () => say('not a theme file') });
function applyTheme() {   // set the app's css variables on <html>, or remove them when there is no theme
  const r = BordThemes.current && BordThemes.roles(BordThemes.current);
  for (const [v, role] of [['--ink', 'ink'], ['--dim', 'soft']]) r ? root.style.setProperty(v, r[role]) : root.style.removeProperty(v);
}
```

Settings: a `<select>` filled with `BordThemes.options('own look')` that calls `BordThemes.choose(value)`, and a file input
that calls `BordThemes.read(file)`. The shell puts the file's text in `window.MY_THEME` before the page runs, calls
`BordThemes.got(text)` on focus, and writes (or, for an empty text, removes) the file through a temporary one.
Mac: `runOpenPanelWith` must allow `.svg`. Tauri: `.disable_drag_drop_handler()`, or the page never sees a drop.
An app with its own drop handler must leave `.svg` theme files to `BordThemes.read`.

**JUCE app:** include `Themes.h`, make the colour constants variables, then

```cpp
auto theme = bord::readTheme (bord::sharedThemeFile());              // at start, and in activeWindowStatusChanged()
if (theme) { auto r = bord::themeRoles (*theme); ink = juce::Colour (0xff000000u | r.ink); /* ... */ }
bord::saveSharedTheme (bord::bundledTheme ("nightowl"));             // chosen; an empty optional removes it
```

A LookAndFeel that copied colours must be made again. See `putz/cross/Source/Main.cpp` (small) or `umleitung`.

**SwiftUI app:** run `themes.js` from the app's Resources in a `JSContext`: `Skin` in `putz/Sources/Theme.swift`.

## Checks

`node test.mjs` (all themes readable, bad files refused, both readers agree) and `node sync.mjs --check`.
