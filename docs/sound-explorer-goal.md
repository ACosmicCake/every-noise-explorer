# Goal prompt: Every Sound

Paste everything below the line into a new Claude Code session opened in this folder.

---

**Goal:** turn Every Noise Explorer (this repository: the static site at index.html/app.js and the Android app in android/) into the most complete and trustworthy sound explorer there is. It keeps its music map and adds separate realms for every other kind of sound:

- **Animals:** birds, insects, frogs, mammals, marine life.
- **Earth:** weather, water, ice, volcanoes, earthquakes.
- **Space:** recorded, converted and sonified.
- **Languages and voices:** speech in every language that has a recording, the IPA chart, vocal techniques.
- **Places:** soundscapes and live radio.
- **Instruments.**
- **Old recordings.**
- **Human-made sounds.**

Music also gets what Spotify lacks, through YouTube, Bandcamp and SoundCloud embeds.

Read `docs/sound-explorer-plan.md` first. It has the realms, the sources and their terms, the data layout, the quality checks, the order of work and the first targets. Treat it as the starting design. Change it when the facts disagree, and write down why in the plan.

**How to work**
1. **Survey before building.** For every source in the plan, check its current API, terms and license fields, and measure what it actually has for this purpose. Then:
   - replace the plan's targets with real numbers;
   - list what needs an account or a key, and stop to ask the user only for those.
   Keep a running status file, `docs/sound-explorer-status.md`. It holds what is done, the counts per realm, what is blocked and why, and the next step, so that any later session can pick up from it.
2. **Build the groundwork:**
   - a realm switcher;
   - a map, panel, search, favorites and Keep playing that know about realms;
   - one player with an adapter per source (`<audio>` for files and streams, the official embed for YouTube, xeno-canto, Macaulay, Bandcamp and SoundCloud);
   - a now-playing card showing the title, who recorded it, the license, a link to the source, and what kind of sound it is (recorded, converted, sonified, recreated).

   The music realm must look and behave exactly as it does now. Check that in the browser before moving on.
3. **Then the realms, in this order:** Animals; Languages and voices; Earth and Space; Places and radio, Instruments, Old recordings, Human-made.
   - Each realm gets:
     - a fetch script into `work/realms/<realm>/` (resumable, never fetching twice);
     - a build into `data/realms/<realm>/` (a small map file, plus item chunks loaded only when needed);
     - an entry in `scripts/realms/hand_picked.json` for hand fixes;
     - a README section naming its sources and licenses.
   - Finish one realm to its target before starting the next.
4. **Link the realms:** genre ↔ language ↔ place ↔ instrument through Wikidata; animals ↔ music made from or about their sounds.
5. **Close the music gaps.** Keep `scripts/fetch_youtube.py` and the hand picks going, and add Bandcamp and SoundCloud embeds. The targets: every genre with at least 5 playable songs; key artists represented by songs that really stand for them in that genre, never a live, cover or remix version unless the genre is about that.
   - Two background jobs may still be running from the last session: `scripts/fetch_apple.py` (log `work/review/fetch_apple.log`) and `scripts/fetch_youtube.py` (log `work/review/fetch_youtube.log`).
   - Don't start a second copy of either. Fold their results in with `python scripts/build_songs.py work work/genre_artists.json` once they have finished.

**What counts as accurate**
- **Identity:** take the subject from the source's structured fields (species, language code, year, station country), never guessed from a title when a field exists.
- **YouTube:** only from allowlisted channels, or from the subject's own channel, and the title has to name the subject.
- **Fakes:** reject relaxing, sleep, ASMR, "10 hours", meditation, music beds, narration, compilations, reactions, remixes and covers.
- **Quality:**
  - xeno-canto grade A or B;
  - iNaturalist research grade;
  - 5 s to 10 min, or a start and end time picked inside a longer video;
  - the subject clear and alone where the source says so.
- **License:** an allowlist of public domain, CC0, CC BY, CC BY-SA, CC BY-NC, CC BY-NC-SA, CC BY-ND and official platform embeds. The credit shown is exactly as the source asks. Anything else is a link, never played in the page.
- **Sensitive recordings:** never embed anything marked sacred, secret or restricted (endangered-language archives often mark these), or private people outside a published archive.
- **Before every publish,** a check script tests that every item still plays (a ranged GET for files, oEmbed for YouTube, audio within 5 s for radio) and reports dead items, bad licenses, junk titles and empty map nodes. Fix or drop them.
- **You cannot listen,** so after each realm write `work/review/<realm>_listen.md`: 30 random items, each with a link and what it should be. Ask the user to listen and fix what they report.
- **Space and Earth:** every item carries its kind label. A sonification never passes as a recording.

**Limits that always apply**
- **Privacy:** never put the user's name, email or other details in a request. Use the User-Agent `site-check/1.0` everywhere, even where a source asks for contact details; if a source refuses without one, ask the user.
- **Accounts and keys:**
  - Never create accounts, enter passwords or accept terms for the user; ask them to.
  - Keys the user makes go in git-ignored `work/keys.json`. Never print or commit them.
  - Never read the Spotify Client ID or the YouTube key from browser storage.
- **Downloads:** ask before any single download over about 100 MB (state the file, source and size). Bulk speech corpora such as Common Voice are out.
- **Load on sources:** stay polite: about 1 request a second, back off on errors, respect each API's stated limits.
- **Hosting:** never copy audio into the repository or the app; always stream from the source. The site's first page load must not grow. The phone app's assets should grow by less than about 15 MB in total.
- **Phone:** rebuild it with `python scripts/build_phone.py`, then `./gradlew assembleDebug` (JAVA_HOME is Android Studio's jbr), then `adb install -r`. Don't work around the screen-time app on the phone if it blocks the app; say so and carry on.
- **People:** use they/them for anyone whose pronouns are unknown. No subagents unless the user asks.
- **Publishing:** commit and push each finished, verified step: it goes live on GitHub Pages, and the user has asked for finished work to be published. Verify every visible change in the browser pane first, music included.

**Done means:**
- Every realm is live on the site and on the phone and meets its calibrated target.
- Every map node plays something, or says why it can't.
- Every item shows its credit and license.
- The check script reports nothing dead.
- The README documents every source.
- The status file says what is left, if anything.

Keep working through the steps until then. Stop only for the user's keys, approvals for large downloads, or listening.
