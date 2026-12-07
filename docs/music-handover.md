# Music handover

From the music session to the project thread, 5 December 2026, 14:10. From now on the project thread owns music too, and the music session has stopped. Everything below is what that session left running, unfinished or on its list.

## What is live

`main` at `cb9953a` ("One sound at a time, no Scan, artist songs shown a few at a time") is on GitHub Pages and on the phone (JELLYS0000049495). That commit:
- silences any player that starts after it was told to stop;
- removes Scan;
- shows an artist's songs 5 at first, then 10 more at a time;
- adds `scripts/audit_full.py`.

The song data in `data/songs/*.js` and `data/artists.js` was last built on 5 December before that commit, with 160 whole songs on YouTube for Apple previews.

**Nothing uncommitted is left.** A rebuild made at 14:05 was thrown away on purpose: it would have published about 2,900 whole-song videos, and only about 500 of them had been audited.

## Jobs still running

The four jobs were started from the music session. They run as their own Python processes in `C:\Users\Kosmic\Desktop\Job Agent\Every Noise`, and they keep going after that session ends.

How to handle them:
- **Never start a second copy** while one runs. Check with `Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Select ProcessId, CommandLine`.
- **Every one can stop and pick up again.** It skips whatever is already in its cache.
- **Restart any of them** with `PYTHONIOENCODING=utf-8 python scripts/<name>.py >> work/review/<name>.log 2>&1` from that folder. `fetch_apple` also takes `work work/genre_artists.json` as arguments.

| Script | Progress at 14:09 | Cache | What it does |
|---|---|---|---|
| `fetch_apple.py` | 7,950 / 11,415 | `work/apple.json` | Apple preview songs for key artists with no song. About 20 requests a minute. |
| `fetch_full.py` | 3,675 / 8,790, 2,925 found | `work/full.json`, `work/apple_len.json` | Finds the whole song on YouTube for each Apple preview. About 5 more hours. |
| `audit_full.py` | 1,050 / 2,734 | `work/full_audit.json` → `work/full_drop.json` | Asks YouTube (oEmbed) who uploaded each whole song found. Drops any that isn't from the artist's Topic or own channel, or an official or label upload. Writes `full_drop.json` only at the end. |
| `check_youtube.py` | slow, MusicBrainz is giving 503s | `work/youtube_check.json`, `work/mb_acts.json`, `work/wd_shared_names.json` | Checks that each own-channel video `fetch_youtube.py` picked is by the right act when several share a name. About 13 hours in all. |

`fetch_youtube.py` has finished: 4,371 found, in `work/youtube.json`.

**`work/full_drop.json` is provisional.** It holds 9 drops, from the first 500 videos audited. `audit_full.py` overwrites it when it finishes.

## Music to-dos, in order

1. **When `audit_full.py` finishes,** rebuild with `python scripts/build_songs.py work work/genre_artists.json`.
   - It leaves out the videos in `full_drop.json` and the `drop` rulings in `youtube_check.json`.
   - Read the output: about 2,900 Apple previews should get a whole song, and about 1,000 key slots should move from YouTube filler to Apple songs.
   - Spot-check a few whole songs in the browser.
   - 5 of the 160 videos live now fail the audit. They were found before "music" was removed from the label-channel words, and the rebuild removes them:
     - Shirley Bassey, Goldfinger (Young Pilgrim Music);
     - Quincy Jones, Soul Bossa Nova (a compilation channel);
     - Public Image Ltd., Rise (Golden 80s music);
     - Pere Ubu, Final Solution (Travis McGruder MUSIC);
     - Judith Sephuma, Mme Motswadi (Stellenbosch University Music).
2. **Publish the rebuild.**
   - Bump `DATA_V` in `app.js`, and `app.js?v=` in `index.html`, by one letter from what is on `main`.
   - Rebuild the phone:
     - `python scripts/build_phone.py`;
     - `cd android && JAVA_HOME="/c/Program Files/Android/Android Studio/jbr" ./gradlew assembleDebug`;
     - `adb -s JELLYS0000049495 install -r app/build/outputs/apk/debug/app-debug.apk`.
3. **When `fetch_full.py` finishes,** run `audit_full.py` again (it only asks about videos it hasn't seen), then rebuild and publish again.
4. **When `check_youtube.py` finishes,** rebuild and publish. Look over `work/review/youtube_dropped.tsv` for wrong drops.
5. **When `fetch_apple.py` finishes,** rebuild and publish.
6. **Review the 335 genres that still have fewer than 5 playable songs.**
   - They get hand picks in `scripts/hand_picked.json`.
   - Bandcamp and SoundCloud embeds are planned in `docs/sound-explorer-plan.md`.

## Thin genres, 7 December 2026

The 335 genres with fewer than 5 playable songs came down to 2.
- 376 genres had no list in the capture `genre_artists.json`. 333 of the thin ones were among them.
- Every Noise's own page for each of them (`everynoise.com/engenremap-<slug>.html`) still lists its artists with a sample song: weight, preview, track id, artist and title.
- `scripts/fetch_genre_pages.py work work/genre_artists.json` fetched all 376 into `work/genre_artists_more.json`. Every one has artists.
- `build_artists.py` and `build_songs.py` read that file beside the capture, through `en_lists()`.
- The fuller lists also moved some key artists in 86 other genres, where an artist's other genres now count. Afrobeats, for example, now has Mr Eazi.
- Tololoche got 4 hand-picked own-channel videos (`hand_picked.json`).
- Left with 3 songs each:
  - **bemani**: Every Noise lists only 3 artists, and no Konami composer has a Topic or own channel that YouTube search finds.
  - **classical drill**: only 3 artists. A hand-picked video would replace an artist's song rather than add one.
- Bandcamp and SoundCloud were not needed for the rest. The music player has no engine for them yet: it would take a new player in `app.js` and on the phone.

## Things to know

- **Song rows:**
  - `[preview, trackId, artist, track, key?, fullYtId?]`;
  - YouTube rows: `["", "yt:<id>", artist, title, 1]`;
  - Apple rows: `["a:<path>", "am:<id>", ...]`;
  - the sixth field is a whole-song YouTube id. The page plays it and falls back to the preview.
- **Privacy:** every script sends the User-Agent `site-check/1.0` and nothing about the user. Keep it that way.
- **Rate limits:**
  - MusicBrainz: at least 3 s between requests, with backoff on 503.
  - Wikidata: often 429 during outages.
  - Apple: about 20 a minute.
  - YouTube search pages: about 1 a second.
- **Windows writes:**
  - Python's text mode writes CRLF; use `newline=""`.
  - `app.js` and `index.html` are LF on `main` since the realms merge.
  - `android/app/src/main/assets/app.js` must stay LF.
- **Testing playback:**
  - A JavaScript `.click()` is not a user gesture, so `audio.play()` is blocked; test with real clicks.
  - In a hidden browser pane, media is throttled.
  - To see what is sounding, wrap `HTMLMediaElement.prototype.play` to collect the elements, and read `YouTubePlayer.paused()`.
- **One sound at a time (since `cb9953a`):**
  - `pauseAll()` pauses every player.
  - `E.onchange` stops any Spotify or YouTube player that reports playing while it is not `eng`.
  - The preview's `playing` event pauses it when `full` is set.
  - `yt.js` holds a pause made while a video is still loading.
  - Keep these guards when the realm player grows.
- **Servers:**
  - `python -m http.server 8765` serves this folder; `.claude/launch.json` "every-noise".
  - Port 8766 served the music session's worktree (`../en-main`), which has been removed. The "every-noise-main" entry can go.
