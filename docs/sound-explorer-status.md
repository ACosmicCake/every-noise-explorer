# Every Sound: status

Running status for the plan in `docs/sound-explorer-plan.md`. Any later session starts here.

**Last update:** 2026-12-06. Groundwork, Animals, Languages and voices, and Earth are in main. Round 3 (branch `claude/realms-round-3`): animal photos and range maps, Languages without sign languages and with sentences first, the IPA chart off the map, and Earth as a world map of places with Space taken out (see "Round 3, 2026-12-06" at the end).

**How this was measured:** small sample queries and counts only, User-Agent `site-check/1.0`, about 1 request a second (Wikimedia much slower, see below). Counts are as of 2026-12-05.

## Where things stand

| Step | State |
|---|---|
| 0. Survey | **done** (this file) |
| 1. Groundwork (realm switcher, player adapters, now-playing card) | **done**, see "Step 1" below |
| 2–5. Realms | **Animals done** (15,268 species). **Languages and voices done** (659 spoken languages). **Radio done** (2,441 live stations in 215 countries, from Radio Browser, with filters). **Earth done** (1,295 recordings in 103 countries, with filters; Space taken out). **Instruments done** (778 instruments, 2,280 recordings: Commons, then Freesound and YouTube, each with a photo, where it comes from and its history). Animals also have 27 Spotify tracks of hand-picked nature albums (Payne's humpback whales, Chris Watson), as 30-second previews. Old recordings and Human-made dropped (the user: "no need to do old recordings or human made") |
| 6. Links between realms | not started |
| 7. Music gaps | `scripts/fetch_apple.py` and `scripts/fetch_youtube.py` may still be running from the last session; not touched |
| 8. Audit and publish | not started |

## Decisions the user needs to make

1. **Freesound API key** (free account): the only key that really matters now. Without it, Earth and Human-made are thin (see the counts below). Rate: 60 requests a minute, 2,000 a day.
2. **xeno-canto API key** (free account, verified email): **optional now**. Playback and data work without it (see Animals). A key adds fresher records and lets queries filter on grade directly.
3. **Wikimedia User-Agent.** Wikimedia treats `site-check/1.0` as an *unidentified* client: 10 requests a minute on the Commons API (we were refused at a higher rate). A User-Agent with a contact URL gets 200 a minute. The choice: keep 10 a minute (a full Commons crawl then takes many hours, run in the background), or allow a User-Agent that names a contact URL, such as the project's public GitHub page. That URL would identify the user, so it is the user's call.
4. ~~Add CC BY-NC-ND to the license allowlist.~~ **Decided 2026-12-05: yes.** The user agreed that BY-NC-ND recordings may play in the page, unchanged, with their credit and license shown. It is switched on in `data/realms/licenses.js` (`play` and `decided`). About 15 % of xeno-canto, 77 % of Tatoeba audio, 19,063 iNaturalist sounds and some Radio Aporee items are BY-NC-ND. Streaming the file unchanged with full credit is allowed under that license. Recommended: allow it, played unmodified only. The goal prompt's allowlist currently leaves it out.

No account is needed for iNaturalist, GBIF, Radio Browser, the Internet Archive, the Library of Congress, NASA, QLever (Wikidata), Lingua Libre or Tatoeba.

## Per source

### Animals

**xeno-canto**
- API v2 is gone (404). API v3 refuses without `key` (401). As of November 2026 the API also demands a User-Agent header.
- **Without a key:**
  - `https://xeno-canto.org/<id>/download` answers a ranged GET (206). It serves the original file, sometimes WAV.
  - The mp3 at `https://xeno-canto.org/sounds/uploaded/...` answers 206 `audio/mpeg`.
  - The embed `https://xeno-canto.org/<id>/embed?simple=1` returns 200, with no X-Frame-Options or CSP header.
  - The terms allow the widget and show recordist, license and XC number.
- **Collection** (the public species page): 11,087 bird species listed. 10,589 have at least 1 foreground recording, 9,428 have 5 or more and 6,472 have 20 or more, for 1,031,798 foreground recordings in total.
- **Keyless data route: GBIF mirrors xeno-canto**, crawled 2026-12-03.
  - Datasets: birds 936,820 records (10,172 species, 241 families); Orthoptera 37,137 (1,080 species); Anura 5,722 (864 species); bats 10,192 (218 species); land mammals (506 species); soundscapes 40,039.
  - Each record carries:
    - the mp3 URL;
    - the per-recording license (`dc:rights`, for example "CC BY-NC-SA 3.0"; use this, not the record-level `license`, which GBIF normalises);
    - the recordist;
    - the sound type (`behavior`: song, call...);
    - the XC number;
    - coordinates;
    - **`xap:Rating`, where 5 = A, 4 = B, 3 = C, 2 = D and 1 = E** (checked against 4 XC pages).
  - The GBIF API needs no key. Page by species or family, because offsets stop at 100,000.
- In a 300-record sample, 68 % were grade A or B.
- Licenses in a 400-record sample: BY-NC-SA 84 %, BY-NC-ND 15 %, CC0/BY/BY-SA 1 %.

**iNaturalist** (API v1, no key; stay under 60 a minute)
- 1,306,898 research-grade observations with sound, covering 12,586 species.
- By sound license: CC BY-NC 808,864; CC BY 133,510; CC0 41,177; BY-NC-ND 19,063; BY-NC-SA 14,566; BY-SA 7,118; BY-ND 2,885. About 280,000 have no license and are excluded.
- With an allowed license: 1,027,178 observations of 11,467 species. By group:

| Group | Observations | Species |
|---|---:|---:|
| Birds | 862,922 | 6,424 |
| Insects | 52,419 | 2,088 |
| Amphibians | 88,554 | 1,443 |
| Mammals | 21,755 | 793 |
| Reptiles | 734 | 147 |
| Ray-finned fish | 50 | 39 |
| Arachnids | 42 | 30 |
| Molluscs | 29 | 24 |
| Cetaceans (within mammals) | 80 | 17 |

- Each sound carries `license_code`, a ready-made `attribution` string and `file_url` on static.inaturalist.org (ranged GET 206).
- **File formats** in a 324-sound sample: m4a 47 %, WAV 32 %, mp3 20 %. WAV files run up to 12 MB or more, so prefer m4a/mp3 and use WAV only when nothing else exists.

**GBIF**: about 2.28 million occurrences with sound in total. Its backbone `species/match` gives class, order, family and keys with no key. It is the taxonomy for the tree of life.

**Macaulay Library**
- No public API.
- Embedding is allowed for non-commercial use only, and the credit shows automatically (eBird/Macaulay help page).
- The embed URL `macaulaylibrary.org/asset/<id>/embed` sits behind a JavaScript bot check ("Making sure you're not a bot"), so scripts can't verify it. Test it in the browser pane during step 1. Hand-picked use only, as planned.

**Marine**
- **NOAA Fisheries "Sounds in the ocean":** 53 public-domain mp3 clips (33 mammal, 8 fish and invertebrate, 12 environmental and human-made, including ice calving and "ice singing"). Several are sped up (x2, x5, x10), so they get the **converted** label.
- **NOAA PMEL:** the old `/acoustics/sounds` page returns 403. Its multimedia page has 5 WAV files.
- **MBARI:** the Pacific Sound archive is CC BY 4.0, but it holds continuous day-long files, unusable as items. The listening-room app is a separate page. Hand-pick clips at most.
- **Watkins Marine Mammal Sound Database:** offline ("under maintenance") on 2026-12-05. Blocked; check again later.
- **USGS:** no audio index found. Hand-pick, or take what Commons holds.

### Languages and voices

**Built 2026-12-06** on branch `claude/languages-realm`: 682 languages in 58 families, 1,366 recordings (524 languages with a person speaking or a sentence, 100 IPA sounds, 43 voice-technique recordings). What happened to the plans below:
- Wikitongues: 701 videos, from Wikitongues' own list. About a fifth are under Wikitongues' own copyright and play only as YouTube embeds; 6 that YouTube won't embed are dropped by hand.
- Tatoeba: the per-language API, as planned. Audio exists in only about 40 languages, so it adds 23 sentences.
- Lingua Libre: 504 words, with macrolanguage codes mapped (arb/ara, swh/swa and so on).
- Commons "<Language> pronunciation" for big languages the others miss: 9 languages found, 7 words kept.
- IPA chart: 100 of 101 cells. Files whose page names no author credit their first uploader.
- Voices: 9 techniques from Commons categories; 10 off-topic files dropped by hand (`scripts/realms/hand_picked.json`).
- UCLA: still link-only (its audio is broken), not used.
- **Open:** 90 languages with a million speakers or more have no free recording (`work/review/languages_missing.md`; the biggest are Jinyu, Xiang, Saidi Arabic, Awadhi and Magahi). The 30 recordings in `work/review/languages_listen.md` need a human ear.

- **Glottolog** (CC BY 4.0), v5.4 of 2026-11-10.
  - `cldf/languages.csv` is 2.5 MB, the only file needed; no large download.
  - 8,623 languages: 8,312 with coordinates, 7,861 with an ISO code, 245 families, 183 isolates. Plus 13,773 dialects.
- **PHOIBLE** CLDF: values.csv is 8.6 MB, with 2,177 inventories and 3,164 segments. The GitHub repo says CC BY 4.0, but PHOIBLE data has been CC BY-SA 3.0. Credit it as CC BY-SA to be safe.
- **Lingua Libre** (on Commons, CC BY-SA mostly): 418 language categories, 386 with files and 245 with 50 or more; 1,657,364 files.
  - By exact ISO code it covers 154 of the 314 languages with 1 million or more speakers (Wikidata P1098, as Glottolog languages).
  - Many "misses" are macrolanguage codes: arb/ara, swh/swa, pes/fas, uzn/uzb, pbu/pus. Mapping them will raise coverage.
- **Wikitongues:** its site says 800 languages documented. The videos are on YouTube, and each video's license has to be read from YouTube. There is no YouTube Data API key in this project (`fetch_youtube.py` works without one), so licenses come from the watch page.
- **Tatoeba:**
  - 1,241,049 sentences with audio, but in **only 43 languages** (the top few hold most of it).
  - The export `sentences_with_audio` is 6.4 MB and includes the license: BY-NC-ND 3.0 77 %, BY-NC 13 %, BY 3 %, none 6 %.
  - The full sentence list needed for language codes is 220 MB, **over the download limit**. Use the per-language API instead (`api.tatoeba.org/unstable/sentences?lang=xxx&has_audio=yes&sort=random`).
- **UCLA Phonetics Lab Archive** (CC BY-NC 2.5): 312 languages listed.
  - **The site's audio is broken:** every .mp3/.wav is a 131-byte Git LFS pointer.
  - The only working audio is inside per-letter Zenodo zip files (cldf-datasets/uclaphoneticslabarchive `media.csv`), which can't be streamed per file.
  - Link only, until UCLA fixes it.
- **IPA chart:** Commons holds the Wikipedia IPA chart recordings. A title search found about 140 files (plosive, fricative, nasal, trill, approximant, click, vowel). Enough for the whole pulmonic chart plus vowels and clicks; confirm file by file in step 3.
- **Wikidata audio on languages** is thin: 85 Glottolog languages with P51 audio, 158 with P443 pronunciation audio, 14 with P989.

### Wikidata P51 "audio" (counted through QLever, because the Wikidata Query Service is limited to 1 request a minute during an outage)

| Kind | Items with P51 |
|---|---:|
| All items | 9,882 |
| Taxa | 1,496 |
| Musical works / compositions | 2,429 |
| National anthems | 316 |
| Music genres | 151 |
| Instruments with a Hornbostel–Sachs class (P1762) | 93 (of 2,398 instruments with a class) |
| Instruments as subclasses of "musical instrument" | 149 |

**P51 is not a cheap catch-all.** It is a small supplement.

### Wikimedia Commons (search counts at 10 a minute)

- 1,827,901 audio files in total. Most are pronunciations (Lingua Libre), music and spoken articles.
- Earth topics are small. Audio files whose text mentions:

| Topic | Files |
|---|---:|
| thunder | 81 |
| rain | 220 |
| waterfall | 96 |
| wind | 309 |
| glacier | 54 |
| earthquake | 35 |
| geyser | 16 |
| volcano | 8 |
| soundscape | 331 |
| NASA | 201 |
| whale | 51 |
| locomotive | 103 |
| siren | 54 |
| cylinder | 232 |

- Text search over-counts, so a category crawl must confirm each file.
- The Commons category tree for sounds is shallow and inconsistent. "Audio files by subject" has 52 subcategories, the largest about 200 files. Build from search plus categories, not one tree.

### Earth

- Commons, as above: tens to hundreds of files per phenomenon.
- NOAA Fisheries environmental clips (12) and USGS/NOAA by hand.
- xeno-canto soundscapes (40,039 on GBIF, often with birds).
- Radio Aporee field recordings.
- **Freesound** is the source that would make 60 kinds possible. Its API refuses without a key (401). Its previews (`cdn.freesound.org/previews/...`) are public once you know the sound.

### Space

- **The NASA Images API audio** holds 138 items: 81 are podcasts and the rest launch-coverage audio. **Not usable for Space** (launch pad microphones could go to Human-made).
- **Real material is on mission pages:**
  - Hubble's sonification page: 27 items, each a YouTube embed plus an mp4 on assets.science.nasa.gov.
  - Chandra's sound page: YouTube embeds.
  - Perseverance's "Sounds of Mars": mp4s.
  - The European Space Agency's SoundCloud account: oEmbed works.
  - University of Iowa plasma-wave pages: no direct audio links found by script.
- So **Space is hand-curated** (`url:` mp4 files for NASA, `yt:` embeds, `sc:` for ESA), each with its body and kind.

### Places and radio

**Built 2026-12-06 as the Radio realm** (the user: "for radio, do radio stations around the world"): `fetch_radio.py` and `build_radio.py`, 2,441 stations on the map in 215 countries, grouped by what they play from their own tags, with the Earth filter panel. Soundscapes stayed in Earth (radio aporee).

- **Radio Browser** (no key):
  - 67,064 stations (3,178 marked broken), 234 countries, 626 languages.
  - **47,907 stations with an HTTPS stream that passed its last check, across 230 countries** (195 with 3 or more stations; 22,390 have coordinates). Codecs: mp3 32,666, AAC/AAC+ 13,726.
  - Station tags normalised against the genre ids in `work/all_genres.csv` match **608 of 3,651 genres** (389 with 3 or more stations), enough for "live now" on those genres.
- **Radio Aporee** (collection `radio-aporee-maps` on the Internet Archive): **80,925 geotagged field recordings**.
  - Each has latitude and longitude, a date and a license URL. Sample: CC BY-SA 3.0 30 %, Public Domain Mark 36 %, CC BY 3.0 16 %, BY-NC-ND 14 %, BY-NC-SA 4 %.
  - The mp3s stream from archive.org with ranged GET.
  - The aporee.org map itself is script-driven; use the Internet Archive.

### Instruments

- **Wikidata:** 2,398 items with a Hornbostel–Sachs class; only 93 have P51 audio.
- **Commons:** a full-text search for "instrument" finds 21,245 audio files (noisy). A per-instrument category crawl is needed and slow at 10 a minute.
- **University of Iowa Musical Instrument Samples:** about 30 orchestral instruments, free to use without restrictions. Single notes in AIFF/WAV; check browser playback, because Chrome does not play AIFF.
- The real count of instruments with sound is unknown until the Commons crawl. 800 looks out of reach without YouTube demos.
- **Built 2026-12-07** (the user: "include where the instrument is from, its history, and the picture of it too", then "go"): 147 instruments with a recording that plays here, 401 recordings. Of 3,515 Commons audio files looked at, most fell to a few instruments (piano, organ, flute, violin) and are capped at 8 each; 168 sat in categories that name no one instrument and whose title names none either.
  - Photos for 144 (Wikidata P18, credited), origin for 60 (35 from Wikidata P495/P17, 23 from the article's first sentence, 2 by hand: the charango and the djembe; the xylophone's "Greece" from Wikidata is taken off by hand), dates for 10, History sections for 92.
  - The Wikidata Query Service asked for 1,000-second pauses after each heavy query, and Commons for long gaps; the fetch waits as asked and resumes.
  - The University of Iowa samples were not used: AIFF, which most browsers don't play.
  - Checked by hand and dropped: recordings of a metal bench, passing trains and their whistles, a pot-banging protest, interviews about the psalmodicon, Sanskrit recitations filed under the tambura, a brass band under a Romanian violin, a synth patch under the organ, a science paper's clip under the violin, a MIDI file. "Anvil" had collected other instruments' demos and is left out.
  - The play check (`check.py`) stalls: Commons answers 429 to this machine's direct file requests. Instead every file was looked up through the Commons API (all exist and are audio), and the page's own player played them (Koto, checked in the browser pane).

### Old recordings (dropped: not built)

- **Great 78 Project** (`georgeblood` on the Internet Archive):
  - 187,039 items. No license field; public domain in the US by date. **28,176 are dated 1890–1925.**
  - The wider `78rpm` collection has 67,472 dated 1890–1925.
  - US recordings published before 1926 are public domain as of 2026 (Music Modernization Act: pre-1923 freed in 2022, then 100 years after publication).
  - Labels sued over Great 78 in 2023. Use only items dated before 1926, and check the suit's outcome before going later.
- **Library of Congress National Jukebox:**
  - 20,274 recordings (20,126 dated 1890–1925). The JSON API needs no key.
  - Only the **WAV masters** are linked (tile.loc.gov, ranged GET works, large files); the mp3 link is empty.
  - Rights note: pre-1923 recordings are public domain, the rest are "courtesy of Sony/EMI". Use pre-1926 items, credit "Library of Congress, National Jukebox".
- **UCSB Cylinder Audio Archive:**
  - Cylinders recorded before 1923 are public domain. Post-1922 mp3s are CC BY-NC 2.5, credited "University of California, Santa Barbara Library".
  - A sample mp3 on its S3 bucket returned 403 to the script. **Test in the browser pane** before relying on it. Total count not measured.
- First Sounds phonautograms: not checked; hand-pick.

### Music (what Spotify lacks)

- **SoundCloud:** oEmbed (`soundcloud.com/oembed`) and the widget (`w.soundcloud.com/player`) work without a key. The search API refuses without a registered app (401).
- **Bandcamp:** the embed player (`bandcamp.com/EmbeddedPlayer/track=<id>`) loads with no frame restrictions. There is no public API or oEmbed; the track id comes from the track page's HTML.
- **Finding tracks without search:** MusicBrainz artist URL relations list Bandcamp and SoundCloud pages, and `work/mb.json` already exists. Use those, not keyword search.

## Calibrated targets (replacing plan section 6)

| Realm | Calibrated target | Basis |
|---|---|---|
| Animals: birds | **≥ 9,000 species with a grade A/B recording; all 241 families xeno-canto covers** | 9,428 species have ≥ 5 recordings and 68 % of recordings are A/B; iNaturalist adds 6,424 bird species as a fallback |
| Animals: other | **≥ 4,000 species**: insects ≥ 2,000, frogs ≥ 1,500, mammals incl. bats ≥ 900, reptiles ≥ 100, marine ≥ 40 | iNaturalist 2,088 / 1,443 / 793 / 147; xeno-canto 1,080 Orthoptera, 864 Anura, 218 bats, 506 land mammals (overlapping); NOAA 53 clips and 17 cetacean species on iNaturalist |
| Languages | **≥ 900 languages with real speech (stretch 1,000); ≥ 90 % of the 314 languages with ≥ 1 M speakers; the whole IPA pulmonic chart plus vowels** | Lingua Libre 386, Wikitongues about 800 (overlapping), Tatoeba 43, Commons/Wikidata about 200; UCLA's 312 are link-only for now |
| Earth | **35 kinds × 3 recordings without Freesound; 60 kinds × 3 with a Freesound key**, every item labelled recorded or converted | Commons tens to hundreds per phenomenon; NOAA; xeno-canto soundscapes |
| Space | **60 hand-picked items**, labelled by body and kind | 27 Hubble, Chandra, Perseverance, ESA and Iowa pages; the NASA audio API is unusable |
| Places | **radio from ≥ 200 countries** (HTTPS stream that sends audio within 5 s); **≥ 5,000 geotagged soundscapes** | 230 countries have checked HTTPS stations; Aporee has 80,925 |
| Instruments | **≥ 300 instruments with sound, placed in Hornbostel–Sachs** (re-calibrate after the Commons crawl) | 2,398 classed on Wikidata, 93 with P51; Commons search 21 k noisy hits; Iowa about 30 |
| Old recordings | **≥ 3,000 dated recordings before 1926**, spread across years | Great 78 has 28,176 dated 1890–1925; LOC 20,126; UCSB still to test |
| Music | unchanged: every genre with ≥ 5 playable songs; under 3,000 blank key slots | |

## Step 1: what was built

- **Realm switcher**: a globe menu in the top bar (Music plus the 8 realms). Opening a realm sets `body[data-realm]`, hides the music map, filters, panel and player, and shows the realm's own. The address keeps `#realm=<k>&node=<id>`; Back and shared links work. Music's own address is unchanged.
- **Lazy loading**: `realms.js`, `realms.css` and `data/realms/licenses.js` load only the first time a realm opens. The first page load is unchanged apart from the menu's HTML (about 1.5 KB).
- **Realm data**: `data/realms/<realm>/nodes.js` (nodes: `[id, name, parent, x, y, colour, items, chunk, note]`) and `data/realms/<realm>/items/<chunk>.js` (items: `[play, title, by, license, credit url, kind, extra]`), loaded when needed. A realm with no data shows a card saying what it will hold and where from.
- **One player, an adapter per source**: `<audio>` for `xc:`, `inat:`, `wm:`, `ia:`, `url:` and `radio:`; the YouTube IFrame API (youtube-nocookie) for `yt:`; iframes for `ml:`, `bc:` and `sc:`. One sound at a time: music pauses a realm sound and the other way round. If a realm sound is still playing while you are back in Music, the globe button shows a pulsing dot.
- **Now-playing card**: kind badge (recorded, converted, sonified, recreated), title, credit, license (linked to its deed), source link.
- **Panel, search, favorites and Keep playing** work in every realm. Favorites are kept across realms in `en-realm-favs`. Rows whose license is not on the list open at the source.
- **License allowlist**: one place, `data/realms/licenses.js` (`play`). JSON after the `=`, so the Python build scripts can read it too.
- **Download** (the user asked 2026-12-05): a button on the player, only for a file whose license is on the list, and only from the source's own file: xeno-canto's `/download` page, the Commons, iNaturalist, Internet Archive or NOAA file URL. Its tooltip gives the credit and license. It is hidden for YouTube, Bandcamp, SoundCloud, Macaulay embeds and live radio: the source link is there instead. No YouTube audio download, ever.
- **CSP**: `media-src` is now `https:`, because radio streams come from many hosts.
- **Test realm**: `#realm=_test` (not in the menu), with one real item per adapter.

**Checked in the browser pane:**
- xeno-canto, iNaturalist (mp3), Commons, Internet Archive (Aporee) and NOAA files play;
- YouTube plays; the Macaulay embed loads; the SoundCloud widget plays;
- FIP radio plays (SomaFM failed in the pane, see below);
- Keep playing advances and skips link-only rows;
- Download links: Thunder → `commons.wikimedia.org/wiki/Special:FilePath/Thunder.wav`, Hooded Crow → `xeno-canto.org/1077561/download`; hidden for YouTube, SoundCloud and radio;
- favorites, search, the empty-realm card, phone width;
- music pauses the realm sound and the other way round;
- the music map, panel and player look and behave as before on desktop and phone (compared with the unchanged `main`). The only visible change is the globe button.

**Not checked yet:**
- a UCSB cylinder: none in the test realm; the cylinders come in step 4;
- an iNaturalist m4a: the test one is all-rights-reserved, so it only links;
- a Bandcamp embed: Bandcamp shows scripts a bot check, so there is no test track id yet.

**Notes for the fetch scripts:**
- HLS (`.m3u8`) radio stations don't play in desktop Chrome without a library, so drop them.
- Test each stream once; the SomaFM mp3 stream failed in the pane (NotSupportedError) while FIP and BBC played.

**Not done in step 1:** the phone app (`build_phone.py` has its own page). It gets the realms later.

**Phone app, 2026-12-07:** a fifth tab, **Sounds** (`android/app/src/main/assets/sounds.js`), with Animals, Languages and voices, Earth, Radio and Instruments as lists instead of maps: the realm's groups with how many sounds each holds, a search over the realm's names, a page for each node (an animal's iNaturalist photo and summary, an instrument's photo, origin, family, About it and History), and its sounds. Earth and Radio show every place's or station's sounds under a kind, as the website's panel does. Rows that can't play here (license, YouTube, Bandcamp, SoundCloud, Macaulay) open at their source. The realm data is not in the app: it loads from the website (GitHub Pages) when the tab opens, so the app grew by about 20 KB. Sounds play on the phone's own player: the next one in the list is handed to it straight away, so it goes on with the screen off; at the end of a list Keep playing goes to a neighbouring node. The small player shows a playing sound and opens its list. Starting a song stops the sound and starting a sound pauses the song. The Filters panel and the maps are left out on the phone.
  - Checked in the browser at the phone's width (Instruments: Koto with its photo and facts, played; Earth: Rain's 100 recordings, played; Radio: a jazz station, played live; Animals: search, a species with its iNaturalist photo, the dice, next; back steps up the tree; a song pauses the sound and the other way round). Installed on the Jelly Star; the phone was locked, so it was not tried by hand there.

## Blocked, and why

| What | Why | Unblock |
|---|---|---|
| Freesound | needs a key | user creates an account and API key and puts it in `work/keys.json` |
| Fast Commons crawl | Wikimedia caps unidentified User-Agents at 10 a minute | user decides on a contact User-Agent, or crawl slowly in the background |
| Wikidata Query Service | rate-limited to 1 a minute during an outage | use QLever (`qlever.cs.uni-freiburg.de/api/wikidata`), which worked fine |
| UCLA Phonetics audio | site serves Git LFS pointers; real audio only in Zenodo zips | link only |
| Watkins marine mammals | site under maintenance | check again later |
| Tatoeba language join | full sentence export is 220 MB | use the per-language API instead |
| Macaulay and UCSB file checks | bot check / 403 to scripts | verify in the browser pane in step 1 |

## Next step

Step 2, Animals (see the plan). What step 1 asked for, kept for reference:
- a realm switcher;
- realm-aware map, panel, search, favorites and Keep playing;
- one player with adapters: `<audio>` for `xc:`, `inat:`, `wm:`, `ia:`, `url:` and `radio:`; iframes for `yt:`, `ml:`, `bc:` and `sc:`;
- the now-playing card with credit, license, source link and kind.

Music must look and behave exactly as now; verify in the browser pane. Test in the browser that these play:
- a xeno-canto mp3;
- an iNaturalist m4a;
- a Macaulay embed;
- a UCSB cylinder;
- an Internet Archive Aporee mp3;
- one HTTPS radio stream.

Decision 4 is settled (BY-NC-ND plays). Step 2 (Animals) can start.

## Animals, built 2026-12-06

- 15,268 species, 39,688 recordings (up to 3 a species): birds 10,096, insects 2,574, amphibians 1,518, mammals 822, reptiles 134, ray-finned fish 41, others 83.
- Against the targets: birds and insects and frogs met; mammals 822 of the hoped-for 900; reptiles 134 (≥ 100); marine: 32 NOAA mammal clips and 8 fish and invertebrate clips, plus iNaturalist.
- Left out: iNaturalist sounds filed under plants, fungi, lichens and flatworms (they record the place). GBIF's backbone now gives ray-finned fish no class and reptiles no order; the build files the first under Actinopterygii and uses the class as the order for the second.
- Size: nodes.js 1.4 MB, items 8 MB in 44 chunks, loaded only when the realm opens. The phone app does not build Animals in; it loads from the website (the Sounds tab).
- Checks: `python scripts/realms/check.py animals` (sample of 300) and `work/review/animals_listen.md` (30 random items to listen to).

## Earth and space, built 2026-12-06

- One realm (the user asked for Earth and Space together): data in `data/realms/earth/`, map in two halves.
- Earth: 23 kinds of sound, 115 recordings (106 recorded, 9 converted). Sources: Commons (sound categories and title search), NOAA Fisheries (6 under-water clips), the Internet Archive's field recordings only (radio aporee, Yellowstone's sound library, Stephen McGreevy's natural radio).
- Empty: tornadoes, landslides and rockfalls, wildfires (nothing real passed the filters). Thin: avalanches 1, the aurora 2, lava 2, icebergs 3, earthquakes 3, snowstorms 3.
- **No Freesound** (no key in work/keys.json): it is the source that would fill the gaps.
- Space: 17 bodies and kinds of object, 64 recordings (8 recorded on Mars, 10 converted, 46 sonified), hand-picked in `scripts/realms/space_picks.json`. Not found by script: the Sun, pulsars, Voyager's plasma waves.
- Filters and hand drops: `build_earth.py` (fakes, music, speech, animals, people, lengths 4 s to 20 min); 19 hand drops under "earth" in `hand_picked.json`.
- Checks: `python scripts/realms/check.py earth --all`; `work/review/earth_listen.md` (30 random items to listen to).

## Round 3, 2026-12-06

What the user asked for, and what was done:
- **Animals**: a species' panel shows an iNaturalist photo (CC or CC0 only, credited), a few lines of its Wikipedia article (both through `api.inaturalist.org`), and GBIF's map of where it has been recorded, with a pin where the playing recording was made. Every xeno-canto and iNaturalist item now keeps `ll` (latitude, longitude to 0.1°).
- **Languages**:
  - Sign languages are left out (Glottolog's sign language family, and names with "Sign Language").
  - The IPA chart is off the map (label weight -1): reached from its **Sounds of speech (IPA)** button, not drawn, never picked by the dice.
  - The land is drawn under the map (`data/realms/land.js`, Natural Earth 1:110m, `build_land.py`), so the map can be seen against the dark background.
  - Sentences first: a language with a person speaking or a sentence gets no single words. New phase `phrases` fetches Lingua Libre's phrases and sentences (three words or more) for every language code.
  - The Sounds of Language YouTube channel (@soundsoflanguage8453): its 86 videos, each a speaker reading a short text, on 85 languages (Serbian and Croatian are one Glottolog language). Phase `sol` reads the channel's public uploads page (no key); the title's language is matched to ISO 639-3 by hand. They play as YouTube embeds, counted as speech, right after Wikitongues.
  - The UCLA Phonetics Lab Archive (CC BY-NC 2.0), where most of those videos come from: phase `ucla` reads its 310 language pages. Stories and conversations count as speech; a word list only where a language has nothing longer. Its own MP3 links are Git LFS pointers (131 bytes), so the audio plays from `media.githubusercontent.com/media/ucla-humanities/uclaphoneticsarchive.github.io/main/...`. The channel's other sources: the Rosetta Project's Lomax recordings on the Internet Archive (no license given, left out) and ELAR (account needed, left out).
- Realm data files carry `V` in `realms.js` as their version (it had stayed at 20261205b); bump it whenever data/realms changes, so a rebuilt realm isn't served stale from the browser's cache.
- **Earth**: Space is taken out (`build_space.py`, `space_picks.json` and `realm_pack.py` removed). Earth is a world map where every dot is a place. Each recording says where it was made, and its conditions from its own words, place and date (how strong, on what, the setting, the tropics or Arctic, time of day, month and season, height). New phases `places` (radio aporee, each phenomenon in many languages, with coverage coordinates; up to 90 per phenomenon looked up, spread over countries) and `coords` (Commons files' coordinates).
- Earth numbers: 752 places in 91 countries, 848 recordings (821 recorded, 27 converted). Rain in 49 countries, wind in 42, waves in 41. Still empty or thin (no Freesound): tornadoes, landslides, wildfires, aurora on the map, lava, earthquakes, icebergs.
- Later the same day (the user: "yes" to Freesound, "the earth map has an extra continent on the left", "create a better filter system for earth"):
  - The extra continent: a land ring across the 180° line (Russia's far east) is drawn a second time a map-width to the left, and the whole of Russia showed off the left edge. The land is now clipped to the map's width.
  - Freesound (phase `freesound`, the key in a header): CC0, CC BY and CC BY-NC sounds, geotagged first; its own tags drop sound design (synth, processed, layered, loops, effects, games). Under "The deep ocean" a Freesound sound must name the sea. More things count as off-topic everywhere: sinks and taps, footsteps, boats, whales and dolphins, pools.
  - "fire" no longer drops a recording under Wildfires. Places with no country under them on the coarse map are named by their coordinates, not "at sea".
  - Up to 100 recordings per phenomenon: 1,295 recordings, 1,093 places, 103 countries. Tornadoes, avalanches, landslides, wildfires and aurora are still thin: on Freesound "tornado" is mostly sirens.
  - Filters: a **Filters** button and panel (kind of sound, continent, setting, strength, surface, time of day, season, zone, recorded or converted, source), with counts; the map, lists, dice and keep-playing all follow it; kept in the address as `f=`.
  - Play check of all 1,295 (`check.py earth --all`): no dead file found. 28 answers were Wikimedia Commons saying "too many requests" (HTTP 429) to this machine, not missing files; 6 of them answered on a slow retry and played, the rest kept being rate-limited. One Internet Archive timeout played on retry. The report did show music that had slipped in (78s like "It ain't gonna rain no mo' (1923)", a Sousa arrangement, Berlioz, a composer's tracks), so those are dropped by hand and by pattern, with sound-effect library takes (sfx, explosions), malls and fountains: 1,293 recordings now.
