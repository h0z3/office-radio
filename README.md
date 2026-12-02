<p align="center">
  <img src="docs/banner.jpg" alt="office-radio — a shared office jukebox that feels like a radio station" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-ec4e30?style=flat-square"></a>
  <img alt="Node.js 20+" src="https://img.shields.io/badge/node-%E2%89%A5%2020-5cc48a?style=flat-square&logo=node.js&logoColor=white">
  <img alt="Zero npm dependencies" src="https://img.shields.io/badge/npm%20dependencies-0-e6b04a?style=flat-square">
  <img alt="Windows, macOS, Linux" src="https://img.shields.io/badge/runs%20on-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-7a3cff?style=flat-square">
  <img alt="English and Turkish" src="https://img.shields.io/badge/UI-English%20%C2%B7%20T%C3%BCrk%C3%A7e-1f8a9e?style=flat-square">
</p>

<p align="center">
  <b><a href="#features">Features</a></b> ·
  <b><a href="#quick-start">Quick start</a></b> ·
  <b><a href="#configuration">Configuration</a></b> ·
  <b><a href="#how-it-works">How it works</a></b> ·
  <b><a href="README.tr.md">Türkçe</a></b>
</p>

Everyone on the local network adds YouTube / YouTube Music links (or just types a song name),
songs take turns fairly between people, and one computer plays them through its speakers —
with jingles, crossfades, a 3D record shelf and a little broadcaster console.

No accounts, no cloud, no npm dependencies: Node.js + [yt-dlp](https://github.com/yt-dlp/yt-dlp) + [ffmpeg](https://ffmpeg.org).

<p align="center">
  <img src="docs/demo.gif" alt="Browsing the record shelf while the light show follows the music" width="100%">
</p>

## Why

Music in a shared office tends to end in one of two ways: one person controls the speaker,
or nobody plays anything. office-radio gives everyone a fair turn: the person whose song played
longest ago always goes next, so adding fifteen songs does not block the queue.

## Features

**For everyone (any browser on the network)**
- Paste a YouTube / YouTube Music link — or type a song name and pick from the search results
- Fair round-robin queue with estimated play times ("your song plays at ~14:32")
- 3D record shelf: played songs on the left, the record sliding out of its sleeve in the middle, the queue on the right — browse it with the wheel, arrow keys or by dragging
- Vote to skip (the person who added a song can skip their own right away)
- Light show in the background that moves with the music's bass and treble — everyone can turn it on or off
- "Today's DJs", play history with one-click "add again", Turkish and English interface

**For the computer with the speakers (the player page)**
- Two-deck crossfades, with silent intros and outros trimmed automatically
- Loudness normalization, so songs and jingles play at the same level
- Jingles: every N songs, over the next song's intro, at the top of the hour, or live from a cart wall (keys 1–9)
- Talk button that ducks the music for an announcement
- Idle mixes: long mixes loop while nobody requests anything; a request fades the mix out, and it resumes where it stopped
- Dead-air watchdog, settings, yt-dlp self-update
- Optional **YouTube player mode**: no downloads — the music video plays right on the record sleeve

## Two ways to play: downloads or the YouTube player

Pick one on the player page (**Settings → Play songs from**), or set `"source"` in `config.json`.
You can switch at any time; the song on air finishes the way it started.

| | **Downloads** (default) | **YouTube player** |
|---|---|---|
| How | yt-dlp saves each song's audio, the player plays the file | Nothing is downloaded; the official YouTube embed plays the video **on the record sleeve** |
| Sound | Even loudness, smooth crossfades, silent intros/outros trimmed | Crossfades between two YouTube players; YouTube's own loudness |
| Light show | Follows the beat (rhythm map) | A steady pulse (no audio to analyze) |
| New requests | Play once downloaded (usually seconds) | Can play right away |
| Listeners' pages | Cover art on the sleeve | The video, muted and in sync (each person can turn it off) |
| Caveats | Downloading may conflict with YouTube's Terms of Service | Needs internet on every computer; YouTube may show ads; some videos do not allow embedding and are skipped |

yt-dlp is still used in YouTube mode, but only to read titles and search — no audio is downloaded.

## Screenshots

<table>
  <tr>
    <td width="66%"><img src="docs/screenshot-listener.jpg" alt="Listener page"><br><sub><b>Listener page</b> — the shelf, up next with play times, today's DJs and the share box</sub></td>
    <td rowspan="2" width="34%"><img src="docs/screenshot-mobile.jpg" alt="Listener page on a phone"><br><sub><b>On a phone</b> — one column, same features</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshot-search.jpg" alt="Search results"><br><sub><b>Search</b> — no link? Type a song name and pick a result</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshot-player.jpg" alt="Player page"><br><sub><b>Player page</b> — cart wall (keys 1–9), talk-over, jingle next, settings</sub></td>
    <td><img src="docs/screenshot-gate.jpg" alt="Name prompt"><br><sub><b>Tune in</b> — a name is all it takes</sub></td>
  </tr>
</table>

## Requirements

- **Node.js 20+**
- **ffmpeg** on the PATH or in `./bin` (`winget install Gyan.FFmpeg`, `brew install ffmpeg`, `sudo apt install ffmpeg`)
- **yt-dlp** — `npm run setup` downloads the official binary into `./bin` for you
- A modern browser on the player computer (Chrome, Edge, Firefox, Safari)

## Quick start

```sh
git clone https://github.com/h0z3/office-radio.git
cd office-radio
npm run setup     # downloads yt-dlp, checks ffmpeg and Node
npm start
```

Then on the same computer open **http://localhost:3240/player** and press **Start broadcast**
(browsers need one click before they play sound). Keep that tab open: it is what plays the audio.

Share **http://&lt;that-computer's-IP&gt;:3240/** with the office. The player page shows the exact link.

### Windows

Right-click `install-windows.ps1` → **Run with PowerShell** once. It downloads yt-dlp, opens the port in
Windows Firewall **for the local network only**, and adds a desktop shortcut (optionally also to Startup).
After that, double-click **office-radio** on the desktop. The folder can also live on a network share.

### macOS / Linux

`./start.sh` starts the server and opens the player page. If other computers cannot connect, allow
TCP 3240 in your firewall (for example `sudo ufw allow from 192.168.0.0/16 to any port 3240 proto tcp`).

## Configuration

Copy `config.example.json` to `config.json` and edit, or use environment variables:

| `config.json` | Environment | Default | |
|---|---|---|---|
| `stationName` | `STATION_NAME` | "Office Radio" / "Ofis Radyosu" | Shown in the corner; the last word gets the accent color |
| `language` | `RADIO_LANG` | `auto` | `auto` follows each browser; `tr` or `en` sets the default |
| `port` | `PORT` | `3240` | |
| `dataDir` | `RADIO_DATA` | `data` | Queue, history and the audio cache |
| `jinglesDir` | `RADIO_JINGLES` | `jingles` | Put your jingles here |
| `source` | `RADIO_SOURCE` | `download` | `download` or `youtube` — see [Two ways to play](#two-ways-to-play-downloads-or-the-youtube-player); changeable on the player page |
| `cacheKeep` | `CACHE_KEEP` | `400` | Songs kept on disk |
| `ytdlp` / `ffmpeg` | `YTDLP` / `FFMPEG` | `./bin`, then PATH | Paths to the tools |

Broadcast settings (crossfade length, jingle frequency, votes to skip, per-person limit, max song length…)
are changed live on the player page and saved in `data/state.json`.

## Jingles

Drop audio files into `jingles/` — they are picked up within 30 seconds and loudness-normalized.
No jingles ship with the project; record your own. See [jingles/README.md](jingles/README.md).

## How it works

```
 browsers on the LAN ──► server.js ──► yt-dlp (metadata, search, download)
        ▲                   │     └──► ffmpeg (loudness, rhythm map)
        │ /api/state        ▼
        └────────── player page (localhost) ──► speakers
```

- `server.js` keeps the queue and decides what plays next; it never plays audio itself.
- The **player page** on the radio computer does the playing (two `<audio>` decks + a cart deck),
  reports its position, and asks for the next track. It only opens from `localhost`, and so do all
  admin endpoints — other people can add, vote and remove their own songs, nothing more.
- Each downloaded track gets a small **rhythm map** (bass / treble / level, 10× per second). It drives
  the light show on every listener's page and lets the player skip silent intros and outros.
- Songs are downloaded as soon as they are queued (two at a time), so they are ready when their turn comes.
- In YouTube mode the player page plays songs on two embedded YouTube players (`public/yt.js`) instead
  of `<audio>` decks, and every listener's page shows a muted copy of the video kept in step with the radio.

## Good to know

- **Do not put office-radio behind a reverse proxy.** The player and admin API trust requests from
  `localhost`; through a proxy every request would look local.
- Downloading from YouTube may conflict with YouTube's Terms of Service; the YouTube player mode avoids
  downloading. You are responsible for how you use this software.
- Playing music in a workplace may require a public performance license in your country.
- When YouTube changes something and downloads start failing, press **Update yt-dlp** on the player page.

## Development

```sh
npm test          # Node's built-in test runner, no dependencies
```

The frontend is plain HTML/CSS/JS in `public/` — no build step. Interface text lives in
`public/i18n.js`; to add a language, copy the `en` block. Contributions are welcome.

## Credits

The covers in the screenshots are from the [Blender Foundation open movies](https://studio.blender.org/films/)
(Sintel, Spring, Agent 327, Sprite Fright, Caminandes, Cosmos Laundromat, CHARGE, Big Buck Bunny,
Tears of Steel, Elephants Dream), licensed under Creative Commons Attribution, © Blender Foundation.

## License

[MIT](LICENSE)
