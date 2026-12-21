# Simple Jam

A fake book and backing-track generator that runs in your browser, for practicing
and improvising. Type a chord chart, pick a style, and play along.

Part of the Simple Apps suite ([simple-apps.org](https://simple-apps.org)).

## Features

- Chord chart editor with sections, repeats, endings, segno, coda and D.C./D.S. jumps
- Undo/Redo, and a meter and key for each chart
- Built-in styles, plus import of Yamaha styles (`.sty`, `.prs`, `.bcs`, `.sst`,
  `.fps`, `.pst`, `.pcs`) and Standard MIDI (`.mid`) loops
- Arranger controls: intro, variations A-D, fill and ending
- Import of iReal Pro songs and playlists (`irealb://` links)
- Built-in synth, or your own General MIDI SoundFont (`.sf2`, `.sf3`)
- Mixer, transpose, tap tempo, count-in and loop
- Export to MIDI, and to MP3, FLAC or WAV audio
- Web MIDI (Chrome, Edge, Opera): control surfaces with MIDI Learn, chords played
  on a MIDI keyboard to drive the band, and playback through a MIDI instrument

## Running it

There is nothing to build or install. Download the files and open `index.html`
in your browser, or put them in any folder on a web server. When served over
HTTPS, it can be installed as an app and works offline.

The app has no accounts and no tracking, and its only third-party library (below)
ships with it. Charts and
settings stay in your browser. Use **Save** to keep a chart as a `.json` file.

Styles, SoundFonts and songs are not included (apart from the built-in styles and
sample charts). Use files that you have the right to use.

## Files

| File | Contents |
| --- | --- |
| `index.html`, `style.css` | User interface and help |
| `app.js` | Chart editor, controls and saving |
| `style-engine.js` | Styles, chord handling and MIDI export |
| `audio-engine.js` | Playback, built-in synth and audio export |
| `encoders.js` | MP3 and FLAC encoding |
| `lib/` | The `lamejs` MP3 library and its license |
| `soundfont.js` | SoundFont player |
| `ireal.js` | iReal Pro import |
| `midi.js` | MIDI controllers, keyboard and output |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Offline use and installation |

## Credits

The SoundFont reader is adapted from Simple Synth. The reading of the iReal Pro
link format follows work by Stephen Irons (Accompaniser), pianosnake
(ireal-reader) and pyRealParser.

MP3 encoding uses [lamejs](https://github.com/zhuker/lamejs) 1.2.1, a JavaScript
port of [LAME](https://lame.sourceforge.net), under the LGPL (see `lib/`).

Simple Jam is not affiliated with Yamaha or iReal Pro. Product names belong to
their owners.

## License

Copyright (C) 2026 Francisco Ruiz

This program is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See the [LICENSE](LICENSE) file for details.
