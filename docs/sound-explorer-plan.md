# Every Sound: plan for growing Every Noise Explorer past music

Brainstorm, 2026-12-05. The goal prompt that puts this into action is `docs/sound-explorer-goal.md`.

## 1. What it should feel like

Today the site is one map of 6,291 music genres. The aim is one explorer for everything that can be heard, split into **realms** that never mix:

| Realm | What is in it | How its map is laid out |
|---|---|---|
| **Music** (exists) | the 6,291 genres, plus music that Spotify lacks | as now |
| **Animals** | birds, insects, frogs, mammals, whales and fish | tree of life (class → order → family → species); a second view by where each recording was made |
| **Earth** | water, wind, thunder, ice, volcanoes, earthquakes, geysers, singing sand, underwater sounds | groups by element; a world map view |
| **Space** | sound recorded on Mars, seismic data from Mars and the Moon, plasma and radio waves, pulsars, data turned into sound | grouped by body (Sun, planets, moons, comets, deep space); every item says what kind of sound it is |
| **Languages and voices** | a speaker in every language there is a recording for, the sounds of the IPA chart, whistled, click and tonal speech, throat singing, yodelling | world map placed by Glottolog coordinates and coloured by family; a family-tree view; a phoneme view |
| **Places** | soundscapes from cities, markets, forests and transport, plus live radio from every country | world map |
| **Instruments** | every instrument with a recording | Hornbostel–Sachs families (idiophones, membranophones, chordophones, aerophones, electrophones); a world map by origin |
| **Old recordings** | phonautograms from 1860, wax cylinders, 78s | timeline by year |
| **Human-made** | machines, vehicles, obsolete technology, alarms, crowds | groups by kind |

All realms share the same player bar, search (results carry a realm badge), favorites, Keep playing, and phone app.

**One honesty rule applies everywhere:** every item says what you are hearing:

- **Recorded:** a microphone in air or water.
- **Converted:** vibrations or radio waves shifted into the range people can hear, such as seismograms or plasma waves.
- **Sonified:** numbers mapped to tones, such as Chandra images.
- **Recreated:** synthesised or acted out.

Space and Earth are full of sonifications and "relaxing 10 hours" fakes. The label is what keeps the realm trustworthy.

## 2. Where the sounds come from

The rule is to play from the source and never copy audio into the repository or the app. Every item stores its license and the credit the source asks for, and the player shows both.

### Animals
- **xeno-canto**: birds, grasshoppers, bats, frogs and land mammals; over 1 million recordings.
  - Every recording carries its own Creative Commons license.
  - The terms ask for the recordist's name, the license and the XC number to be shown.
  - API v3 has needed a personal key since October 2025. A member with a verified email gets one.
  - *Survey 2026-12-05:* the mp3 file URLs, `/<id>/download` and the embed player all work **without a key**. GBIF mirrors every xeno-canto dataset with the mp3 URL, per-recording license, type, XC number and the grade (`xap:Rating`, 5 = A … 1 = E). So the data comes from GBIF with no key, and **the xeno-canto key is optional** (fresher records, grade filter in the query).
  - Quality grades A to E: keep A and B. Prefer the "song" or "call" type, 5 to 90 s long, with no background species when that can be told.
- **iNaturalist**: observations with sound under CC licenses, which fill insects, frogs and mammals. Its read API needs no key; keep under about 60 requests a minute. Keep research-grade observations only.
  - *Survey:* about a third of its sound files are WAV (up to 12 MB or more). Prefer m4a/mp3. About 280,000 research-grade sounds have no license and are excluded.
- **Macaulay Library (Cornell)**: there is no public API. Its embed player is allowed for non-commercial use and shows the credit itself. Use it only to fill a species nothing else covers, chosen by hand. Credit format: "Name / Macaulay Library at the Cornell Lab (ML123)".
- **Whales and marine life**: NOAA and USGS (US government, public domain), MBARI's hydrophone, the Watkins Marine Mammal Sound Database (personal and academic use, so link or stream only), and Wikimedia Commons.
  - *Survey:* NOAA Fisheries has 53 public-domain clips, several sped up, so those are labelled **converted**. The NOAA PMEL sounds page returns 403. Watkins was offline (maintenance). MBARI's archive is day-long files, so hand-pick at most. iNaturalist adds 17 cetacean species.
- **Taxonomy**: GBIF or iNaturalist names and ranks, plus each species' common name in English.

### Earth
- Wikimedia Commons sound categories (thunder, rain, waterfalls, glaciers, geysers and so on).
- USGS volcano and infrasound recordings and NOAA PMEL ocean acoustics (icequakes, "Bloop", undersea volcanoes). Both are public domain.
- IRIS/EarthScope sonified earthquakes.
- Freesound: CC0 and CC BY sounds, which needs a free API key from the user. *Survey:* Commons has only tens to hundreds of files per phenomenon (thunder 81, volcano 8), so **Freesound is what makes 60 kinds possible**.
- Radio Aporee sound map and Internet Archive field-recording collections.
- YouTube only from an allowlist of channels: USGS, NOAA, NASA, universities and named field recordists.
- **Reject** "relaxing", "sleep", "ASMR", "10 hours", "meditation", "with music" and narration.

### Space
- NASA, which is mostly public domain:
  - the Perseverance and Ingenuity microphones on Mars (real sound in Mars air);
  - InSight marsquakes (converted);
  - Voyager, Cassini, Juno and Parker plasma waves (converted; University of Iowa RPWS);
  - Chandra and Hubble sonifications (sonified).
- ESA (Rosetta comet "song", Huygens descent on Titan): check each item's license.
- Pulsars from radio observatories such as Jodrell Bank.
- Each item gets its body (Sun, Earth's magnetosphere, Mars, Jupiter, Saturn, comet, pulsar...) and its kind (recorded, converted or sonified).
- *Survey:* the NASA Images API's 138 audio items are podcasts and launch coverage, not space sounds. Space is hand-curated from the mission pages: Hubble's 27 sonifications (YouTube plus mp4), Chandra (YouTube), Perseverance (mp4) and ESA's SoundCloud.

### Languages and voices
- **Glottolog** (CC BY 4.0) is the backbone: about 8,500 languages with family, coordinates and ISO code. Wikidata adds speaker counts (P1098) and endangerment.
- **Wikitongues**: oral histories in 800+ languages on YouTube and its own site. Its license is CC BY-NC or CC BY-SA, and each video's own license decides. This is the best single source of real speech per language.
- **Wikimedia Commons and Lingua Libre**: word pronunciations under CC BY-SA, such as "hello" and numbers, for hundreds of languages. Also a recording of every IPA consonant and vowel.
- **PHOIBLE** (CC BY-SA): the sounds each language uses. Combined with the IPA recordings, a language page can play its own consonants and vowels.
- **Tatoeba**: CC-licensed recordings of sentences. **UCLA Phonetics Lab Archive** (CC BY-NC): word lists for hundreds of languages.
  - *Survey:* Tatoeba audio covers only 43 languages, and 77 % of it is CC BY-NC-ND.
  - UCLA lists 312 languages, but its site now serves Git LFS pointer files instead of audio. The real files sit only in Zenodo zips, so **UCLA is link-only** for now.
  - Lingua Libre has 386 languages with files (245 with 50 or more). Wikitongues is the main route to the rest.
- **Endangered-language archives** (ELAR, PARADISEC, AILLA): many items are restricted or sacred. Link to the archive page, never embed, and skip anything marked restricted.
- **Mozilla Common Voice** comes only as bulk downloads of many gigabytes, so skip it.
- The **voice** groups (whistled languages, clicks, tones, throat singing, yodelling, beatboxing, lullabies) link to the music genres that use them.

*Survey note on Wikimedia:* the Commons API caps the generic User-Agent at 10 requests a minute, and the Wikidata Query Service was down to 1 a minute. For Wikidata use QLever (`qlever.cs.uni-freiburg.de/api/wikidata`), which needs no key.

### Places and live radio
- **Radio Browser** (radio-browser.info): an open, community-run list of about 50,000 stations, with no key.
  - Keep stations whose HTTPS stream plays, grouped by country and language.
  - Map their tags onto music genres, so a genre's panel can say "live now: 3 stations play this".
  - *Survey:* 47,907 stations have a checked HTTPS stream, across 230 countries. Their tags match 608 genre ids (389 with 3 or more stations).
  - Radio Aporee is on the Internet Archive (`radio-aporee-maps`): 80,925 geotagged recordings, each with its own license.
- **Soundscapes**: Radio Aporee, geotagged Freesound, Wikimedia Commons and the Internet Archive.

### Instruments
- **Wikidata**: an instrument's Hornbostel–Sachs class (P1762), its origin and image, and **P51 "audio"**, which links a Commons recording.
  - *Survey:* P51 is **not** a cheap catch-all. It is on only 9,882 items in all: 1,496 taxa, about 85 languages, and 93 of the 2,398 instruments that have a Hornbostel–Sachs class. Commons categories have to do the real work.
- Wikimedia Commons instrument categories and the University of Iowa Musical Instrument Samples (free to use).
- YouTube demos from museum, university and the maker's own channels for instruments with nothing else.
- Each instrument links to the music genres named after it, such as "kora", "duduk" and "steel pan" in World mode.

### Old recordings
- UCSB Cylinder Audio Archive: free downloads, most of it public domain.
- The Internet Archive's Great 78 Project.
- Library of Congress (National Jukebox, American Folklife Center).
- First Sounds phonautograms, back to 1860.
- Each gets its year, so the timeline works, and links to its music genre where there is one.
- *Survey:* Great 78 has 28,176 items dated 1890–1925, and the Library of Congress Jukebox 20,126 (WAV masters only). US recordings published before 1926 are public domain in 2026, so **keep to pre-1926 items**. Great 78 was the subject of a 2023 label lawsuit. UCSB's mp3s returned 403 to a script, so test them in the browser.

### Music Spotify does not have
- Keep going with `scripts/fetch_youtube.py` and the hand picks.
- Add **Bandcamp** and **SoundCloud** through their own official embed players. Underground, netlabel and DIY scenes live there, and these are exactly the genres where Spotify misrepresents acts.
  - *Survey:* both embeds work without a key. SoundCloud search needs a registered app, and Bandcamp has no API. So find tracks through **MusicBrainz artist URL relations** (`work/mb.json`), not keyword search.
- Add the Lomax / Global Jukebox and Smithsonian Folkways YouTube channels for traditional music. Check their terms first.
- Targets:
  - every genre with at least 5 playable songs (336 short of that now);
  - blank key slots from 8,641 down to a few thousand;
  - every hand pick checked again for live, cover and remix versions.

## 3. How the data is built

Keep the current pattern: fetch once into `work/` (resumable caches), then a build script writes small files into `data/`.

```
scripts/realms/<realm>_fetch.py    -> work/realms/<realm>/*.json   (resumable, polite, never refetches)
scripts/realms/build_realms.py     -> data/realms/<realm>/nodes.js (the map: id, name, parent, x, y, colour, count)
                                   -> data/realms/<realm>/items/N.js (chunks of playable items, loaded on demand)
scripts/realms/check_realms.py     -> work/review/realms_check.tsv (dead links, bad licenses, junk titles, empty nodes)
scripts/realms/hand_picked.json    -> hand choices and removals per realm, like scripts/hand_picked.json
```

Each item row looks like `[play, title, by, license, credit_url, kind, extra]`. `play` says how it plays:

| `play` | Source |
|---|---|
| `yt:<id>[@start-end]` | YouTube |
| `xc:<id>` | xeno-canto |
| `wm:<Commons file>` | Wikimedia Commons |
| `ia:<item>/<file>` | Internet Archive |
| `inat:<sound id>` | iNaturalist |
| `ml:<asset>` | Macaulay embed |
| `bc:<track id>` | Bandcamp embed |
| `sc:<track url>` | SoundCloud widget |
| `radio:<station uuid>` | Radio Browser |
| `url:<public-domain file>` | a public-domain file, such as one from NASA |

The player needs one adapter per kind: plain `<audio>` for files and streams, and an iframe for embeds. One `now playing` card shows the title, who recorded it, the license and a link back to the source.

**Budget:** the first page load must not grow. Each realm's map loads only when that realm is opened, and items load per node. The phone app gets the same files. Audio is always streamed, so the APK only grows by the index files; aim for under 15 MB extra in total.

## 4. How to know it is accurate

Claude cannot listen, so accuracy comes from checks that can be run plus a short list for the user to spot-listen to.

- **Plays:**
  - files answer a ranged GET (206 or 200, an audio content type);
  - YouTube passes oEmbed (embeddable);
  - radio streams send audio within 5 seconds.
  - Re-run the check before every publish, and drop or replace whatever died.
- **Is what it says:**
  - The source's own identification: xeno-canto species, iNaturalist research grade, Glottolog code from the source's language field.
  - No guessing from titles when a structured field exists.
  - YouTube only from allowlisted channels, or from search results whose title names the thing and whose channel is its own.
- **Is the real thing:** reject titles with relaxing, sleep, ASMR, hours, meditation, music, remix, cover, compilation, narration, documentary or reaction. Keep "converted" and "sonified" items in Space and Earth only when labelled as such.
- **Good copy:**
  - xeno-canto grade A or B, iNaturalist with at least 2 agreeing IDs;
  - 5 s to 10 min, or a start and end time picked inside a longer video;
  - prefer the clip where the subject is loudest and alone, by the source's own tags ("no background species", type "song").
- **License:** an allowlist (public domain, CC0, CC BY, CC BY-SA, CC BY-NC, CC BY-NC-SA, CC BY-ND, platform embeds). Anything else is a link only, never played in the page. The credit is always shown.
  - *Survey:* CC BY-NC-ND is missing from this list, yet it covers about 15 % of xeno-canto, 77 % of Tatoeba audio and 19,063 iNaturalist sounds. Streaming unmodified with credit is allowed under it. Add it once the user agrees.
  - With GBIF's xeno-canto records, read the per-recording `dc:rights`, not the record-level `license`.
- **Coverage:** every node of every realm has at least one playable item, or is listed as empty with a reason. Counts per realm go into a status file after each build.
- **Spot list:** after each realm, write `work/review/<realm>_listen.md` with 30 random items (link and what it should be) for the user to listen to. Fix what they report.
- **Respect:** skip recordings marked sacred, secret or restricted, recordings of identifiable private people outside a published archive, and anything the source asks not to embed.

## 5. Order

0. **Survey (a few hours):** measure what each source really has and what its terms allow, and turn the targets below into real numbers. Note anything that needs an account or a key, which the user must make.
1. **Groundwork:**
   - a realm switcher next to the mode menu;
   - realm-aware map, panel, search and favorites;
   - the player adapters and the now-playing card with credit.
   Music must look and behave exactly as before.
2. **Animals:** the biggest win, with the clearest sources and the clearest taxonomy.
3. **Languages and voices**, including the IPA and phoneme view.
4. **Earth and Space.**
5. **Places and radio, Instruments, Old recordings, Human-made.**
6. **Links between realms:**
   - genre ↔ language ↔ place ↔ instrument (from Wikidata: country P495, language P407, instrument P1303 / P870);
   - animal ↔ music inspired by it (whale song, birdsong in Messiaen).
7. **Music gaps:** Bandcamp, SoundCloud, YouTube and the hand picks, until every genre has 5 playable songs.
8. **Full audit and publish:** site and phone app, plus a README section per realm with its sources and licenses.

## 6. Targets to calibrate in step 0

*Replaced on 2026-12-05 by the calibrated targets in `docs/sound-explorer-status.md`.* The first targets are kept below for the record. In short:
- birds rise to ≥ 9,000 species and other animals to ≥ 4,000;
- languages drop to ≥ 900 with speech (stretch 1,000) and ≥ 90 % of the 314 languages with ≥ 1 M speakers;
- Earth is 35 kinds without Freesound and 60 with it;
- places rise to radio from ≥ 200 countries and ≥ 5,000 soundscapes;
- instruments drop to ≥ 300;
- old recordings rise to ≥ 3,000 before 1926.

| Realm | First target |
|---|---|
| Animals | at least 5,000 bird species and every bird family; at least 1,500 other species (insects, frogs, mammals, marine) |
| Languages | at least 1,000 languages with real speech; 95 % of languages with at least 1 million speakers; the whole IPA chart |
| Earth | 60+ kinds of phenomenon, each with 3+ recordings, every one labelled recorded or converted |
| Space | 60+ items, labelled by body and kind |
| Places | radio from 180+ countries; 1,000+ geotagged soundscapes |
| Instruments | 800+ instruments with sound, placed in Hornbostel–Sachs |
| Old recordings | 1,500+ dated recordings before 1930 |
| Music | every genre with at least 5 playable songs; under 3,000 blank key slots |

## 7. Things only the user can do

- **Create accounts and keys:** Freesound (needed), xeno-canto API v3 (optional since the survey found a keyless route through GBIF), and Europeana if it is used. Put each key in a git-ignored `work/keys.json` that the scripts read. Claude never prints or commits them.
- **Decide on the Wikimedia User-Agent:** `site-check/1.0` is capped at 10 requests a minute. A User-Agent with a contact URL gets 200, but that URL would identify the user.
- **Decide on CC BY-NC-ND:** recommended for the allowlist, played unmodified. About 15 % of xeno-canto and 77 % of Tatoeba audio carry it.
- **Approve large downloads:** anything over about 100 MB, such as full Glottolog or PHOIBLE dumps if they turn out large. Common Voice is out.
- **Listen** to the spot lists.
