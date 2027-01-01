#pragma once
// The suite's shared colour themes, for the JUCE apps. See kit/themes/THEMES.md. Edit kit/themes/Themes.h only: the
// apps hold copies of it, which kit/themes/sync.mjs refreshes. kit/themes/themes.js is the same thing in JavaScript,
// and kit/themes/test.mjs checks that the two agree. Plain C++17; the shared file at the end needs juce_core.
/* The bundled themes are from github.com/hundredrabbits/Themes:
MIT License

Copyright (c) Devine Lu Linvega

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. */
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <initializer_list>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace bord
{
using Rgb = std::uint32_t;                         // 0xrrggbb
enum Slot { background, f_high, f_med, f_low, f_inv, b_high, b_med, b_low, b_inv, numSlots };
using Theme = std::array<Rgb, numSlots>;
inline const char* const slotNames[numSlots] = { "background", "f_high", "f_med", "f_low", "f_inv", "b_high", "b_med", "b_low", "b_inv" };
inline const std::pair<const char*, const char*> bundledThemes[] = {
    // <bundled>
    { "apollo", "29272b ffffff e47464 66606b 000000 000000 201e21 322e33 e47464" },
    { "battlestation", "222222 ffffff affec7 888888 000000 555555 333333 111111 affec7" },
    { "berry", "9eb7ff 3e8281 ffffff c5f0ec ffffff 1c0a16 499897 6adedc 6adedc" },
    { "bigtime", "4682b4 000000 2f4f4f ffa500 9932cc f8f8ff 696969 778899 6b8e23" },
    { "boysenberry", "171717 efefef 999999 873260 919191 373737 272727 000000 873260" },
    { "coal", "edeaea 393b3f 808790 a3a3a4 000000 333333 777777 dddddd ffffff" },
    { "cobalt", "18364a ffffff ffc600 0088ff 000000 1b1a1c 204863 15232d ffffff" },
    { "commodore", "a5a7fc ffffff 444ae3 ffd7cd 444ae3 c2c4ff babcff b0b2ff ffffff" },
    { "forestlawn", "cd853f 000000 8b0000 8b4513 00ced1 90ee90 32cd32 9acd32 000000" },
    { "frameio", "333848 cccccc 5b52fe 4c576f ffffff edeef2 262b37 394153 5b52fe" },
    { "gameboy", "9bbc0f 0f380f 0f380f 306230 9bbc0f 8bac0f 8bac0f 9bbc0f 0f380f" },
    { "garden", "28211c ffefc9 9f9fa2 a3832c 666666 aa0000 214c05 48413a 4cb1cf" },
    { "gotham", "0a0f14 ffffff 98d1ce edb54b c33027 093748 081f2d 10151b 8faf9f" },
    { "haxe", "141419 fab20b f47216 f1471d 141419 141419 141419 141419 ffffff" },
    { "isotope", "000000 ffffff 33ff00 ff0099 000000 505050 000000 000000 ffffff" },
    { "kawaii", "d09090 000000 fffafa 6ea2a1 ff1493 7fffd4 6adedc b08686 7fffd4" },
    { "laundry", "1b1a1e ffffff ff2851 3e3d42 000000 bdbcc1 63606b 151417 ff2851" },
    { "lotus", "161616 f0c098 999999 444444 222222 ffffff 333333 222222 f0c098" },
    { "mahou", "e0b1cb 231942 48416d 917296 e0b1cb 5e548e ffffff be95c4 9f86c0" },
    { "marble", "fbfbf2 3a3738 847577 bdb8b8 a6a2a2 676164 a6a2a2 cfd2cd 676164" },
    { "murata", "111111 ffffff e8dacb 5a6970 000000 bbbbbb 8498a2 333333 b9615a" },
    { "muzieca", "090909 818181 707070 595959 272727 272727 181818 111111 818181" },
    { "nightowl", "011627 7fdbca 82aaff c792ea 637777 5f7e97 456075 2f4759 7fdbca" },
    { "ninetynine", "000000 efefef cdcdcd 676767 0a0a0a eeeeee ffd220 464646 ff3300" },
    { "noir", "222222 ffffff cccccc 999999 ffffff 888888 666666 444444 000000" },
    { "nord", "2e3440 eceff4 9dc4c3 b4b8c0 5e81ac 5e81ac 434c5e 3b4252 abcdcc" },
    { "obsidian", "22282a f1f2f3 93c763 ec7600 963a46 678cb1 4f6164 42464c ffcd22" },
    { "op-1", "0e0d11 efefef 26936f a5435a 0e0d11 191a26 14151f 101119 9f9fb3" },
    { "orca", "000000 ffffff 777777 444444 000000 dddddd 72dec2 222222 ffb545" },
    { "pawbin", "2b2933 f2f2f2 00bdd6 aa9fdf 1a1820 1a1820 24212c 34303b f2f2f2" },
    { "pico8", "000000 ffffff fff1e8 ff78a9 ffffff c2c3c7 83769c 695f56 00aefe" },
    { "polivoks", "111111 efefef ff4444 333333 000000 666666 444444 222222 ff4444" },
    { "rainonwires", "010101 c692bb 149106 8a6682 8d2e71 8d2e71 6e2455 010101 159106" },
    { "roguelight", "352b31 f5f5d4 70838c 4a6b83 352b31 96cf85 5a6970 4a3b44 f5f5d4" },
    { "sk", "000709 cbcbd3 897668 523d2c 3f4f5b aba49e 59574b 372823 8c5a3d" },
    { "snow", "eeefee 222222 999999 bbbcbb 545454 545454 ced0ce f5f5f5 ed2c3e" },
    { "solarised.dark", "073642 93a1a1 6c71c4 586e75 002b36 fdf6e3 eee8d5 002b36 cb4b16" },
    { "solarised.light", "eee8d5 586e75 6c71c4 93a1a1 fdf6e3 002b36 073642 fdf6e3 cb4b16" },
    { "sonicpi", "ffffff 000000 ed1e92 aaaaaa ffffff 444444 555555 ced0ce ed1e92" },
    { "soyuz", "111111 ffffff aaaaaa 555555 000000 fc533e 666666 333333 fc533e" },
    { "tape", "dad7cd 696861 ffffff b3b2ac 43423e 43423e c2c1bb e5e3dc eb3f48" },
    { "teenage", "a1a1a1 222222 e00b30 888888 ffffff 555555 fbba2d b3b3b3 0e7242" },
    { "teletext", "000000 ffffff ffff00 00ff00 000000 ff00ff ff0000 0000ff ffffff" },
    { "vacuui", "22282a f1f2f3 a6e22e 66d9ef f92672 678cb1 4f6164 42464c e6db74" },
    { "zenburn", "464646 dcdccc dca3a3 7f9f7f 000d18 262626 333333 3f3f3f 8faf9f" },
    // </bundled>
};
constexpr std::size_t themeLimit = 65536;          // a theme is about 1 kB

// ---- the file: nine colours out of an svg; anything else in it is ignored
inline std::optional<Rgb> hexColour (const std::string& v)
{
    if ((v.size() != 4 && v.size() != 7) || v[0] != '#') return {};
    Rgb n = 0;
    for (std::size_t i = 1; i < v.size(); ++i)
    {
        const char c = v[i];
        const int d = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
        if (d < 0) return {};
        n = n * 16 + (Rgb) d;
        if (v.size() == 4) n = n * 16 + (Rgb) d;
    }
    return n;
}
inline std::string attribute (const std::string& tag, const std::string& name)
{
    const auto space = [] (char c) { return c == ' ' || c == '\t' || c == '\n' || c == '\r'; };
    for (auto i = tag.find (name); i != std::string::npos; i = tag.find (name, i + 1))
    {
        if (i == 0 || ! space (tag[i - 1])) continue;
        auto p = i + name.size();
        while (p < tag.size() && space (tag[p])) ++p;
        if (p >= tag.size() || tag[p] != '=') continue;
        ++p;
        while (p < tag.size() && space (tag[p])) ++p;
        if (p >= tag.size() || (tag[p] != '"' && tag[p] != '\'')) continue;
        const auto end = tag.find (tag[p], p + 1);
        return end == std::string::npos ? std::string() : tag.substr (p + 1, end - p - 1);
    }
    return {};
}
inline std::optional<Theme> parseTheme (const std::string& text)
{
    if (text.size() > themeLimit) return {};
    std::array<std::optional<Rgb>, numSlots> found;
    std::array<bool, numSlots> seen {};
    for (auto i = text.find ('<'); i != std::string::npos; i = text.find ('<', i))
    {
        const bool comment = text.compare (i, 4, "<!--") == 0;
        const auto end = text.find (comment ? "-->" : ">", i + 1);
        if (end == std::string::npos) break;
        if (! comment)
        {
            const auto tag = text.substr (i, end - i), id = attribute (tag, "id");
            for (int s = 0; s < numSlots; ++s)
                if (id == slotNames[s] && ! seen[(std::size_t) s]) { seen[(std::size_t) s] = true; found[(std::size_t) s] = hexColour (attribute (tag, "fill")); }
        }
        i = end;
    }
    Theme t {};
    for (std::size_t s = 0; s < numSlots; ++s) { if (! found[s]) return {}; t[s] = *found[s]; }
    return t;
}
inline std::string hexOf (Rgb c) { static const char* d = "0123456789abcdef"; std::string s = "#"; for (int i = 20; i >= 0; i -= 4) s += d[(c >> i) & 15]; return s; }
inline std::string themeSvg (const Theme& t)
{
    std::string s = "<svg width=\"96px\" height=\"64px\" xmlns=\"http://www.w3.org/2000/svg\" baseProfile=\"full\" version=\"1.1\">\n"
                    "  <rect width=\"96\" height=\"64\" id=\"background\" fill=\"" + hexOf (t[background]) + "\"></rect>\n";
    for (int i = 0; i < 8; ++i)
        s += "  <circle cx=\"" + std::to_string (24 + i % 4 * 16) + "\" cy=\"" + (i < 4 ? "24" : "40") + "\" r=\"8\" id=\"" + slotNames[i + 1] + "\" fill=\"" + hexOf (t[(std::size_t) i + 1]) + "\"></circle>\n";
    return s + "</svg>\n";
}
inline std::optional<Theme> bundledTheme (const std::string& name)
{
    for (auto& [n, colours] : bundledThemes)
        if (name == n)
        {
            Theme t {};
            for (std::size_t s = 0; s < numSlots; ++s) t[s] = *hexColour ("#" + std::string (colours).substr (s * 7, 6));
            return t;
        }
    return {};
}
/** the bundled name of these nine colours, or "your own" */
inline std::string themeName (const Theme& t)
{
    for (auto& [n, colours] : bundledThemes) if (*bundledTheme (n) == t) return n;
    return "your own";
}

// ---- contrast
inline int channel (Rgb c, int i) { return (int) (c >> (16 - 8 * i)) & 255; }
inline double luminance (Rgb c)
{
    const auto f = [] (double v) { v /= 255.0; return v <= 0.04045 ? v / 12.92 : std::pow ((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f (channel (c, 0)) + 0.7152 * f (channel (c, 1)) + 0.0722 * f (channel (c, 2));
}
inline double contrast (Rgb a, Rgb b) { const double x = luminance (a), y = luminance (b); return (std::max (x, y) + 0.05) / (std::min (x, y) + 0.05); }
inline Rgb mix (Rgb a, Rgb b, double t)
{
    Rgb n = 0;
    for (int i = 0; i < 3; ++i) n = n * 256 + (Rgb) std::floor (channel (a, i) + (channel (b, i) - channel (a, i)) * t + 0.5);
    return n;
}
inline int distance (Rgb a, Rgb b) { int n = 0; for (int i = 0; i < 3; ++i) { const int d = channel (a, i) - channel (b, i); n += d * d; } return n; }
inline bool isClear (Rgb c, const std::vector<Rgb>& fields, double need) { return std::all_of (fields.begin(), fields.end(), [&] (Rgb f) { return contrast (c, f) >= need; }); }
/** `want`, or the nearest of `from` that reads on every field; black or white when none does */
inline Rgb readable (Rgb want, const std::vector<Rgb>& fields, double need, const std::vector<Rgb>& from)
{
    if (isClear (want, fields, need)) return want;
    std::optional<Rgb> best;
    for (auto c : from) if (isClear (c, fields, need) && (! best || distance (want, c) < distance (want, *best))) best = c;
    if (best) return *best;
    return isClear (0, fields, need) || contrast (0, fields[0]) >= contrast (0xffffff, fields[0]) ? 0 : 0xffffff;
}

/** the suite's colour roles out of the nine slots (the table is in THEMES.md) */
struct Roles { bool dark; Rgb a, b, c, ink, soft, dim, accent, onAccent, signal, bad, good; };
inline Roles themeRoles (const Theme& t)
{
    const std::vector<Rgb> all (t.begin(), t.end());
    Roles r {};
    r.c = t[background];
    r.ink = readable (t[f_high], { r.c }, 4.5, all);
    r.soft = readable (t[f_med], { r.c }, 4.5, all);
    for (double k : { 1.0, 0.5, 0.25, 0.125, 0.0 })
    {
        r.a = mix (r.c, t[b_low], k);
        if (contrast (r.ink, r.a) >= 4.5 && contrast (r.soft, r.a) >= 4.5) break;
    }
    r.b = mix (r.c, r.a, 0.5);
    const std::vector<Rgb> fields { r.a, r.b, r.c };
    auto own = all; own.push_back (r.ink);
    const auto first = [&] (std::initializer_list<Rgb> list, double need) { for (auto x : list) if (isClear (x, fields, need)) return x; return r.ink; };
    r.dark = luminance (r.c) < luminance (r.ink);
    r.dim = readable (t[f_low], fields, 3.0, own);
    r.accent = first ({ t[b_inv], t[b_med], t[b_high], t[f_low], t[f_med] }, 3.0);
    r.onAccent = readable (t[f_inv], { r.accent }, 4.5, all);
    r.signal = readable (r.accent, fields, 4.5, own);
    r.bad = first ({ 0xe5484d, 0xff8a80, 0xb8232a, 0x7a0c0c }, 4.5);
    r.good = first ({ 0x62b77a, 0xa6e3b0, 0x1c6f3c, 0x0b3d1c }, 4.5);
    return r;
}

// ---- the shared file
#ifdef JUCE_VERSION
/** a test run sets this to a folder of its own, so that it neither sees nor changes the real file */
inline juce::File themeTestDir;
inline juce::File sharedThemeFile()
{
    const auto test = juce::SystemStats::getEnvironmentVariable ("BORDWERKZEUG_THEME_DIR", {});
    if (test.isNotEmpty()) return juce::File::getCurrentWorkingDirectory().getChildFile (test).getChildFile ("theme.svg");
    if (themeTestDir != juce::File()) return themeTestDir.getChildFile ("theme.svg");
   #if JUCE_LINUX || JUCE_BSD
    const auto xdg = juce::SystemStats::getEnvironmentVariable ("XDG_DATA_HOME", {});
    const auto data = juce::File::isAbsolutePath (xdg) ? juce::File (xdg) : juce::File ("~/.local/share");
   #else
    auto data = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory);
    #if JUCE_MAC
    data = data.getChildFile ("Application Support");
    #endif
   #endif
    return data.getChildFile ("bordwerkzeug").getChildFile ("theme.svg");
}
/** a theme file on disk; nothing when it is missing, too big or not a theme */
inline std::optional<Theme> readTheme (const juce::File& f)
{
    if (! f.existsAsFile() || f.getSize() > (juce::int64) themeLimit) return {};
    return parseTheme (f.loadFileAsString().toStdString());
}
/** writes the shared file (through a temporary one, so nobody reads half of it), or removes it: the apps' own look */
inline bool saveSharedTheme (const std::optional<Theme>& t)
{
    const auto f = sharedThemeFile();
    if (! t) return f.deleteFile();
    return f.getParentDirectory().createDirectory().wasOk() && f.replaceWithText (themeSvg (*t));
}
#endif
} // namespace bord
