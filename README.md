# Every Noise Explorer

A map, filter and player for the 6,291 genres of [Every Noise at Once](https://everynoise.com/).
**Live: https://acosmiccake.github.io/every-noise-explorer/**

To run your own copy, double-click `Start Every Noise.bat` (needed for Spotify), or just open `index.html`. Previews need an internet connection.

## Using it

- **Map**: every dot is a genre. Click one to hear it. Scroll to zoom, drag to pan. The page itself is neutral: a genre's page wears the genre's colour, and the player the colour of what plays.
- **Top bar**: the worlds (Music, Animals, Languages, Earth, Radio, Instruments), the search, the Library (Saved, History, For you) and Settings (Spotify, YouTube, sync with the phone, light or dark, help, CSV). In a narrow window the worlds fold into one menu.
- **Search** (`/`): genres, albums, artists and sounds in one list, each with a play button that plays it and leaves you where you are. Enter opens the first. Spacing, dots and slips don't matter ("hiphop", "acdc", "radiohaed"), an artist and an album can be typed together, and an empty box offers your last searches (`find.js`, shared with the phone app). Albums and sounds come from `data/search.js`, a small index of the RYM archive and the realms, loaded the first time you use the search. Build it again with `python3 scripts/build_search.py` after either changes, and change `SEARCH_V` in `app.js`.
- **Over the map**: the four views (map, list, timeline, where they began), **Show** (All genres, Weird, Underground, World, and the **Only RYM** switch) and **Tune** (`F`), the finer dials: words in the name (`Q`), family, region, sound scores, and how the map is laid out.
- **One page a genre**: a genre that both Every Noise and RateYourMusic have is one genre, with one page: Songs (its artists and songs), Albums (RYM's, with whose list it is and when it was archived), Story (where it came from, its family tree, and what RYM says about it) and Similar. The genres only RYM has are rings on the same map, and rows at the end of the list, with a page that has Albums, Story and Similar. **Only RYM** (Show, or `Y`) keeps the map, the list and what plays to RYM's 2,723 genres and their albums; the genre you have open stays open both ways.
- **Artist, album and place pages**: everything named in the app opens its own page, in the same panel. An artist has their songs, albums and genres. An album has where it ranks on RYM, more by its artist and others at the top of its genre. A place has the genres that began there, albums from them, its radio, the languages on it, instruments and recordings. The search finds all of them.
- **Where genres began**: a world map with a dot for each genre in the results, on the country it began in. Press a country for its page.
- **Player**: the bar along the bottom, the same everywhere: previous, play, next, a dice that plays a random genre, the heart, and **What plays next**, a card that names what follows and why. Press it to choose: stay in the genre, more by the artist, stay in a place, drift to similar genres, go weirder, go deeper, travel, surprise me, or stop after this one. It also holds the queue: **Add to the queue** is in the "…" menu of every genre, artist, album and place, and the plus button on a song or an album.
- **Into another genre**: whenever the dice, or What plays next, goes on to another genre, that genre's page opens, and Back goes to the genre before it. When a song ends by itself, the Library, Settings, Sounds or a search you are in the middle of stays as it is.
- **Small helps**: under What plays next, a **sleep timer** pauses everything at a time you set. **M** mutes and brings the sound back. Taking something out of the Library shows **Undo** for a few seconds. On the phone, swipe the picture on Now left for the next song and right to go back. A saved list goes on where it was after songs from the queue, and if Android restarts the app's screen while music plays, the app takes up what is playing. While Spotify plays, the phone app follows it (Android shows a quiet "Following Spotify" notification for this): the screen keeps up with the songs, an album's end leads to the next album, and something started in Spotify itself is shown as playing there.
- **For you** (Library, For you tab): genres you haven't heard yet that sound closest to the ones you keep, save songs from or play most, each with the genre it sounds like. **Play one for me** picks one of the closest.
- **Install it**: the site can be installed as an app (Chrome's install button in the address bar, or Add to Home Screen on a phone). It keeps its own files on the device (`sw.js`), so it opens faster and works without a connection; songs still need one. On an iPhone the home screen app keeps its own sign-ins, apart from Safari's. If Spotify's sign-in ends up in Safari, the page there shows a code to paste in the app's Settings. Spotify's own player gives only previews there, so whole songs need a linked account (Premium) or YouTube.
- **A genre's panel** has three tabs. **Songs**: its artists and songs, the artist's other genres, and free releases. **Story**: what it is, where and when it began, and its family tree. **Similar**: how it sounds, the genres that sound closest, related ones and its opposite. The tab you pick stays open for the next genre. The heart keeps the genre in your Library, and Back and Forward at its top step through the pages you opened.
- **Library**: a page of its own, with what you open beside it. **One heart** keeps anything: a genre, a song, an album, an artist, a sound or a place, and Saved lists them together or one kind at a time. **Play everything saved** plays all of it in a new order. The heart also saves the song to Spotify's Liked Songs when Spotify is linked. It stays in this browser; **Sign in with Google** (in Settings, under Your devices) keeps the Library and the settings the same on every device where you sign in: any browser, and the phone app. Each device syncs when it opens, when it comes back on screen, every two minutes while open, and a moment after a change. A favorite taken out on one device goes on the other too. Settings that go along: keep playing, what plays next and after how many songs, the artists' order, light or dark, the RYM checks and their pace, and the phone app's text size. Spotify, YouTube, the volume and the listening history stay on each device. The older sync through a secret GitHub gist goes on where it is already set up, until you sign in there; what it holds comes along (`sync.js`). **Your favorites** in the top-right menu lists them: click one to open or play it, or take it out. A song that isn't on Spotify gets **Save to my favorites**, plus links that search YouTube and Spotify for it. With Audio Grabber 1.5 installed and reloaded in Chrome, the YouTube links find the first matching result and download its audio to `Music\Music Library`; without the extension, they open YouTube search as before.
- **What plays next** starts on Stay in the genre: when a song ends, another from the same genre follows. In Weird, Underground and World it moves on by itself after 3 songs (see below). The skip button jumps to it. Most genres have about 24 songs, key artists first, then Every Noise's order, listed in the genre's panel. When all have been heard it adds free releases tagged with the genre, then starts over.
- **Artists** (Songs tab): one list of the genre's artists, each with the song it plays. Key artists come first, marked: the artists who best stand for the genre, up to 20, in 2,736 genres. Then come the other artists the Every Noise data has for the genre (up to 24). Click a row to play that artist. The artist playing opens up to show their other songs (see More by). **Best known / Oldest first** orders the list. Oldest first sorts key artists by the year they started, from Wikidata. **Play one song by each, down the list** plays the list in its order, so in Oldest first it plays the genre's history. About 12,500 of the 35,266 key artist entries have no fitting song in the Every Noise data; those are looked up when played, on Spotify if full songs are on, else as Apple previews, which can't be saved to Spotify. In a sample of 60, Apple had songs for 47; a name shared by two acts can bring up the wrong one.
- **is also in**: the playing artist's other genres.
- **Artist search**: type a name in the search box and pick it to see only that artist's genres and play them. It covers 118,123 artists, matched by name, so two acts with one name are merged. The full artist lists on everynoise.com are longer, but no public copy of them was found.
- 339 genres, such as urbano latino, list only their one example song.
- **A song from any genre** (`X`): any song of any genre, whatever the filters say. **Surprise me** in What plays next keeps doing that, and `N` picks a random genre from the current results instead.
- **More by** (in the playing artist's card in the Artists list): their other songs, listed under their name. **Hide their songs** folds it away. `A` plays the next one, and **More by** in What plays next keeps to them. Songs come from Apple's search and are matched to Spotify by ListenBrainz's public lookup; in a sample, 12 of 14 key artists and 7 of 14 others had several songs on Spotify. The rest are Apple previews. Two acts with one name can be mixed up.
- **Free full releases** (Listen tab): whole albums from small labels that give them away, from the Internet Archive. They play in full without Spotify. A release shows up when its uploader tagged it with exactly the genre's name, so big or very specific names may have none.
- **About it** (Story tab), **Related on Every Noise** and **Its opposite** (Similar tab): facts and links for genres the other datasets cover.
- **Five petals**: a genre's sound. Clockwise from the top: electric, bouncy, energy, dynamic variation, instrumental.
- **Lines on the map** join the selected genre to the ten that sound closest.
- **Family and Region**: click once to include, twice to leave out. Several included picks in one list are OR; everything else combines with AND.
- **Search**: space means AND, `|` means OR, `-word` excludes, `"word"` matches whole words only. **Songs too** also searches artists and tracks.
- **Axes button** (right): pick any score for either axis or the colour. Shift-drag, or the dashed-square button, filters to a rectangle.
- **Show only genres like this**: in a genre's Similar tab.
- **History** (Story tab, for 1,485 genres): its family tree, what it grew out of, what it is a kind of, what it led to, its own styles and fusions, each a link to that genre. 2,195 genres have start years for at least three key artists, so their Artists list can be ordered oldest first. Names in a dashed outline have no genre here.
- **Timeline** (third view button): the 993 dated genres among the results, one row per family, placed by when they began. Earlier centuries are squeezed together. Select a genre to draw lines to what it grew out of and led to.
- **Where they began** (fourth view button): a world map shaded by how many genres among the results began in each country (829 genres have one). Scroll or pinch to zoom, drag to move, or use the + and − buttons, so small countries can be picked; click a country for its genres. Russia's far east and Fiji, which cross the 180° line, are drawn at the map's left edge. Both views follow the filters and modes.
- **List**: the same results as a sortable table. **Download these results** in Settings saves them as CSV.
- Filters are kept in the address bar, so a link reproduces the view.
- Keys: `Space` play or pause, `J` next song in this genre, `X` random song, `R` stop after this one, or go on, `N` random genre from the results, `P` previous, `S` save to Spotify, left and right arrows 10 seconds back or on, `,` and `.` a song back or on in an album, `/` search, `F` filters, `W` Weird, `U` Underground, `G` World, `?` the list of keys, `Esc` close.

## Weird mode

For finding what fits nowhere. Instead of choosing what a genre *is*, it ranks genres by how badly they fit in, and you choose what to keep out.
The map becomes a target: normal in the middle, weird at the rim. The angle shows the sound, and the dashed ring is the cut-off.

| Measure | Meaning |
|---|---|
| Sounds like nothing else | Far from its 8 nearest neighbours in the five sound scores |
| Far from the hits | Far from anything the 300 most popular genres sound like |
| Shouldn't work | A combination of scores that rarely goes together |
| Black sheep | Unlike the rest of its own family (n/a without a family tag) |
| Unnameable | Even the most common word in its name is rare |
| Obscure | Low in the popularity order |

- **Dig** plays a random find you have not played yet. **Go weirder** steps to the nearest-sounding genre that is weirder.
- **Not this** hides a genre and the 100 that sound closest to it.
- Pop, children's music, the most popular half, anything close to the hits, traditional and classical music, spa and stock sound, and spoken word are kept out by default. Each can be let back in.
- The measures are calculated by `weird-metrics.js`. The keep-out lists are word matches at the top of the weird mode block in `app.js`.

## Underground mode

For music not made to sell. The bars at the top of the panel show how many genres each step leaves.

1. **Take out**: ten groups of words, such as pop, virality, commercial dance, chart rap, music with a job, and worship. Open one to read its words, switch it off, or add your own. Traditional, folk and classical is one of them.
2. **Skip the most popular**: the top 1,500 by default.
3. **Let in because**: its name says so (eight groups, such as experimental, improvised, noise, DIY), it sounds like those (at least 10 of its 40 closest are named that way; about 3 is usual), or it is a local scene (off by default).
4. **Balance**: at most 40 from any one family, so metal cannot fill the list.

The score is the plain average of three numbers from 0 to 100: its name, the company it keeps, and how few know it. A name that is experimental, improvised, noise or sound art survives the take-out words, except pop, stock and spoken.
**Go deeper** steps to the closest-sounding result that is less popular. Selecting any genre says why it is in or out.

All of it is guesswork from names, order and sound. Nothing in the data says why anyone made their music. The word lists are at the top of `underground.js`.

## World mode

Music that belongs to a place. Pick a **kind** (traditional and folk, sacred, classical and court, one instrument, local popular and dance, fusions) and a **place** (13 parts of the world with 90 regions, plus one for no single place; none picked means everywhere).
Local versions of global styles, such as Turkish trap or Indonesian metal, are off by default, and so are the 1,000 most popular genres.
**Travel on** steps to the closest sound from another place. `world.js` holds the word lists and the place names. Kind and place are guessed from names, plus the country of origin on Wikidata, so some are wrong or missing.

## RYM mode

Only RYM browses archived RateYourMusic charts and genre pages from the Wayback Machine. The archive (data/rym.js) is published with RateYourMusic's permission; `node scripts/build_rym.js` makes the website's copy of it: an index of the genres (`data/rym-index.js`), which also says which Every Noise genre each one is or is closest to, read once the page is up, and the albums and history in `data/rym/`, read when a genre is opened. Run it after any change to `data/rym.js`. The phone app has the whole archive. A copy without the archive hides all of it. Its genres are also drawn on the map, each by the Every Noise genre most like it. It is laid out like the other modes: its choices (which genres, and their order) in Filters, its genres where the map would be, a genre's albums in the right-hand panel (on the phone, the Explore list and a genre's page), and the search box searches its genres and their descriptions. **Y** switches to it and back. An album that is playing keeps playing when you switch to Every Noise to look around: the bar keeps showing it (click its name to go back to its genre) until you play a song there. The browser shows archived data only, with the capture date, and never pretends to be live RYM. Rows play through an exact Spotify album or YouTube video when the archive has one, and otherwise open the release on RYM. Gaps that were checked against Spotify, iTunes or MusicBrainz are labeled **Curated**, use an exact RYM release link when the seed URL matched, otherwise a RYM search link, and carry no RYM rank or rating. When Spotify is linked, rows without a stored link offer an exact on-demand album search. The archived pages come from the Internet Archive's Wayback Machine; RateYourMusic content remains RYM's and is shared here with its developers' permission. Gaps in the archive are filled from open sources and always labelled "Not from RYM" with where each piece came from: Spotify, Deezer and YouTube links, years and full artist credits matched by an album's exact RYM release ID on Wikidata, or by exact artist and title on MusicBrainz, Deezer and YouTube; genres with fewer than 10 albums get albums that Wikidata files under the genre with the same RYM genre ID ("Added from Wikidata"), and genres still empty get the most played album of Every Noise's key artists for the genre of the same name. Deezer albums play in Deezer's player (whole tracks when logged in to Deezer, else previews). RYM's own ratings are never filled in. **Fetch from RYM**: a genre with no albums or no description gets a button that opens its live RYM page for you and adds the description and albums it shows (the genre's top albums, else its first 40 releases), labelled "From RYM" with the date. RYM puts automated visits through a Cloudflare check, so you pass it yourself if it asks. In the phone app the page opens on screen and closes by itself once the genre shows. On the website in Chrome, the **RYM helper** extension makes it automatic: load `extension/rym-helper` once (chrome://extensions, Developer mode, Load unpacked), and Fetch from RYM opens the genre in the next tab, waits while you pass the check, brings the albums back and closes the tab. It never answers the check itself; if the check stays up after you pass it, the helper scrolls the RYM tab up and down now and then (making a little room when the check page fits the window) and reloads it once or twice after pauses of varied length, as a person would. Without the helper it opens in a new tab: press the **Send to Every Noise** bookmark there (drag it once from RYM mode's Filters to your bookmarks bar) and the page goes back to the Every Noise tab, which closes the RYM tab; if that tab can't be reached, the bookmark copies the page and **Paste from RYM** takes it. What is fetched stays on that device and goes to the other through sync. With the helper (1.11), **Update N genres from RYM** in RYM's Filters goes through every genre, fewest albums first: its chart first (the top 40, with RYM's ranks, ratings and media links, merged into the album list: "updated" for albums the archive had, "new" for the rest), then, with **Charts only** turned off, its genre page (description, history and hierarchy, shown in About; one that doesn't come back in a minute is left for a later run). Charts only is on unless turned off. One page every 30 seconds to 2 minutes (your choice, 45 seconds unless changed), with a 10-minute break every 40 pages; when RYM stops answering or says it's busy it waits 5, 15, 30, then 60 minutes, then stops. A page with no genre on it is taken as RYM's check: the RYM tab comes forward and the run waits until you pass it. Each genre is saved as soon as it is read, and genres read in the last 30 days are skipped, so **Resume** goes on where a stopped or closed run left off. What runs read is kept in the browser's database (not synced; too big) and goes into **Download them**. To add it to the shared pack, press **Download them** in RYM mode's Filters and run `python scripts/merge_rym_added.py rym-added.json`, then `node scripts/build_rym.js` and `scripts/build_phone.py`. The Android app uses the same pack and browser; `scripts/build_phone.py` copies it into the app, and Spotify albums open in Spotify rather than the phone's narrow embed.

With the RYM helper installed (`extension/rym-helper`), opening a genre that was never read from live RYM checks it for updates by itself and then plays its top album. The RYM tab stays in the background unless RYM's check needs you. Genres the music moves on to by itself, or that the dice picks, are left alone. **Settings** has a switch for it.

## Moving on by itself

In Weird, Underground and World, What plays next changes to **Go weirder**, **Go deeper** or **Travel**, which take one step after 3 songs in a genre. Drift to similar genres does the same towards the closest sound you haven't heard. When there is no further step it starts again from a random result. The number of songs is in the What plays next menu, and picking another way there always wins.

## Spotify: saving and full songs

There are two ways. Both are under **Settings** at the top right, and the browser remembers both.

### Use Spotify here: for anyone, no setup

Choose **Use Spotify here**. Songs then play in Spotify's own player, which appears in the bar while it plays; its + saves the song to your library. It uses the Spotify login your browser already has, which Spotify keeps in its own cookie. This page never sees it.

- Whole songs need you to be logged in to Spotify in that browser. Signed out, in phone browsers, or where third-party cookies are blocked (often Safari, Firefox and Brave), Spotify gives 30-second previews.
- Spotify's [widget terms](https://developer.spotify.com/documentation/embeds/terms) require its player to be shown whole and unaltered, so it can't be restyled or hidden while it plays. Volume is set on your device.
- `embed.js` loads `open.spotify.com/embed/iframe-api/v1` only after you switch this on. `privacy.html` says what that involves.

### Link your account: this page's own player

Spotify lets an app that isn't run by a large company have 5 users, so each person registers a free app of their own, or shares a friend's. The app owner needs Premium.

1. Open the live site, or run `Start Every Noise.bat`, so the page is at `http://127.0.0.1:8765/`. Spotify refuses `localhost` and opened files.
2. In the [Spotify dashboard](https://developer.spotify.com/dashboard/create) create an app, tick Web API and Web Playback SDK, and add the Redirect URI `https://acosmiccake.github.io/every-noise-explorer/` or `http://127.0.0.1:8765/` exactly, or both.
3. Open **Settings** at the top right, then **Link your account to this page**, paste the Client ID (not the secret) and sign in on Spotify's page.
4. Use the heart in the player, or press `S`. It saves the song shown.

**Inviting friends:** once linked, **Copy invite link** gives an address that carries your Client ID (it isn't secret). Add each friend's Spotify email under User Management in your dashboard first. They sign in with their own account and skip the setup.

**Full songs** need Premium and extra permissions. If you linked before this existed, open **Settings** at the top right and choose **Allow full songs**. Songs then play in this page through Spotify's own player, which loads from `sdk.scdn.co`. Anything Spotify refuses falls back to its 30-second preview. After a genre's listed songs run out, it looks up other songs by the same artists. The moving waveform only works with previews.

Saving asks to read and change your saved library. Full songs also ask to play music and for your account type and email; Spotify's player requires those two, and nothing here reads them. The sign-in is kept in this browser's local storage; Unlink deletes it.
Spotify ends links after 6 months, then you link again. Up to 5 people can use your app, each added under User Management.

## Whole songs from YouTube

When Spotify can't play a whole song here (not set up, only giving previews because you aren't logged in, or the song isn't on Spotify), the page can play it from YouTube instead, in YouTube's own embedded player. The order is: Spotify, then YouTube, then the 30-second preview. Free releases from the Internet Archive always play whole as they are.

**Songs found ahead play whole without a key.** About 9,000 songs that aren't on Spotify play as Apple's 30-second previews. For these, `scripts/fetch_full.py` found the whole song on YouTube ahead of time: from the artist's "Topic" or own channel, or an upload naming the artist that is on a label's channel or says it is the official one; with every word of the title, no live, cover, remix or other stand-in version, and a length within 6 % (at least 8 seconds) of the length Apple gives. `scripts/audit_full.py` then asks YouTube who uploaded each video and leaves out any that isn't from such a channel (a fan's copy, a TV station, a school band playing the song). Such a song plays whole in YouTube's player for everyone; **Play the preview instead** goes back to Apple's preview, which also plays if the video won't. Whole songs from Apple itself would need Apple Music: a paid Apple developer account to give the page a key, and a subscription for each listener.

For other songs, finding the video needs a YouTube Data API key, which is free:

1. In [Google Cloud](https://console.cloud.google.com/projectcreate), make a project.
2. Turn on the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) for it.
3. Under [Credentials](https://console.cloud.google.com/apis/credentials), make an API key. Restrict it to websites, and add the page's address, such as `https://acosmiccake.github.io/*` or `http://127.0.0.1:8765/*`.
4. Open **Settings** at the top right and paste the key under **Whole songs from YouTube**.

- The key stays in this browser and is sent only to Google's YouTube API. Each video found is remembered there, so a song is looked up once.
- A key allows about 100 new songs a day (each search costs 100 of YouTube's 10,000 daily units). After that, songs found before still play whole, and new ones play the preview until midnight, Pacific time.
- The page picks the best of YouTube's first five answers: the right title and artist, the artist's or label's own upload first, and no live versions, covers, lyric videos or remixes unless the song is one. If none fits, it plays the preview.
- YouTube's rules ask that its player is seen while it plays, at least 200 by 200 pixels, so it shows in a window above the player bar. **Play the preview instead** under it goes back to the preview. Nothing is downloaded.
- If Spotify's own player only gives previews (you aren't logged in to Spotify in this browser), the page notices and uses YouTube first for the rest of the visit.
- With sync on, the videos found on one device go to the others, so no song is searched for twice.

**Finding Spotify songs ahead.** `python scripts/fetch_full.py --spotify` does for the first 4 songs of every genre (about 21,000, most popular genres first) what it does for Apple's: it finds the song on the artist's YouTube "Topic" channel or their own channel, without a key. It searches about once a second and can stop and pick up again, so the whole run takes most of a day. Then run `python scripts/audit_full.py`, `python scripts/build_songs.py` and `python scripts/build_phone.py`. Those songs then play whole from YouTube for anyone without Spotify, or whose Spotify only gives previews, with no key and no wait for a search.

**Checks.** `node tests/playback.test.js` plays songs in a real browser with Spotify, YouTube and the previews faked (it needs `npm i playwright` and Python). `python scripts/build_phone.py && node tests/phone.test.js` does the same for the phone app's page, with Android's player faked. GitHub runs both on every pull request. `python3 tests/player/run.py` runs the phone's own player (`PlayerService.java`) at random against a make-believe Android (it needs a JDK).

## Google sign-in

The sign-in and the records behind it are a free Firebase project, named at the top of `sync.js` (`FB`; those values are public by design). To set up one for a copy of your own:

1. Make a project in the [Firebase console](https://console.firebase.google.com/). Under Authentication, turn on Google, and add the site's address under Settings, Authorized domains.
2. Make a Realtime Database, and paste `firebase/database.rules.json` under Rules. Each person can read and write only their own record, and a write that doesn't follow the newest version is refused, so two devices can't overwrite each other.
3. Add a web app, and put its values in `FB`, and the database's address in the `connect-src` line of `index.html`.
4. For the phone app, add an Android app `com.everynoise.jelly` with the SHA-1 of the key it is signed with, and put the web client ID (Authentication, Google) in `FB.web`.

## Other kinds of sound (realms)

The globe button at the top left switches from music to other kinds of sound. Each realm has its own map, search, favorites and player. Sound always streams from its source: nothing is copied here. Every recording shows who made it, its license and a link to where it came from. Only recordings under the licenses in `data/realms/licenses.js` play in the page (public domain, CC0, CC BY, BY-SA, BY-NC, BY-NC-SA, BY-ND, BY-NC-ND and official embeds); the rest open at their source. Where the license allows it, **Download** on the player fetches the source's own file; keep the credit and license with it. There is no download for embeds (YouTube, Bandcamp, SoundCloud, Macaulay) or radio.

**More like this at …** (on the player and at the top of a node's panel) links to where there are more recordings of the same thing, built only from the data's own fields, never from titles: for an animal, the source the sound came from (xeno-canto searched by its own English name, or iNaturalist's observations with sounds for the scientific name), plus xeno-canto whenever it has the species (through GBIF's copy of xeno-canto when xeno-canto gives no name); NOAA's whales, seals and fish link to their GBIF species page, since few free recordings of them exist anywhere. For a language: its Wikitongues page, its Lingua Libre category on Commons (from the code in the file's name) or its Tatoeba audio page, matching the recording's source; an IPA sound links to its Wikipedia article and a way of using the voice to its Commons category. Every pattern was checked against real pages; iNaturalist and GBIF sit behind a bot check for scripts, so theirs were checked through their public APIs (the same search fields).

**Quality**: an animal recording shows how good it is where its source says: xeno-canto's grade (A best, E worst; the map keeps only A and B, fetched ones can be lower) and iNaturalist's research grade (the only iNaturalist sounds GBIF carries).

**Fetch more sounds** (at the bottom of a species', language's or voice's panel) adds a few more recordings without leaving the page, five at a time: for an animal from GBIF's index of recordings for its species key (xeno-canto first when its sounds come from there, then iNaturalist and the rest), for a language from its Lingua Libre category on Commons, for a way of using the voice from its Commons category. Only licenses that play here are kept, they show as "Just fetched", and nothing is stored: a reload forgets them. Fetched Lingua Libre words skip common English slurs and swearing, since Lingua Libre records whole dictionaries. For this the page may call two more open APIs (`api.gbif.org` and `commons.wikimedia.org`, added to the page's `connect-src`).

The realm code (`realms.js`, `realms.css`) and data (`data/realms/<realm>/`) load only when a realm is opened, so the music map's first load is unchanged. Each realm has a fetch script into `work/realms/<realm>/` (resumable, it never fetches anything twice), a build into `data/realms/<realm>/`, and hand fixes in `scripts/realms/hand_picked.json`. Before publishing, `python scripts/realms/check.py <realm>` tests that items still play and reports dead items, bad licenses, junk titles and empty nodes (`--all` tests every item). Progress and counts: `docs/sound-explorer-status.md`.

### Animals

The tree of life (class, order, family, species), drawn as nested circles. Up to 3 recordings per species, a song and a call first where there are both.

A species' panel shows what it looks like and where it lives, beside its sounds:
- a photo from [iNaturalist](https://www.inaturalist.org/) (only photos under a Creative Commons license or CC0, credited as iNaturalist gives it) and the first lines of its Wikipedia article, both from iNaturalist's open API (`api.inaturalist.org`, added to the page's `connect-src`);
- a world map from [GBIF](https://www.gbif.org/): every place the species has been recorded or seen, in orange, with a pin where the recording playing was made (each recording keeps its place to a tenth of a degree, about 10 km).

Built 2026-12-06: **15,268 species and 39,688 recordings**: 10,096 birds, 2,574 insects, 1,518 amphibians, 822 mammals, 134 reptiles, 41 ray-finned fish and 83 others (spiders, crabs, snails, squid, sharks, jellyfish). The map is 1.4 MB and its sounds 8 MB in 44 parts, loaded only when Animals is opened, and the parts only as they are needed. Sounds filed on iNaturalist under a plant, fungus or lichen are left out: they record the place, not the thing.

| Source | What | License |
|---|---|---|
| [xeno-canto](https://xeno-canto.org/) | Birds, grasshoppers and crickets, frogs, bats and land mammals. Grade A and B recordings only, 5 seconds to 10 minutes. Read through [GBIF](https://www.gbif.org/)'s copy of xeno-canto's datasets (no key needed); the sound streams from xeno-canto. | Each recording's own Creative Commons license, as the recordist chose it (mostly BY-NC-SA, some BY-NC-ND) |
| [iNaturalist](https://www.inaturalist.org/) | Research-grade observations with sound, for species xeno-canto has no grade A/B recording of: insects, frogs, mammals, reptiles and more. Read through GBIF's copy; the sound streams from iNaturalist. | Each sound's own license (CC0, BY, BY-NC and others); credit "(c) name" as iNaturalist asks |
| [NOAA Fisheries](https://www.fisheries.noaa.gov/national/science-data/sounds-ocean-mammals) | Whales, dolphins, seals and fish. Clips that NOAA sped up or slowed down to bring them into hearing range are marked **Converted**. | US government work, public domain |
| [Spotify](https://open.spotify.com/) | Albums by recordists picked by hand (`animals_spotify` in `scripts/realms/hand_picked.json`): Roger Payne's humpback whale songs, Chris Watson, Jean C. Roché. A track goes to the species its credits or title name. 27 tracks. Only Spotify's own 30-second preview plays here; the row links to the whole track. Fetched by `scripts/realms/fetch_spotify_nature.py` from Spotify's public embed pages | Spotify's preview, linked |
| GBIF backbone taxonomy | Class, order, family and species, and English names where the recordists give none (the name most of GBIF's checklists use) | CC BY 4.0 |

Fetch: `python scripts/realms/fetch_animals.py` (several hours at one request a second; run it again to carry on). Build: `python scripts/realms/build_animals.py`.

### Languages and voices

A world map of the spoken languages that have a recording, placed by Glottolog's coordinates and coloured by family, over the land (`data/realms/land.js`, Natural Earth). Every other known language is a faint dot behind them, so the map also shows where nothing has been found yet. Sign languages are left out: this realm is the sound of speech. Below the map is a row of voice techniques. The sounds of speech (the IPA chart: consonants, vowels and clicks) are off the map, under their own **Sounds of speech (IPA)** button, so the dice only picks languages. Each language has up to 4 recordings: one or two people speaking it (Wikitongues, Sounds of Language), a story or conversation from the UCLA archive, a sentence or two read aloud, and single words only for a language with no sentence at all.

Built 2026-12-06: **833 languages in 74 families, 1,523 recordings**:
- 608 languages with a person speaking, a story or a sentence, and 225 with only single words or a word list;
- 100 IPA sounds;
- 43 recordings of 9 voice techniques: throat singing, yodelling, kulning, whistled speech, beatboxing, lullabies, ululation, cantu a tenore and speech synthesis.

234 of the 313 languages with a million speakers or more have a recording; the rest are listed in `work/review/languages_missing.md`. The map is 132 KB and its recordings 355 KB in 8 parts, loaded only when the realm is opened.

| Source | What | License |
|---|---|---|
| [Wikitongues](https://wikitongues.org/) | A person speaking their language, from Wikitongues' own list of videos. Most play from Wikimedia Commons. Videos Wikitongues keeps under its own copyright (about a fifth) play in YouTube's player, and only if YouTube allows them to be embedded. | Each video's own license (mostly CC BY-SA 4.0 or BY-NC 4.0); YouTube embeds for the rest |
| [Sounds of Language](https://www.youtube.com/@soundsoflanguage8453) | A speaker reading a short text in their language, one video each, from the channel's public uploads list (86 videos on 85 languages; phase `sol`). The language comes from the video's title, matched to its ISO 639-3 code by hand in `fetch_languages.py`. | YouTube embeds, in YouTube's own player; nothing is downloaded |
| [UCLA Phonetics Lab Archive](https://archive.phonetics.ucla.edu/) | Field recordings of over 300 languages (phase `ucla`, from its language index and each language's page): stories and conversations first, a word list only for a language with nothing longer. The site's own audio links return Git LFS pointers, so the files play from the site's GitHub repository (`media.githubusercontent.com`). It is where most Sounds of Language videos come from; the channel's others are from the Rosetta Project (Alan Lomax's recordings on the Internet Archive, which carry no license, so only the channel's videos of them are here) and ELAR (which needs an account to listen). | CC BY-NC 2.0 |
| [Tatoeba](https://tatoeba.org/) | A sentence read aloud, with its text. Tatoeba has audio in only about 40 languages. | Each recording's own license (BY-NC, BY, BY-NC-ND and others) |
| [Lingua Libre](https://lingualibre.org/) | Sentences and phrases (three words or more) read aloud, and single words where a language has nothing longer, on Wikimedia Commons. The language comes from Lingua Libre's own category code, never from a title. | CC0, CC BY-SA 4.0 or CC BY 4.0, as each speaker chose |
| Wikimedia Commons | Three kinds of recording:<br>- "&lt;Language&gt; pronunciation" words, for big languages the sources above miss;<br>- the IPA chart recordings;<br>- the voice techniques, from their Commons categories.<br><br>Where a file's page names no author, the credit goes to whoever first uploaded it. | Each file's own license |
| [Glottolog](https://glottolog.org/) 5.4 | Languages, families, ISO codes and coordinates | CC BY 4.0 |
| Wikidata (through QLever) | Number of speakers and English names, to pick which languages to look up | CC0 |

Fetch: `python scripts/realms/fetch_languages.py`.
- Phases: glottolog, speakers, wikitongues, lingualibre, tatoeba, ipa, voices, pron, phrases, sol, ucla. Name some to run only those.
- Run it again to carry on where it stopped.
- Commons answers an unidentified client slowly, so a full fetch takes a few hours.

Build: `python scripts/realms/build_languages.py`. Hand drops (off-topic voice clips, videos that can't be embedded) are under `"languages"` in `scripts/realms/hand_picked.json`.

### Earth

A world map of where the sounds of the Earth were recorded: **1,293 recordings from 1,091 places in 103 countries** (1,260 recorded, 33 converted), built 2026-12-06. Every dot is a place, and each recording says what it is, where and in what conditions, as far as the recording itself says:
- how strong: light (drizzle, gentle) or heavy (a downpour, a cloudburst, a monsoon);
- on what: a metal or plastic roof, a tent, an umbrella, a window, leaves, puddles, a gutter, under a bridge;
- the setting: rainforest, forest, desert, grassland, mountains, coast, a town, a garden, fields, a lake, a cave, an island, a wetland, ice; and the tropics or the Arctic, from where it is;
- when: the time of day, the month and year, and the season (outside the tropics, by hemisphere);
- the height above the sea, from 800 m up.

These come from the recording's own title and notes (in English and the main languages of the map), its place and its date; nothing is guessed. Each phenomenon (rain, hail, waterfalls, rivers, waves, wind, thunder, storms, glaciers, singing ice, volcanoes, geysers, the deep ocean, natural radio...) is a family on the map: **All kinds of sound** lists them; pick one and the rest fade, and its panel lists all its recordings, one country after another. Recordings whose source doesn't say where they were made are under **Place not given**, off the map.

**Filters**: the **Filters** button over the map opens a panel of every facet the recordings have, each with how many places would match:
- kind of sound, continent, setting (rainforest, desert, coast...), how strong (light or heavy), what it falls on (a roof, a tent, leaves...), time of day, season, zone (the tropics, the Arctic), recorded or converted, and source;
- within a group any chosen value will do (rain or hail), across groups all must hold (rain, in South America, at night);
- the map fades every dot that doesn't match, and the lists, **Next**, `N` and **What plays next** keep to what does;
- the choice is kept in the address (`#realm=earth&f=snd:Rain|cont:South America`), so it can be bookmarked or shared.

The facets come from the same words as the conditions line; each recording carries them (`f` in its extra), and each place the set of its recordings' (the node's 12th field).

Each phenomenon has up to 100 recordings on the map, spread over as many countries as there are, at most 4 from one recordist and 3 in one dot. Every one is marked:
- **Recorded**: a microphone or hydrophone where it happened.
- **Converted**: waves the ear can't hear, made audible: lightning's and the aurora's radio waves (VLF) heard through a receiver, and seismograph records sped up.

Where from:
- [radio aporee](https://aporee.org/maps/) (through the Internet Archive): field recordings pinned to the map where they were made, with the place and time. Looked up by each phenomenon's word in many languages (rain, lluvia, chuva, pluie, Regen, deszcz, hujan...).
- Wikimedia Commons: its sound categories (rain, waterfalls, rivers, thunder) and audio files with the phenomenon in their title; placed where the file's page gives coordinates.
- NOAA Fisheries: public-domain clips recorded under water (rain, a thunderstorm, an earthquake, ice calving, singing ice, the quiet ocean); NOAA doesn't say where.
- Yellowstone's sound library from the National Park Service, and Stephen McGreevy's natural radio recordings.
- [Freesound](https://freesound.org/): sounds its members recorded, CC0, CC BY or CC BY-NC only, through its API (phase `freesound`; the key is in the git-ignored `work/keys.json` and goes in a request header). Geotagged ones are placed where they were pinned. Freesound holds a lot of sound design, so anything its own tags call synthesized, processed, layered, a loop, an effect or for games is left out. It plays Freesound's MP3 preview.

Strict about fakes, in `build_earth.py`:
- Out: relaxation and sleep tracks, hours-long loops, "white noise", music (and MIDI), speech and readings, news, performances, sound effects and simulations.
- Out: anything mostly about traffic, people or animals, and anything whose phenomenon word is only in the place name.
- Lengths from 4 seconds to 25 minutes.
- Hand drops are under `"earth"` in `scripts/realms/hand_picked.json`.

Space (Mars, the planets, sonified stars) was taken out on 2026-12-06; it is in the git history before that.

Fetch: `python scripts/realms/fetch_earth.py` (phases: commons, noaa, ia, field, places, coords, freesound; resumable). Build: `python scripts/realms/build_earth.py`; the land under the map: `python scripts/realms/build_land.py`. Check: `python scripts/realms/check.py earth`; listening list: `work/review/earth_listen.md`.

### Radio

A world map of live radio stations from every country [Radio Browser](https://www.radio-browser.info/) lists, the open, community-kept list of internet radio: **2,441 stations in 215 countries**, built 2026-12-06. Each dot is a station; it plays live from the station's own server, in the page's player (shown as **Live**, with no seeking and no download).

- **Which stations**: those that answered Radio Browser's last check, stream over https (the page is https, so a plain-http stream would be blocked) and not as HLS; most listened first, more for countries with more stations (3 to 30 each). 1,197 were left out for http, 320 for HLS.
- **Where**: where Radio Browser places the station; one without a place of its own sits round the middle of its country's other stations (its notes say so). Stations whose country isn't on the map are under **Place not given**.
- **Kinds of station**, from the station's own tags: sport, news and talk, religious, classical, jazz and blues, rock and metal, electronic and dance, hip hop and R&B, Latin, country and folk, oldies, pop and hits, and "general or untagged" (about 940 stations whose tags only give a place or a language).
- **Filters** (as on Earth): kind of station, continent, country, language, tags, and whether the dot is the station's own place.
- Nothing is sent to Radio Browser while listening; its list is read once, by the fetch.

Fetch: `python scripts/realms/fetch_radio.py` (the countries, then up to 80 stations per country). Build: `python scripts/realms/build_radio.py` (into `data/realms/places/`; the realm's key stays `places`).

### Instruments

Instruments from all over the world with a recording that plays here: **778 instruments, 2,280 recordings** (401 from Wikimedia Commons, 511 from Freesound, 1,368 YouTube videos), built 2026-12-07, laid out as nested circles by their [Hornbostel–Sachs](https://en.wikipedia.org/wiki/Hornbostel%E2%80%93Sachs) family (idiophones, membranophones, chordophones, aerophones, electrophones) and group (struck idiophones, zithers, lutes, flutes, reeds, brass...).

Picking an instrument shows, above its sounds:
- **a photo** from Wikimedia Commons (Wikidata's image of it), credited with its author and license, linking to its Commons page; 144 have one;
- **where it comes from**: Wikidata's country of origin, else what the first sentence of its Wikipedia article says ("The koto is a Japanese plucked half-tube zither", "a box-lyre from Ethiopia"), marked as the article's; 60 have one. Hand fixes go in `hand_picked.json` (`instruments.origin`);
- **when it was first made**, where Wikidata dates it (only 10 do), its family and group, and its Hornbostel–Sachs number;
- **About it**: the opening of its English Wikipedia article, and **History**: its article's History (or Origins) section, for 329; the words are credited to Wikipedia (CC BY-SA 4.0), the facts to Wikidata.

The recordings are Wikimedia Commons audio files (any license that plays here), found four ways: Wikidata's own recording of the instrument (P51); Commons' "Sounds of musical instruments" tree; each instrument's Commons category and its "Sounds of" / "Audio files of" categories, searched many at a time; and files whose Commons description says they depict the instrument. A name is matched to an instrument by its Commons category first, then its Wikipedia title, its name and its other names, so "flute" (another name of 99 instruments) means the flute. Pronunciations of the word, interviews, talks, readings, MIDI files and a few series that aren't the instrument (`instruments.drop` and `drop_titles` in `hand_picked.json`) are left out; up to 8 a instrument, short demonstrations first, at most 4 from one recordist. Whole classes ("string instrument") and items with no English name are left out. Before publishing, every file was checked to exist on Commons and to be audio (all 401 are).

Then, for instruments Commons has little or nothing of: up to 3 [Freesound](https://freesound.org/) recordings (CC0, CC BY or CC BY-NC, played from Freesound's own preview files) whose title or tags name the instrument and say it is being played (no loops, sound effects, synth patches or reversed sounds), at most 2 from one member; and up to 2 YouTube videos whose title names it (no lessons, reviews, unboxings, covers, compilations or trailers; 15 seconds to 10 minutes), a museum's, university's or maker's channel first, played in YouTube's own player and only where YouTube allows embedding (1,911 of the 1,937 videos looked at). A sound found under two names goes to the longer name ("tin whistle" over "whistle").

**Filters** (on the left, as on Earth): family, group, the continent and country it comes from, and when it was first made.

Fetch: `python scripts/realms/fetch_instruments.py` (phases wikidata, countries, commons, wdcats, depicts, files, images, wiki, history, freesound, youtube, embeddable; Freesound needs a key in `work/keys.json`). Build: `python scripts/realms/build_instruments.py`; run the `history` phase after a first build (it reads the articles the build lists), then build again.

## Data

| Field | Where it comes from |
|---|---|
| `electric`, `bouncy` | Vertical and horizontal position on the original map, rescaled to 0 to 100. The site calls the calibration fuzzy, and positions were nudged for readability. |
| `energy`, `dynamics`, `instrumental` | Red, green and blue of the genre's colour, rescaled to 0 to 100. The meaning is from [glenn mcdonald's 2014 post](https://furia.com/log/419); it may have changed later. |
| `popularity`, `rank` | Order of genres on the page, which follows label size. Half of all genres share the smallest size, so order among them may not be meaningful. |
| `artist`, `track`, `preview` | The example track on the original map. |
| `data/songs/` | 159,311 entries in all 6,291 genres: the key artists, then the top artists on each genre's Every Noise page, with one song each. Key artists with no Every Noise song get one from Apple (see Apple previews below); the rest, about 9,000 while `fetch_apple.py` is still running, have their song looked up when played. From [HoangTran0410/everynoise](https://github.com/HoangTran0410/everynoise), a third-party copy with no licence. Split by `scripts/build_songs.py`. |
| `data/artists.js` | 118,709 artists and the genres they are in, for the artist search. Built by `scripts/build_songs.py` from the same lists |
| `data/key_artists.json` | **Ranked here**, by `scripts/build_artists.py`, from Wikidata (style, home place, job), Wikipedia (the genre's article and its categories of musicians, through PetScan), MusicBrainz tags (CC BY-NC-SA, for 560 genres) and the Every Noise lists. For names like "danish jazz" it takes artists from that place listed under that style. Every genre's list was then checked by hand (see `scripts/hand_picked.json`). |
| `scripts/hand_picked.json` | **Claude's own picks**, from a hand review of all 6,291 genres' key artists and songs: 3,108 artists added to 1,162 genres (defining acts that were missing, and a first list for genres that had none, starting from the genre's example artist), 3,554 names dropped from 1,230 genres (band members and session players in place of the band, composers in genres of players or ensembles, producers, pop acts and other scenes that share a name), 151 song choices where an artist's first song did not represent the genre, and 106 genres that keep only Every Noise's own artists because the other datasets mean another style by the name. The notes it was made from are in `work/review/notes.txt`, one line per genre (`genre: -Drop; +Add; Artist=Song`), folded in by `work/review/apply.py`. Edit it, then run `python scripts/build_artists.py work work/genre_artists.json` and `python scripts/build_songs.py work work/genre_artists.json`. The `work` folder holds everything fetched, so nothing is downloaded again; it is not in the repository (74 MB), and neither is `data/raw`, the saved copy of the original page that `build_data.py` reads. |
| `android/` | The phone app (Android Studio project). Its own page is in `app/src/main/assets`; the data there is copied from `data/` by `python scripts/build_phone.py`, so it is not in the repository: run that before building. Its **Sounds** tab (`sounds.js`) has the realms as lists (pick a realm, go down its tree or search it, a dice button, Keep playing goes on to a neighbour); their data is not in the app but loads from the website when the tab opens, and the sounds play on the phone's own player, which the songs and the sounds take turns with. |
| Apple previews | Looked up live in Apple's public search when a row has no song; only the artist's name is sent. `scripts/fetch_apple.py` asks the same search ahead of time for the key artists with no song of their own in a genre (about 14,000, at Apple's pace of 20 a minute), and `build_songs.py` stores one of their songs in the row, but only when Apple files the act under a style that fits the genre; the ones it doesn't are listed in `work/apple_unfit.tsv` for a look by hand. An act whose one Every Noise song is borrowed by several genres gets another of their songs there. Karaoke, sped-up and other stand-in versions are left out of genres that are not about them. |
| YouTube videos | Where neither Spotify nor Apple has a song that stands for an act in a genre, the row holds a YouTube video, which plays without a key. Some are chosen by hand (the `youtube` section of `scripts/hand_picked.json`). The rest come from `scripts/fetch_youtube.py`, for key artists with no song anywhere else: it searches YouTube for the artist and the genre and keeps a video only from the artist's own channel (their "Topic" channel or official one), passing over live versions, remixes, interviews and TV clips. `scripts/check_youtube.py` then asks MusicBrainz whether another act shares the name; if so, a video stays only when its song is found under the act the genre means, identified by the MusicBrainz id Wikidata gives, or by country and tags. Dropped videos are listed in `work/review/youtube_dropped.tsv`. |
| `data/extra.js` | Description, start, place, parent styles and Wikipedia page from [Wikidata](https://www.wikidata.org/) (CC0), for the 1,790 genres whose name matches exactly one music genre there. Related and opposite genres for 3,561 genres are Every Noise's own lists as of 2020, from [sofielange98](https://github.com/sofielange98/every-noise-network-analysis) (no licence). Built by `scripts/build_extra.py`. |
| `data/history.js` | Family trees and where and when each genre began, from the fact boxes ("Infobox music genre") of [Wikipedia](https://en.wikipedia.org/)'s articles (CC BY-SA), and what each genre is a kind of, what influenced it and its country of origin from Wikidata (CC0). Key artists' start years are Wikidata's founding or career-start dates. Fetched by `scripts/fetch_history.py`, built by `scripts/build_history.py`. Fact boxes are often loose: a link only counts as "a kind of" when the parent is better known, and redirects to a broader page are not followed. |
| `data/worldmap.js` | Country outlines from [Natural Earth](https://www.naturalearthdata.com/) (public domain), via [world-atlas](https://github.com/topojson/world-atlas) 110m (ISC), drawn in the Natural Earth projection by `scripts/build_history.py`. |
| Free releases | Looked up live in the [Internet Archive's netlabels collection](https://archive.org/details/netlabels), about 80,000 releases. Only the genre's name is sent. Licences are shown where given. |
| `families`, `regions` | **Not source data.** Guessed from words in the name by `scripts/tags.py`. Many genres have none. |

The map is frozen at 2023-11-19. Source file: [quint-t/Every-Noise-at-Once](https://github.com/quint-t/Every-Noise-at-Once),
checked against [mb6611/eno-graph](https://github.com/mb6611/eno-graph) (all names, colours, sizes and example tracks match).
The genre data is glenn mcdonald's and none of the copies carries a licence. No licence is claimed or granted here for any of the data. If it is yours and you want it taken down, open an issue.
This is an unofficial fan project, not connected with Every Noise at Once, Spotify or Apple.

Rebuild after editing the tags: `python scripts/build_data.py`. If the genres themselves change, also run `build_extra.py`, `fetch_artists.py` (takes hours), `build_artists.py`, `build_songs.py`, `fetch_history.py` and `build_history.py`, in that order (each says what it needs at the top).
