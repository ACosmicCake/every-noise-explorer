"""Family and region tags, derived from words in each genre's NAME.

These tags are NOT part of the Every Noise data: the source has no parent genres
or countries. A genre can carry several tags ("folk metal" -> Folk, Metal).
Each entry is a regex alternation matched against whole words (\\w* = any ending).
"""
import re

FAMILIES = {
    "Pop": r"\w*pop|\w+-pop|idol|boy band|girl group|talent show|bubblegum|adult standards|mpb|opm|schlager|ye ye|new romantic|chanson|teen|urbano|kayokyoku|visual kei|canzone",
    "Rock": r"\w*rock|\w+-rock|rock-and-roll|grunge|post-grunge|shoegaze|rockabilly|psych|stoner|aor|merseybeat|surf|jam band|new wave|neue deutsche welle|beatlesque|freakbeat|mod revival|gothic|slowcore|dunedin sound|paisley underground|britpop|dream pop",
    "Indie & Alternative": r"indie|\w+-indie|alternative|alternativ[oa]|alt-\w+|lo-fi|bedroom|jangle pop|anti-folk|antifolk|shoegaze|dream pop|chamber pop|art pop|noise pop|slowcore",
    "Metal": r"\w*metal|\w+-metal|metalcore|deathcore|grindcore|\w*grind|djent|doom|sludge|thrash|melodeath|mathcore|nwobhm|slam|beatdown|black death|death-doom",
    "Punk & Hardcore": r"\w*punk|\w+-punk|emo|screamo|hardcore|post-hardcore|post-screamo|oi|riot grrrl|skramz|powerviolence|crust|d-beat|easycore|straight edge|queercore|nardcore|hardcore punk|emocore",
    "Hip hop & Rap": r"hip hop|hip-hop|\w*rap|trap|drill|grime|phonk|crunk|hyphy|boom bap|plugg\w*|turntablism|horrorcore|beatboxing|beats|chillhop|g funk|bounce|trapteno|hiplife|bongo flava|lo-fi study|gangster|scam|mumble",
    "Electronic & Dance": r"\w*house|\w*techno|edm|\w*trance|electr\w*|\w*step|dnb|drum and bass|jungle|idm|\w*rave|hardstyle|breakbeat|breakcore|breaks|big beat|euro\w+|dance|club|synth\w*|\w+wave|disco|hands up|hi-nrg|gabber|\w*speed garage|uk garage|bassline|bass music|future bass|downtempo|chillout|trip hop|glitch|hyperpop|moombahton|psytrance|acid|tech|deep dance|discofox|filthstep|speedcore|terrorcore|hi-tech|retrowave|witch house|footwork|juke|gqom|amapiano|kuduro|ebm|aggrotech|industrial|complextro|microhouse|\w*tronica|\w*tronic|wonky|neurofunk|liquid funk|jumpstyle|frenchcore|lounge|big room|baltimore club|chiptune|nightcore|makina|donk|baile funk|remix|balearic|bigroom|minimal",
    "Ambient & Experimental": r"ambient|drone|\w*noise|experimental|avant-garde|musique concrete|electroacoustic|free improvisation|fourth world|field recording\w*|new age|sound art|water|rain|sleep|asmr|meditation|binaural|healing|solfeggio|microtonal|musique acousmatique|acousmatic|lowercase|isolationism|sound effects|spectra|abstract|post-rock|yoga|deep listening|modular|reiki|minimalism|sound collage|text-sound|calming|432hz|528hz|compositional ambient|world meditation",
    "R&B, Soul & Funk": r"r&b|\w*soul|funk|motown|quiet storm|new jack \w+|go-go|doo-wop|neo-soul|boogaloo|boogie|freestyle|rhythm and blues|post-disco|urban contemporary|minneapolis sound|rare groove",
    "Jazz": r"\w*jazz|\w+-jazz|bebop|(?<!jack )swing|dixieland|ragtime|big band|bossa nova|hard bop|stride|jump blues|jazz \w+|fusion|manouche|third stream",
    "Blues": r"\w*blues|boogie-woogie|zydeco|jug band",
    "Country & Americana": r"\w*country|alt-country|americana|bluegrass|honky tonk|honky-tonk|western swing|outlaw|bakersfield sound|cowboy|nashville sound|red dirt|newgrass|cowpunk|old-time|stomp and holler|countrypolitan|western|redneck|truck-driving|rodeo",
    "Folk & Singer-songwriter": r"\w*folk|folk\w*|singing|flamenco|turkuleri|neo-trad|\w+-folk|folclore|singer-songwriter|cantautor\w*|cancion|trova|fiddle|celtic|sea shanties|accordion|chanson|fado|canzone d'autore|campfire|polka|klezmer|nyckelharpa|traditional|tradicional|troubadour|ballad|visor|liedermacher|tunes|bard|banjo|bagpipes?|rebetiko|laiko|entehno|fingerstyle|volksmusik|volkstumliche|sevdah|joik|stomp and holler",
    "Classical & Orchestral": r"\w*classical|neo-classical|orchest\w*|orquestas?|opera|operetta|baroque|symphon\w*|romanticism|renaissance|medieval|chamber|choral|choir|early music|quartet|quintet|trio|piano|violin|cello|viola|oboe|bassoon|harpsichord|lute|organ|flute|clarinet|trombone|trumpet|saxophone|marimba|percussion|harp|horn|tuba|ensemble|wind|brass ensemble|brass quintet|impressionism|serialism|polyphony|requiem|lied|concerto|composer\w*|compositeur\w*|post-romantic era|early romantic era|late romantic era|guitarra clasica|philharmonic|recorder|theorbo|conductor|historic\w*|string|soprano|tenor|countertenor|performance|clasica",
    "Latin & Caribbean": r"latin\w*|salsa|cumbia\w*|reggaeton\w*|bachat\w+|merengue\w*|tango|samba|bossa nova|mpb|sertanejo|forro|pagode|axe|funk carioca|banda|ranchera|mariachi|norteno|corrido\w*|grupera|duranguense|tejano|sierreno|bolero|vallenato|son|rumba|mambo|cha-cha-cha|timba|guaracha|huayno|andina|brega|pisadinha|arrocha|zouk|kompa|soca|calypso|dembow|urbano|perreo|mexicana|choro|maracatu|joropo|trova|chicha|cuarteto|chamame|chacarera|milonga|murga|candombe|punta|plena|bomba|charanga|boogaloo|huapango|tecnobrega|piseiro|batucada|carimbo|frevo|lambada|llanera|carranga|mizik|rasin|bouyon|beguine|steelpan|chutney",
    "Reggae & Dub": r"\w*reggae|reggae\w*|dub|dancehall|ska|\w+-ska|rocksteady|ragga\w*|lovers rock|riddim|mento|sound system|rub a dub|nyahbinghi",
    "Afrobeat & African": r"afro\w*|afro-\w+|highlife|amapiano|gqom|kwaito|kuduro|kizomba|mbalax|soukous|juju|fuji|bongo flava|benga|mbaqanga|maskandi|chimurenga|coupe-decale|azonto|hiplife|gnawa|taarab|semba|funana|morna|marrabenta|singeli|zouglou|makossa|bikutsi|apala|palm wine guitar|desert blues|ethio-jazz|gengetone|kadongo kamu|isicathamiya|mande|wassoulou|alte|african|batuque|coladeira|ndombolo|alternative afrobeat",
    "South Asian & Filmi": r"bollywood|filmi|bhangra|desi|qawwali|ghazal|bhajan|carnatic|hindustani|punjabi|tollywood|kollywood|sufi|indian|sandalwood|mollywood|sinhala|bhojpuri|tamil|telugu|malayalam|kannada|marathi|bengali|gujarati|haryanvi|odia|assamese|rajasthani|nepali|pakistani|raga|dhrupad|sitar|tabla|rabindra sangeet|garhwali|himachali|kirtan|hindi",
    "Religious & Gospel": r"gospel|worship|lovsang|sda|christian|ccm|praise|gregorian|chant|crist[ai]\w*|hymns?|louvor|adoracion|catholic|islamic|nasheed|devotional|bhajan|jewish|sacred|church|lds|adventista|catolica|messianic|christelijk|anglican liturgy|cantorial|mantra|kirtan|shabad|rohani|qawwali|orthodox|byzantine|quran|buddhist|ilahiler",
    "Soundtrack, Stage & Spoken": r"soundtrack\w*|show tunes|broadway|west end|anime|video game|vgm|game|ost|musicals?|cabaret|comedy|comic|poetry|spoken word|hoerspiel|film|movie tunes|cartoon|theme|scorecore|audiobook\w*|reading|radio|guidance|motivation|disney|epicore|background|library music|tv|kabarett|otacore|theatre|literature|parody|storytelling|hollywood|meme|scores?",
    "Children's": r"children's|kids|kinder\w*|infantil|lullaby|nursery|barnemusikk|barnmusik|enfants|baby|lasten\w*|bornesange|bornehistorier|musica para ninos|ninos",
}

REGIONS = {
    "United States": r"american|texas|chicago|detroit|carolina|florida|new orleans|boston|memphis|kentucky|new jersey|jersey|ny|nyc|new york|brooklyn|bronx|harlem|virginia|alabama|nashville|atlanta|pittsburgh|austin|philly|philadelphia|ohio|minneapolis|arkansas|tennessee|portland|seattle|california|cali rap|los angeles|la indie|la pop|miami|houston|dallas|denver|colorado|oakland|bay area|milwaukee|wisconsin|michigan|indiana|iowa|kansas|nebraska|missouri|mississippi|louisiana|oklahoma|arizona|tucson|phoenix|utah|nevada|vegas|oregon|washington|idaho|montana|wyoming|dakota|minnesota|maine|vermont|new hampshire|connecticut|rhode island|providence|delaware|maryland|baltimore|dc|new mexico|albuquerque|hawaiian|hawaii|alaska|cleveland|cincinnati|columbus ohio|buffalo ny|rochester|syracuse|albany|ithaca|long island|sacramento|fresno|san diego|san francisco|san antonio|santa cruz|orange county|bakersfield|el paso|denton|fort worth|tulsa|kc|kansas city|omaha|chattanooga|knoxville|charlotte|asheville|richmond|savannah|jacksonville|orlando|tampa|boise|spokane|olympia|brill building|hollywood|motown|appalachian|cajun|zydeco|southern rock|southern hip hop|southern soul|southern gospel|new england|louisville|athens indie|massachusetts|pennsylvania|native american|west coast|east coast|deep south|illinois|baton rouge|gainesville|broadway|honolulu|socal|atl|oc indie|oc rap|st louis|north carolina|south carolina|norcal",
    "Canada": r"canadian|canada|quebecois\w*|quebec|toronto|montreal|vancouver|ontario|alberta|calgary|edmonton|winnipeg|manitoba|saskatchewan|saskatoon|halifax|nova scotia|newfoundland|ottawa|hamilton on|guelph|kingston on|london on|acadienne|acadian|cape breton|victoria bc|canadien\w*|british columbia",
    "United Kingdom": r"uk|british|english|england|scottish|scotland|welsh|wales|london|manchester|liverpool|glasgow|edinburgh|bristol|birmingham|leeds|sheffield|brighton|cardiff|newcastle|nottingham|leicester|canterbury|cornish|cornwall|yorkshire|northern irish|gaelic|manx|britpop|merseybeat|oxford|cambridge|norwich|hull|derby|southampton|kent|essex|northumbrian|isle of wight|aberdeen|dundee|grime|madchester|belfast|devon",
    "Ireland": r"irish|ireland|dublin|cork|galway|limerick",
    "Germany": r"german|germany|deutsch\w*|berlin|hamburg|munich|cologne|koln\w*|leipzig|dresden|stuttgart|frankfurt|bavarian|bayerische|hannover|bremen|krautrock|volksmusik|schlager|kolsche|partyschlager|liedermacher|neue deutsche \w+|german-\w+",
    "France": r"french|france|francais\w*|francophone|paris|parisian|lyon|marseille|toulouse|bordeaux|nantes|rennes|lille|breton|corsican|corse|chanson|occitan|strasbourg|francoton|ye ye|variete francaise",
    "Spain": r"spanish|spain|espanola?|catala|catalan|euskal|basque|galician|galego|galega|flamenco|madrid|barcelona|valenciana?|andalusian|andaluz|asturian|canario|mallorca|sevilla\w*|malaga|rumba catalana|copla",
    "Portugal": r"portuguese|portugal|tuga|fado|lisbon|lisboa|portugues\w*|pimba",
    "Italy": r"italian|italy|italian[oa]|italo|italia|napoletan[oa]|neapolitan|milan|milano|rome|torino|turin|bologna|genova|veneto|salento|sardinian|sicilian\w?|canzone|pizzica|liscio",
    "Netherlands": r"dutch|netherlands|nederpop|nederlands\w*|amsterdam|rotterdam|utrecht|frisian|fryske|hollandse",
    "Belgium": r"belgian|belgium|belge|flemish|vlaamse|brussels|antwerp|ghent|belgique",
    "Luxembourg": r"luxembourgian",
    "Switzerland": r"swiss|zurich|geneva|suisse|mundart|jodeln|yodeling",
    "Austria": r"austrian|austria|vienna|viennese|wiener\w*|austropop|tyrol\w*|tiroler",
    "Sweden": r"swedish|sweden|svensk\w*|stockholm|gothenburg|malmo|uppsala|umea|dalarna|skansk\w*|orebro|goteborg\w*",
    "Norway": r"norwegian|norway|norsk\w*|oslo|bergen|trondheim|stavanger|tromso|barnemusikk|joik|nordnorsk",
    "Denmark": r"danish|denmark|dansk\w*|copenhagen|aarhus|aalborg|bornesange|bornehistorier",
    "Finland": r"finnish|finland|suomi\w*|helsinki|turku|tampere|oulu|iskelma|finlandssvensk|lasten\w*",
    "Iceland": r"icelandic|iceland|reykjavik",
    "Faroe Islands": r"faroese",
    "Greenland": r"greenlandic",
    "Nordic (general)": r"nordic|scandinavian|scandipop|viking",
    "Poland": r"polish|poland|polsk\w*|warsaw|krakow|silesian",
    "Czechia & Slovakia": r"czech|slovak|czsk|slovakia|prague|moravian|slovensky|cesk\w+",
    "Hungary": r"hungarian|hungary|magyar|budapest",
    "Romania & Moldova": r"romanian|romania|moldovan|manele|bucharest|muzica \w+",
    "Bulgaria": r"bulgarian|bulgaria|chalga",
    "Balkans": r"serbian|croatian|bosnian|slovenian|macedonian|montenegrin|yugoslav\w*|albanian|kosov\w+|balkan|zagreb|belgrade|sevdah|tamburasi|klapa|turbo folk|ex-yu|narodna|shqip",
    "Greece & Cyprus": r"greek|greece|cypriot|laiko|rebetiko|entehno|cretan|byzantine",
    "Turkey": r"turkish|turkiye|turkce|istanbul|anadolu|arabesk|ottoman|sarkilar|izmir|anatolian|ankara|ilahiler|karadeniz|turkuleri",
    "Russia": r"russian|russia|moscow|st petersburg|soviet|tatar|chechen|siberian|bashkir|tuvan|chuvash|yakut|udmurt|russkie|ussr|sakha|north caucasian|buryat|russian-\w+",
    "Ukraine": r"ukrainian|ukraine|kyiv|crimean",
    "Belarus": r"belarusian",
    "Baltics": r"lithuanian|latvian|estonian|baltic|riga|eesti",
    "Caucasus": r"georgian|armenian|azeri|azerbaijani|mugham|duduk|chechen|caucasian",
    "Central Asia & Mongolia": r"kazakh|uzbek|kyrgyz|tajik|turkmen|mongolian|uyghur|afghan|hazaragi|pashto|central asian|throat singing|qazaq",
    "Israel & Jewish": r"israeli|israel|jewish|yiddish|hebrew|klezmer|mizrahi|cantorial|sephardic|ladino",
    "Arab world & North Africa": r"arab|arabic|egyptian|moroccan|algerian|algerien\w*|tunisian|tunisien\w*|lebanese|iraqi|syrian|palestinian|jordanian|saudi|khaleeji|kuwaiti|yemeni|emirati|libyan|gnawa|rai|maghreb|shaabi|amazigh|kabyle|maroc\w*|maghrebi|dabke|middle eastern|oud|tarab|belly dance|tuareg|kurdish|chaoui",
    "Iran": r"persian|iranian|farsi|kurdish",
    "India": r"indian|bollywood|hindi|desi|tamil|telugu|malayalam|kannada|marathi|punjabi|bhojpuri|bengali|gujarati|rajasthani|assamese|odia|haryanvi|carnatic|hindustani|bhangra|filmi|tollywood|kollywood|sandalwood|mollywood|mumbai|delhi|goan|konkani|ghazal|bhajan|himachali|garhwali|kashmiri|sitar|tabla|sanskrit|manipuri|mizo|rabindra sangeet",
    "Pakistan": r"pakistani|qawwali|sindhi|pashto|balochi|urdu",
    "Bangladesh": r"bangladeshi|bangla|bengali",
    "Nepal, Bhutan & Tibet": r"nepali|nepalese|tibetan|bhutanese",
    "Sri Lanka & Maldives": r"sinhala|sri lankan|maldivian",
    "China": r"chinese|china|c-\w+|mandopop|mainland|beijing|shanghai|mandarin|guzheng|zhongguo|cantonese|erhu|guqin|pipa|xinyao|xiqu|chinese-\w+",
    "Hong Kong": r"hong kong|cantopop|hk|cantonese",
    "Taiwan": r"taiwan|taiwanese|hokkien",
    "Japan": r"japanese|japan|j-\w+|anime|tokyo|osaka|kyoto|okinawan|shamisen|shakuhachi|koto|enka|visual kei|city pop|kayokyoku|vocaloid|shibuya-kei|japanoise|gagaku|otacore|nagoya|taiko|utaite|touhou|denpa-kei|japanese-\w+|kawaii \w+",
    "Korea": r"korean|k-\w+|seoul|trot|gugak|pansori|north korean",
    "Thailand": r"thai|isan|luk thung|mor lam",
    "Vietnam": r"vietnamese|viet|v-pop",
    "Indonesia": r"indonesian|indonesia|jakarta|dangdut|javanese|balinese|sundanese|lagu|gamelan|batak|minang|keroncong|koplo|jawa|indo|rohani|sholawat",
    "Malaysia, Singapore & Brunei": r"malaysian|malay|singaporean|singapore|bruneian|xinyao|sarawak|sabah|melayu",
    "Philippines": r"pinoy|filipino|philippine|opm|tagalog|bisaya|visayan|bisrock|kundiman|p-pop",
    "Other Southeast Asia": r"cambodian|khmer|lao|laotian|burmese|myanmar|timorese|hmong|karen",
    "Australia": r"australian|australia|aussie\w*|melbourne|sydney|brisbane|perth|adelaide|aboriginal|didgeridoo|tasmanian|hobart|canberra|byron bay",
    "New Zealand": r"nz|maori|kiwi|auckland|wellington|dunedin|christchurch",
    "Pacific Islands": r"polynesian|tahitian|fijian|samoan|tongan|png|papua\w*|vanuatu|solomon islands|melanesian|micronesian|pacific islands|kaneka|hawaiian|chamorro|rapanui|kanak",
    "Mexico": r"mexican|mexico|mexican[oa]|ranchera|mariachi|norteno|banda|corridos?|sierreno|tejano|chihuahua|oaxaca\w*|jalisciense|monterrey|duranguense|grupera|tijuana|guadalajara|veracruz|tamaulipas|yucatan|huapango|son jarocho|son huasteco|tex-mex|chicano|queretano|michoacan\w*|sinaloense",
    "Brazil": r"brazilian|brazil|brasil|brasileir[oa]|mpb|samba|sertanej[oa]|forro|pagode|carioca|paulista|baiano|bossa nova|gauch[oa]|paraense|brega|axe|mineir[oa]|pernambucano|cearense|catarinense|paranaense|piauiense|carnaval|maranhense|goiano|capixaba|choro|frevo|maracatu|nordestino|manguebeat|arrocha|piseiro|pisadinha|antigas|potiguar|paraibana|alagoano|sergipano|capoeira|louvor|lambada|carimbo|jovem guarda|brasiliense|crist[aã]o|tecnobrega|funk mtg|funk ostentacao|funk consciente|funk rj|funk bh|funk viral|baile funk|sao paulo|minas gerais|curitiba|florianopolis",
    "Argentina": r"argentin[oa]|argentine|buenos aires|rosario|cordoba|tango|cuarteto|chamame|chacarera|patagonico|platense|mendocino|rioplatense|rkt",
    "Chile": r"chilen[oa]|chilean|chile|santiago|valparaiso|penquista|cueca",
    "Colombia": r"colombian[oa]?|colombia|vallenato|bogotano|bogota|medellin|champeta|antioqueno|bambuco|carranga|llanera",
    "Peru": r"peruvian|peruan[oa]|peru|chicha|huayno|criolla|ayacuchana|limeno",
    "Venezuela": r"venezuelan|venezolan[oa]|llanera|gaita zuliana|joropo",
    "Ecuador": r"ecuadorian|ecuatorian[oa]|pasillo",
    "Bolivia": r"bolivian[oa]|bolivian",
    "Paraguay & Uruguay": r"paraguayan|paraguay[oa]|uruguayan|uruguay[oa]|candombe|murga|rioplatense",
    "Central America": r"tico|costa rican|panamanian|panamen[oa]|guatemalan|guatemaltec[oa]|chapin|honduran|honduren[oa]|salvadoran|salvadoren[oa]|nicaraguan|nicaraguense|belizean|garifuna|punta|central american|nica|catracho",
    "Cuba": r"cuban[oa]?|timba|son cubano|havana|habana|danzon|cubaton|changui",
    "Puerto Rico": r"puerto rican|puerto rico|boricua|plena|jibaro|bomba|puertorriquen[oa]",
    "Dominican Republic": r"dominican|dominican[oa]|bachata|merengue|dembow",
    "Haiti & French Caribbean": r"haitian|kompa|zouk|rasin|mizik|antilla\w+|martinique|guadeloupe|gwo ka|beguine|guyane|bouyon|kreyol|shatta",
    "Jamaica": r"jamaican|rocksteady|mento|dancehall|nyahbinghi",
    "Other Caribbean & Guianas": r"soca|calypso|trinidadian|trini|barbadian|bajan|bahamian|junkanoo|bermudian|st lucian|grenadian|curacao|aruban?|guyanese|surinamese|antiguan|caribbean|chutney|steelpan|vincy|kaseko|virgin islands|antillean",
    "Latin America (general)": r"latin american|latin|latin[oa]|latinoamerican[oa]|andin[oa]|andean|hispanic|latintronica|urbano latino|reggaeton|cumbia|salsa|bolero|en espanol",
    "South Africa": r"south african|amapiano|gqom|kwaito|maskandi|mbaqanga|afrikaans|xhosa|zulu|cape town|johannesburg|sotho|tswana|isicathamiya|venda|bolobedu|durban|soweto|tsonga|xitsonga|boeremusiek",
    "Nigeria": r"nigerian|yoruba|igbo|hausa|juju|fuji|lagos|apala|alte|naija|afrobeat|afrobeats",
    "Ghana": r"ghanaian|highlife|hiplife|azonto|asakaa",
    "Kenya": r"kenyan|benga|gengetone|kikuyu|nairobi|kalenjin|kamba",
    "Tanzania": r"tanzanian|bongo flava|singeli|taarab|zanzibari?",
    "Uganda, Rwanda & Burundi": r"ugandan|rwandan|burundian|kadongo kamu",
    "Ethiopia, Eritrea & Somalia": r"ethiopian|eritrean|somali|ethio-jazz|oromo|tigrinya|amharic",
    "Francophone West & Central Africa": r"senegalese|mbalax|ivoirien\w*|ivorian|malian|mali|congolese|soukous|ndombolo|cameroonian|camerounais\w*|makossa|bikutsi|gabonese|gabonais|togolais|togolese|beninese|beninois|guinean|burkinabe|nigerien|mande|wassoulou|coupe-decale|zouglou|chadian|congo|west african|griot|rumba congolaise|equatorial guinea",
    "Lusophone Africa": r"angolan|kuduro|kizomba|semba|cape verdean|cape verde|cabo verde|funana|morna|mozambican|marrabenta|palop|batuque|coladeira|angolan[oa]",
    "Southern & Island Africa": r"zimbabwean|zim|shona|zambian|zed|malawian|botswana|namibian|lesotho|swazi|malagasy|mauritian|reunion|sega|maloya|seychellois|comorian|chimurenga|reunionnais\w*",
    "Sudan & South Sudan": r"sudanese",
    "Africa (general)": r"african|afro|afropop|afro-\w+",
    "Romani": r"romani|gypsy|roma|balkan brass|manouche",
    "Malta": r"maltese",
}

# Phrases blanked out before a region is tested, because they only look like it.
IGNORE = {
    "United States": r"latin american|south american|central american|north american|pre-american",
    "Ireland": r"northern irish",
    "India": r"west indian|american indian",
    "Germany": r"(?:swiss|austrian|dutch|belgian|finnish|italian|swedish|danish) schlager",
    "United Kingdom": r"birmingham (?:al|metal)|london on|new england|middle english",
    "Africa (general)": r"south african|west african|african[- ]american|central african",
    "Spain": r"rumba congolaise|en espanol",
    "Brazil": r"rio de la plata",
    "Greece & Cyprus": r"greek fraternity",
    "Argentina": r"finnish tango",
    "Mexico": r"new mexico",
}


def _compile(table):
    return {k: re.compile(rf"(?<![\w&'-])(?:{v})(?![\w&'-])") for k, v in table.items()}


_F, _R = _compile(FAMILIES), _compile(REGIONS)


def families(name):
    return [k for k, rx in _F.items() if rx.search(name)]


def regions(name):
    return [k for k, rx in _R.items() if rx.search(re.sub(IGNORE[k], " ", name) if k in IGNORE else name)]
