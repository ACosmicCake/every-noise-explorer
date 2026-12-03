"use strict";
/* Underground mode: the word lists and the sound evidence. Everything here is a guess made from
   a genre's name, its place in the popularity order and its five sound scores. Edit the lists freely:
   words match whole words in a genre's name, and * stands for any letters. */
window.Underground = (() => {
// ---- taken out: music made for a market or a use
const OUT = [
  { k: "pop", name: "Pop", words: "*pop popular pop-rock pops idol boy band girl group talent show eurovision teen adult standards schlager levenslied manele brega sped up speedrun mainstream hyperpop popgaze" },
  { k: "charts", name: "Charts and virality", words: "viral tiktok hit hits top chart remix remixes cover covers mashup megamix karaoke ringtone meme social media influencer redditcore nightcore phonk slowed" },
  { k: "club", name: "Commercial dance", words: "edm big room slap house tropical house bass house future house electro house progressive house pop edm festival hardstyle euphoric hardstyle eurodance euro* brostep dance dance pop party club complextro melbourne bounce uplifting trance vocal trance lounge chillhop chillstep future bass moombahton ibiza beach house chill house deep tropical house" },
  { k: "urban", name: "Chart rap, reggaeton and urban pop", words: "trap drill reggaeton* urbano urban plugg pluggnb rage melodic rap r&b afrobeats amapiano dancehall funk carioca funk mtg funk ostentacao funk paulista funk rave pagode arrocha piseiro sertanejo forro corrido corridos banda norteno* bachata salsa merengue cumbia trapeton grupera mambo azonto hiplife bongo flava soca" },
  { k: "radio", name: "Radio rock and country", words: "country country road modern rock permanent wave post-grunge alternative metal nu metal pop punk contemporary country adult contemporary soft rock yacht rock mellow gold album rock neo mellow modern alternative rock stomp and holler rap metal rap rock christian rock classic rock" },
  { k: "screen", name: "Film, TV and games", words: "filmi bollywood kollywood tollywood mollywood sandalwood show tunes broadway disney movie movies soundtrack ost scorecore anime video game cartoon cartoons musical musicals hollywood otacore vgm *gamecore game shonen seinen shoujo yaoi touhou spytrack theme wrestling fantasy anthem" },
  { k: "use", name: "Music with a job: sleep, study, spa, gym", words: "sleep asmr spa massage healing therapy white noise pink noise brown noise rain water ocean environmental binaural meditation guided yoga reiki chakra hz solfeggio background product study focus chill chillout bgm calming workout gym tabata lullaby lullabies lo-fi beats lo-fi study lo-fi chill lo-fi sleep lofi lo-fi jazzhop music box stretching relaxative piano cover singing bowl easy listening drift dinner jazz ringtone ballet class fitness shush sound effects musica de fondo fondo beats halloween christmas classify romantico erotik erotica subliminal birdsong whale song animal singing pet calming 8d brain waves weightless kundalini bells mindfulness zen" },
  { k: "faith", name: "Worship and church", words: "worship ccm christian gospel praise cristao cristiana cristiano evangelica adoracao adoracion hinos psalms kirtan bhajan devotional nasheed church louvor lds catholic christelijk kristen lobpreis pujian rohani biblical scripture azonto gospel" },
  { k: "spoken", name: "Spoken word, comedy and children's", words: "poetry spoken word reading drama hoerspiel comedy comic comico kabarett cabaret rakugo prank language oratory bible motivation guidance writing audiobook* radio show speech story stories storytelling bedtime children's children kids kinder* kindermusik barn* barnasogur satuja tanci detsk* rasskazy pohadky rozpravky infantil infantis enfants comptine toddler humor humour libros hangoskonyvek mluvene slovo football fan chant shanty" },
  { k: "trad", name: "Traditional, folk and classical", words: null },
];
const FOLKISH = new Set(["Folk & Singer-songwriter", "Classical & Orchestral"]);

// ---- let in: names that say it was made for its own sake
const SIGNS = [
  { k: "exp", name: "Experimental and avant-garde", words: "experimental avant-garde avantgarde avant avant-* abstract abstractro deconstructed reductionism totalism no wave fluxus free fourth world new isolationism epic collage modern composition brutal prog rock in opposition zolo microtonal outre" },
  { k: "imp", name: "Free and improvised", words: "free jazz free improvisation improvisation improvised jazz composition spiritual jazz avant-garde jazz ethio-jazz creative jazz free folk loft jazz kraut* neo-kraut" },
  { k: "noise", name: "Noise and drone", words: "noise *noise noise rock japanoise harsh noise wall power electronics drone drone* dark ambient ritual ambient ritual death industrial industrial mandible feedback power noise dark noise" },
  { k: "art", name: "Electroacoustic and sound art", words: "acousmatic electroacoustic musique concrete sound art sound collage plunderphonics field recording microsound lowercase wandelweiser spectra onkyo tape synthesizer minimalism minimal synth berlin school contemporary classical post-minimalism hauntology turntablism historic electronic early electronic radiophonic text-sound hypnagogic" },
  { k: "diy", name: "DIY and political", words: "diy anarcho-punk anarcho crust neo-crust d-beat riot grrrl queercore rabm political squat street punk peace punk chain punk powerviolence emoviolence skramz screamo bedroom basement home recording lo-fi indie cassette k-indie art punk post-punk cold wave coldwave minimal wave neue deutsche welle zolo egg punk folk punk anti-folk underground" },
  { k: "odd", name: "Outsider and psychedelic", words: "outsider weird freak freak* psych psychedel* psicodel* neo-psychedelic acid folk space rock zeuhl canterbury canterbury scene krautrock kosmische mutant dungeon synth cosmic occult witch house tropicalia exotica surrealist anadolu turkish psych bleakgaze math rock brutal prog cabaret noir dark cabaret circus vintage psychedelia" },
  { k: "elec", name: "Odd electronics and the internet's edges", words: "idm glitch glitch* braindance breakcore algorave footwork juke wonky illbient dub techno outsider house leftfield vapor* vaporwave broken transmission slushwave signalwave mallsoft dreampunk weirdcore flashcore digital hardcore 8-bit chiptune tracker bytebeat seapunk barber beats ambient idm ambient techno psybient" },
  { k: "extreme", name: "Extreme metal and grind", words: "black metal raw black metal depressive black metal grind* *grind grindcore goregrind funeral doom doom sludge sludgecore drone metal war metal avant-garde metal death doom dsbm usbm blackgaze blackened* cavernous death metal technical grindcore noisecore" },
];
// a place or a small city plus one of these counts as a local scene
const SCENE = "indie underground experimental punk hardcore noise electronic techno post-punk shoegaze psych alternative diy garage emo screamo doom jazz ambient improvisation rock metal".split(" ");
const FUSED = ["exp", "imp", "noise", "art"]; // names this strong are kept even if a "taken out" word is in them, except pop

const esc = s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[\\p{L}\\d-]*");
// the lists are typed as plain text; multi-word entries are matched before single words
const PHRASES = /\b(?:boy band|girl group|talent show|adult standards|adult contemporary|sped up|social media|big room|slap house|tropical house|bass house|future house|electro house|progressive house|pop edm|euphoric hardstyle|dance pop|melbourne bounce|uplifting trance|vocal trance|future bass|beach house|chill house|deep tropical house|melodic rap|funk carioca|funk mtg|funk ostentacao|funk paulista|funk rave|bongo flava|country road|modern rock|permanent wave|alternative metal|nu metal|pop punk|contemporary country|soft rock|yacht rock|mellow gold|album rock|neo mellow|modern alternative rock|stomp and holler|rap metal|rap rock|christian rock|classic rock|show tunes|video game|white noise|pink noise|brown noise|lo-fi (?:beats|study|chill|sleep|jazzhop|indie)|music box|piano cover|singing bowl|easy listening|dinner jazz|ballet class|sound effects|musica de fondo|whale song|animal singing|pet calming|brain waves|azonto gospel|spoken word|radio show|mluvene slovo|football|fan chant|no wave|fourth world|new isolationism|epic collage|modern composition|brutal prog|rock in opposition|free jazz|free improvisation|jazz composition|spiritual jazz|avant-garde jazz|creative jazz|free folk|loft jazz|noise rock|harsh noise wall|power electronics|dark ambient|ritual ambient|death industrial|power noise|dark noise|musique concrete|sound art|sound collage|field recording|minimal synth|berlin school|contemporary classical|historic electronic|early electronic|riot grrrl|street punk|peace punk|chain punk|home recording|art punk|cold wave|minimal wave|neue deutsche welle|egg punk|folk punk|acid folk|space rock|canterbury scene|dungeon synth|witch house|turkish psych|math rock|cabaret noir|dark cabaret|vintage psychedelia|dub techno|outsider house|broken transmission|digital hardcore|barber beats|ambient idm|ambient techno|raw black metal|depressive black metal|black metal|funeral doom|drone metal|war metal|avant-garde metal|death doom|cavernous death metal|technical grindcore)(?=\s|$)/g;
function terms(text) {
  const multi = []; const rest = text.replace(PHRASES, m => { multi.push(m); return " "; });
  return [...new Set([...multi, ...rest.split(/\s+/).filter(Boolean)])];
}
const make = list => list.length ? new RegExp(`(?<![\\p{L}\\d])(?:${list.map(esc).sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}\\d])`, "u") : null;
for (const g of [...OUT, ...SIGNS]) if (g.words) { g.list = terms(g.words); g.re = make(g.list); }
const sceneRe = make(SCENE);

const SOUND = ["electric", "bouncy", "energy", "dynamics", "instrumental"], K = 40;
function compute(G, isTrad, isStock, isSpoken) {
  const N = G.length, X = G.map(g => SOUND.map(d => g[d]));
  for (let c = 0; c < SOUND.length; c++) {
    const m = X.reduce((s, x) => s + x[c], 0) / N, sd = Math.sqrt(X.reduce((s, x) => s + (x[c] - m) ** 2, 0) / N);
    X.forEach(x => { x[c] = (x[c] - m) / sd; });
  }
  const info = G.map(g => {
    const t = g.genre.toLowerCase(), hit = {}, out = {};
    for (const s of SIGNS) { const m = s.re.exec(t); if (m) hit[s.k] = m[0]; }
    for (const o of OUT) { const m = o.k === "trad" ? (isTrad(g) ? ["its style"] : null) : o.re.exec(t) || (o.k === "use" && isStock(g) || o.k === "spoken" && isSpoken(g) ? ["its name"] : null); if (m) out[o.k] = m[0]; }
    if (FUSED.some(k => hit[k])) for (const k in out) if (k !== "pop" && k !== "use" && k !== "spoken") delete out[k];
    const m = g.regions.length ? sceneRe.exec(t) : null;
    return { hit, out, scene: m ? m[0] : null };
  });
  // 40 nearest by sound
  const near = new Uint16Array(N * K), d = new Float64Array(N), ids = new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) { let s = 0; for (let c = 0; c < 5; c++) s += (X[i][c] - X[j][c]) ** 2; d[j] = j === i ? Infinity : s; }
    const h = []; let worst = Infinity; // keep the K smallest
    for (let j = 0; j < N; j++) if (d[j] < worst) {
      let p = h.length; h.push(j); while (p && d[h[p - 1]] > d[j]) { h[p] = h[p - 1]; p--; } h[p] = j;
      if (h.length > K) h.pop(); if (h.length === K) worst = d[h[K - 1]];
    }
    near.set(h, i * K);
  }
  return { info, near, K };
}
return { OUT, SIGNS, SCENE, FOLKISH, compute, make, K };
})();
