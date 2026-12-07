"""Work out the artists who best stand for each genre: data/key_artists.json, used by build_songs.py.

    python scripts/build_artists.py WORKFOLDER path/to/genre_artists.json [genre names to print]      (after fetch_artists.py)

Every Noise orders a genre's artists by Spotify listening, which can bury or drop the people who made the genre. This scores
everyone any of these names, with the weights in build():
  - Wikidata: listed under that style; or, for names like "danish jazz", from that place and listed under that style
  - Wikipedia: in a category of the genre's musicians; linked in the genre's article
  - MusicBrainz: tagged with the genre
  - Every Noise: on the genre's own list
Someone Every Noise leaves out needs two of these, or one that is specific. People with no musical job on Wikidata are left out.
hand_picked.json then puts some artists first and drops others, for genres nothing else documents well, and lists genres whose
name means another style in the other datasets (bass music: bass players), where only Every Noise's own artists can be key.
"""
import collections
import json
import math
import re
import sys
import unicodedata
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".")
MOST, LEAST = 20, 2  # key artists per genre
OLD = {"musicapitiusa": "msicapitiusa", "gabber": "gabba", "pixel": "minecraft"}  # renamed between the two captures
# place words Wikidata does not give, or gives for several places
EXTRA = {"uk":"United Kingdom","us":"United States","usa":"United States","american":"United States of America","british":"United Kingdom","english":"England","scottish":"Scotland","welsh":"Wales","northern irish":"Northern Ireland","korean":"South Korea","nz":"New Zealand","viet":"Vietnam","pinoy":"Philippines","filipino":"Philippines","tuga":"Portugal","taiwan":"Taiwan","hk":"Hong Kong","ny":"New York City","nyc":"New York City","la":"Los Angeles","philly":"Philadelphia","puerto rican":"Puerto Rico","quebecois":"Quebec","quebec":"Quebec","catala":"Catalonia","galego":"Galicia","euskal":"Basque Country","basque":"Basque Country","breton":"Brittany","gaucho":"Rio Grande do Sul","baiano":"Bahia","paulista":"São Paulo","mineiro":"Minas Gerais","pernambucano":"Pernambuco","cearense":"Ceará","catarinense":"Santa Catarina","paraense":"Pará","brasileiro":"Brazil","brasileira":"Brazil","espanol":"Spain","espanola":"Spain","francais":"France","francaise":"France","italiano":"Italy","italiana":"Italy","argentino":"Argentina","argentina":"Argentina","mexicano":"Mexico","mexicana":"Mexico","chileno":"Chile","chilena":"Chile","colombiano":"Colombia","colombiana":"Colombia","peruano":"Peru","peruana":"Peru","venezolano":"Venezuela","venezolana":"Venezuela","boliviano":"Bolivia","boliviana":"Bolivia","ecuatoriano":"Ecuador","uruguayo":"Uruguay","uruguaya":"Uruguay","paraguayo":"Paraguay","paraguaya":"Paraguay","tico":"Costa Rica","nica":"Nicaragua","dominicano":"Dominican Republic","cubano":"Cuba","salvadoreno":"El Salvador","hondureno":"Honduras","guatemalteco":"Guatemala","panameno":"Panama","magyar":"Hungary","turkce":"Turkey","deutsch":"Germany","nederlandse":"Netherlands","dutch":"Netherlands","persian":"Iran","azeri":"Azerbaijan","belge":"Belgium","algerien":"Algeria","marocain":"Morocco","tunisien":"Tunisia","suomi":"Finland","svensk":"Sweden","norsk":"Norway","dansk":"Denmark","czsk":"Czech Republic","turkish":"Turkey","new orleans":"New Orleans","chinese":"People's Republic of China","irish":"Ireland","yugoslav":"Socialist Federal Republic of Yugoslavia","georgian":"Georgia","macedonian":"North Macedonia","ivorian":"Ivory Coast","st louis":"St. Louis","dc":"Washington, D.C.","polish":"Poland","czech":"Czech Republic","slovak":"Slovakia","danish":"Denmark","swedish":"Sweden","finnish":"Finland","thai":"Thailand","japanese":"Japan","german":"Germany","french":"France","spanish":"Spain","portuguese":"Portugal","greek":"Greece","israeli":"Israel","indian":"India","indonesian":"Indonesia","swiss":"Switzerland","icelandic":"Iceland","norwegian":"Norway","faroese":"Faroe Islands","east german":"German Democratic Republic","soviet":"Soviet Union","ussr":"Soviet Union"}
# style words that are also the name of a place
NOTPLACE = set("metal rock pop folk punk house jazz classic modern deep black death new trap techno indie wave hard soul funk country dance dark power minimal bass beat drum lounge hardcore gothic old heavy rap soundtrack piano guitar violin organ opera salsa disco grime garage dub ska blues roots classical romantic baroque swing gospel worship choir music light noise industrial sound drone progressive melodic speed space surf rave comedy anime vocal female".split())
# how many levels of sub-styles count as the style
BROAD = {"experimental": 0, "pop":1,"rock":2,"folk":2,"classical":0,"electronic":2,"metal":4,"jazz":3,"rap":3,"hip hop":3,"punk":3,"dance":2}
FILL = set("musica music musique muzica musik muzika de of do da scene cena the la el".split())
MUSICAT = re.compile("music|genre|jazz|rock|metal|song|folk|improvis|hip.hop|punk|reggae|techno|house|electronic",re.I)
BADNAME = re.compile(r"^(List of|Lists of|Category:|Template:|\d{4}s? in)|(discography|albums|songs|festival|\(album\)|\(song\)|filmography)$",re.I)
MUSICJOB = re.compile(r"musician|sing|compos|rapper|disc jockey|\bDJ|songwriter|recording artist|record producer|guitar|pian|drum|bass|violin|conductor|instrumental|saxo|trump|trombon|"
                      r"vocal|cell|organist|flaut|percuss|bandleader|lyricist|arranger|sound artist|clarin|harp|lut|keyboard|accordion|banjo|fiddl|mandolin|opera|beatmak|chanson|lieder|"
                      r"turntab|choir|improvis|performing artist|performance artist|entertainer|musical|cantor|troubad", re.I)
NOTJOB = re.compile(r"critic|theorist|teacher|educator|executive|video|librett|journal", re.I)


def norm(s):
    s = "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))
    return re.sub(r"^the(?=.{3})", "", re.sub(r"[^\w]+", "", s))


def words(s):
    s = "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9&+-]+", " ", s).strip()


def extra():
    s = (ROOT / "data/extra.js").read_text(encoding="utf-8")
    return json.loads(s[s.index("=") + 1:s.rindex(";")])


def load_jobs():
    """{person: (musical jobs, other jobs)}, for people whose jobs are known"""
    if not (WORK / "wd_jobs.json").exists():
        return {}
    names = json.loads((WORK / "wd_jobnames.json").read_text(encoding="utf-8"))
    out = {}
    for a, x in json.loads((WORK / "wd_jobs.json").read_text(encoding="utf-8")).items():
        if "Q5" in x.get("P31", []) and x.get("P106"):
            music = sum(bool(MUSICJOB.search(names.get(q, "")) and not NOTJOB.search(names.get(q, ""))) for q in x["P106"])
            out[a] = (music, len(x["P106"]) - music)
        elif x.get("P31") and "Q5" not in x["P31"]:
            continue
    return out


def en_lists(path):
    """Every Noise's lists: the capture, and the genre pages fetch_genre_pages.py fetched for the genres the capture misses."""
    L = json.loads(Path(path).read_text(encoding="utf-8"))
    more = WORK / "genre_artists_more.json"
    if more.exists():
        for k, v in json.loads(more.read_text(encoding="utf-8")).items():
            if v and k not in L:
                L[k] = v
    return L


def main():
    def J(f):
        return json.loads((WORK / f).read_text(encoding="utf-8"))
    G = json.loads((ROOT / "data/genres.json").read_text(encoding="utf-8"))["genres"]
    L = en_lists(sys.argv[2])
    X = extra()
    art={};per=collections.defaultdict(set)
    for line in (WORK / "wd_artists.tsv").open(encoding="utf-8"):
        g,a,label,n,_,_,t=line.rstrip("\n").split("\t"); x=art.setdefault(a,{"name":label,"n":int(n),"title":t,"g":set()}); x["g"].add(g); per[g].add(a); x["title"]=x["title"] or t
    by_title={x["title"]:a for a,x in art.items() if x["title"]}
    places=J("wd_places.json"); pn=J("wd_placenames.json"); up,lab=pn["up"],pn["lab"]
    def chain(v,d=0):
        o={v}
        if d<5:
            for u in up.get(v,[]): o|=chain(u,d+1)
        return o
    memo={}
    def ch(v):
        if v not in memo: memo[v]=chain(v)
        return memo[v]
    where=collections.defaultdict(set); COUNTRY={q for q,n in pn["country"].items() if n>=3}
    for a,x in places.items():
        home=any(p in x for p in ("P27","P495","P740"))
        for p,vs in x.items():
            if p!="P172":
                if p=="P19" and home: # a birthplace says which town, but not which country, once the country is known
                    for v in vs:
                        for u in ch(v)-COUNTRY: where[u].add(a)
                    continue
                for v in vs:
                    if v.startswith("Q"):
                        for u in ch(v): where[u].add(a)
    # ---- names of places
    byname=collections.defaultdict(set)
    for q in where:
        if q in lab: byname[words(lab[q])].add(q)
    for q,ds in pn["dem"].items():
        if pn["country"].get(q,0)>=3:
            for d in ds:
                if len(words(d))>3: byname[words(d)].add(q)
    for k,v in EXTRA.items():
        hit={q for q in byname.get(words(v),())}
        if hit: byname[k]=hit
    # ---- names of styles -> wikidata genres (with sub-styles)
    bind=lambda f:J(f)["results"]["bindings"]; qid=lambda u:u.rsplit("/",1)[1]
    sty=collections.defaultdict(set); labq=collections.defaultdict(set)
    for x in bind("wd_label.json"):
        k=re.sub(r" music$","",words(x["v"]["value"])); sty[k].add(qid(x["g"]["value"])); labq[words(x["v"]["value"])].add(qid(x["g"]["value"]))
    alts=collections.defaultdict(set)
    for x in bind("wd_alt.json"): alts[re.sub(r" music$","",words(x["v"]["value"]))].add(qid(x["g"]["value"]))
    for k,v in alts.items():
        if k not in sty: sty[k]|=v
    kids=collections.defaultdict(set)
    for x in bind("wd_parent.json"):
        for p in labq.get(words(x["v"]["value"]),()): kids[p].add(qid(x["g"]["value"]))
    def closure(qs,d):
        o=set(qs)
        for _ in range(d):
            o|={k for q in list(o) for k in kids.get(q,())}
        return o
    for k,v in {"indie":["indie rock","indie pop","indie folk","indie music","indietronica"],"rap":["hip-hop","hip hop"],"hip hop":["hip-hop","hip hop"],"metal":["heavy metal","heavy metal music"],"prog":["progressive rock"],"prog rock":["progressive rock"],"psych":["psychedelic rock"],"dnb":["drum and bass"],"electronic":["electronic","electronic music"],"electronica":["electronic","electronic music","electronica"],"edm":["electronic dance"],"dance":["electronic dance","dance"],"death metal":["death metal"],"r&b":["rhythm and blues","contemporary r&b"],"punk":["punk rock"],"classical":["classical"],"post-punk":["post-punk"],"alternative":["alternative rock"],"psychedelic":["psychedelic rock"],"alternative rock":["alternative rock"],"hardcore":["hardcore punk"],"hardcore punk":["hardcore punk"],"folk":["folk"],"drill":["drill"],"ska":["ska"],"synthpop":["synth-pop"],"synth":["synth-pop"],"electropop":["electropop","electro-pop"]}.items():
        sty[k]=set().union(*[sty.get(words(x),set())|labq.get(words(x),set()) for x in v]) or sty.get(k,set())
    sty["experimental"] = set().union(*[labq.get(x, set()) for x in ("experimental music", "noise music", "electroacoustic music", "free improvisation", "musique concrete", "sound art", "avant-garde music", "drone music", "electroacoustic improvisation", "harsh noise")])
    for k,rx in {"metal":r"metal(?!lic)","punk":r"punk|hardcore(?! techno)|^oi$","jazz":"jazz|bebop","rap":"hip hop|hip-hop|\brap\b|^trap$|drill","hip hop":"hip hop|hip-hop|\brap\b|^trap$|drill","black metal":"black metal","death metal":"death metal","house":"house$","techno":"techno$"}.items():
        sty[k]=set(sty[k])|{q for l,qs in labq.items() if re.search(rx,l) and not re.search("gaze",l) for q in qs}
    def own_rows(s): return L.get(s) or L.get(OLD.get(s,""),[])
    byart=collections.defaultdict(set)
    for a,x in art.items(): byart[norm(x["name"])].add(a)
    def place_style(g):
        w=words(g["genre"]).split(); own={a for r in own_rows(g["slug"]) for a in byart.get(norm(r[3]),())}
        for size in (3,2,1):
            best=None
            for i in range(len(w)-size+1):
                p=" ".join(w[i:i+size]); rest=[x for j,x in enumerate(w) if not i<=j<i+size and x not in FILL]
                if p in NOTPLACE or p not in byname or not rest: continue
                st=" ".join(rest)
                if not sty.get(st): continue
                found=[(len(own&where[q]),len(where[q]),q) for q in byname[p]]
                good=[f for f in found if f[0]>=2 or (f[0]>=1 and len(own)<6) or p in EXTRA]
                if not good: continue
                top=max(good); use={f[2] for f in good if f[2]==top[2] or f[0]>=max(2,.5*top[0])} # e.g. both the Netherlands and the Kingdom of the Netherlands
                cand=(top[0],top[1],st,p,top[2],use)
                if not best or cand[:2]>best[:2]: best=cand
            if best:
                who=set().union(*[where[q] for q in best[5]])
                return who,closure(sty[best[2]],BROAD.get(best[2],2)),best[2],best[3],best[4]
        return None

    # ================= combine
    links=J("wp_links.json"); arts=J("arts.json"); hit=J("titles2.json")["hit"]
    jobs=load_jobs()
    pets=J("pets.json"); mb=J("mb.json"); cap=lambda s:s[:1].upper()+s[1:]
    bare=lambda t:re.sub(r" \([^)]*\)$","",t)
    def page(title):
        t=title.replace("_"," ")
        for _ in range(3):
            if t in links: return links[t]
            if "@"+t not in links: return None
            t=links["@"+t][0]
    def article(g,f):
        if "w" in f:
            p=page(f["w"])
            if p is not None: return p
        for t in (cap(g["genre"])+" music",cap(g["genre"])):
            u=hit.get(t)
            if u is None: continue
            p=links.get(u)
            if p is not None: return p
            x=arts.get(u)
            if x and (x["box"] or any(MUSICAT.search(c) for c in x["c"])): return x["l"]
        return []
    known={norm(r[3]) for rows in L.values() for r in rows}
    def genre_q(g,f):
        if "q" in f: return {f["q"]}
        q=set(sty.get(words(g["genre"]),()))
        u=hit.get(cap(g["genre"])+" music") or hit.get(cap(g["genre"]))
        if u and u in q_of_title: q|={q_of_title[u]}
        return q if len(q)<=3 else set()
    q_of_title={}
    for x in bind("wd_wiki.json"):
        q_of_title[urllib.parse.unquote(x["v"]["value"].rsplit("/wiki/",1)[1]).replace("_"," ")]=qid(x["g"]["value"])
    def build(g):
        f=X.get(g["slug"],{}); rows=own_rows(g["slug"]); own={}
        for i,r in enumerate(rows): own.setdefault(norm(r[3]),i)
        near=set(own)|{norm(r[3]) for i in f.get("s",[]) for r in own_rows(G[i]["slug"])}
        lk=set(article(g,f)); cat=set(pets.get(g["slug"],[])); qs=genre_q(g,f)
        listed=set().union(*[per.get(q,set()) for q in qs]) if qs else set()
        ps=None if len(listed)>=25 else place_style(g)
        placed={a for a in ps[0] if art[a]["g"]&ps[1]} if ps else set()
        direct=listed if not ps else {a for a in listed}
        tags={}
        m=mb.get(g["slug"])
        if m:
            for name,c,mx,k,_ in m["a"]: tags[norm(name)]=max(tags.get(norm(name),(0,))[0],0) and tags[norm(name)] or (c,c/mx,k,name)
        cand={}
        def add(key,name,a=None,**src):
            e=cand.setdefault(key,{"name":name,"a":None})
            if a and (e["a"] is None or art[a]["n"]>art[e["a"]]["n"]): e["a"]=a; e["name"]=art[a]["name"]
            e.update(src)
        for a in direct: add(norm(art[a]["name"]),art[a]["name"],a,listed=1)
        for a in placed: add(norm(art[a]["name"]),art[a]["name"],a,placed=1)
        for t in cat:
            if BADNAME.search(t): continue
            a=by_title.get(t); name=art[a]["name"] if a else bare(t); add(norm(name),name,a,cat=1)
        for t in lk:
            if BADNAME.search(t): continue
            a=by_title.get(t); k=norm(art[a]["name"] if a else bare(t))
            if a or k in own: add(k,art[a]["name"] if a else bare(t),a,linked=1)
        for k,(c,share,n,name) in tags.items():
            if k in cand or k in own or (c>=2 and share>=.5) or (c>=4): add(k,name,next(iter(byart.get(k,())),None) if len(byart.get(k,()))==1 else None,mb=min(1.4,.45+.3*math.log2(c))*(.4+.6*share))
        out=[];ment=[];sure={}
        for k,e in cand.items():
            if not k: continue
            x=art.get(e["a"]); n=x["n"] if x else 2; ng=len(x["g"]) if x else 2
            o=k in own; L1=e.get("listed",0); C=e.get("cat",0); K1=e.get("linked",0); PS=e.get("placed",0); M=e.get("mb",0)
            src=bool(L1)+bool(C)+bool(K1)+bool(PS)+(M>=.5)
            j=jobs.get(e["a"])
            if j and not o and not C and not j[0]: continue  # a person with no musical job
            if not o:
                if src<2:
                    if K1 and k not in near: continue
                    if L1 and k not in near and (k in known or ng>3 or n<2): continue
                    if PS and (n<(4 if j else 2) or k in known and k not in near): continue
                    if M and not (L1 or C or K1 or PS) and not (k in near or M>=.9): continue
                    if C and not x and len(cand)>60: continue
            fit=1.2*L1+1.3*C+1.2*K1+1.0*PS+M+1.6*o
            if j and j[1] >= j[0] and not o and not C: fit*=.5  # as much an actor, director, model ...
            s=fit*(.4+1/math.sqrt(max(1,ng)))*math.log2(3+n)**.7
            if o: s*=1+.25*(1-own[k]/max(1,len(rows)))
            (ment if (K1 and not (L1 or C or PS or M>=.5 or o)) else out).append((s,e["name"],k)); sure[k]=o or src>=2 or bool(C) or M>=.9 or bool(L1) and n>=3
        if len(own)>=10 and not any(k in own for _,_,k in out): out=[t for t in out if sure[t[2]]]  # nothing in common with Every Noise: keep the surest
        if len(out)<8: out+=ment
        out.sort(key=lambda t:(-t[0],t[1]))
        return out

    hand = json.loads((ROOT / "scripts/hand_picked.json").read_text(encoding="utf-8"))
    silent = set(hand["no song on Apple or in the Every Noise data, so left out"])
    only = set(hand.get("only Every Noise's own artists, as the other datasets mean another style by the name", []))
    band_of = {}  # artist item -> the bands it is a member of (Wikidata, fetched by fetch_history.py)
    mpath = WORK / "wd_member.json"
    for r in (json.loads(mpath.read_text(encoding="utf-8")) if mpath.exists() else []):
        band_of.setdefault(r["a"], set()).add(r["b"])
    en_count = collections.Counter(k for rows in L.values() for k in {norm(r[3]) for r in rows})  # genres an artist is in on Every Noise
    out, need = {}, set()
    for g in G:
        never = {norm(a) for a in hand["drop"].get("*", []) + hand["drop"].get(g["genre"], [])}
        found = [(n, k) for _, n, k in build(g) if k not in never]
        mine = {norm(r[3]) for r in own_rows(g["slug"])}
        if g["genre"] in only:  # the other datasets mean another style by this name
            found = [(n, k) for n, k in found if k in mine]
        # a band member listed after their own band, with little or no music of their own on Every Noise: the band stands for both
        above, keep = set(), []
        for n, k in found:
            qs = byart.get(k, ())
            if k in mine or en_count[k] > 1 or not any(q in jobs and band_of.get(q, set()) & above for q in qs):
                keep.append((n, k))
            above |= set(qs)
        found = keep
        need |= {a for _, k in found[:28] if k not in mine for a in byart.get(k, ())}
        first = [a for a in hand["add"].get(g["genre"], []) if a not in silent]
        got = {norm(a) for a in first}
        names = (first + [n for n, k in found if k not in got])[:MOST]
        if len(names) >= LEAST or first:  # a genre given artists by hand keeps them, however few
            out[g["slug"]] = names
    (ROOT / "data/key_artists.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (WORK / "need.json").write_text(json.dumps(sorted(need)), encoding="utf-8")
    print(f"{len(out)} genres with key artists, {sum(map(len, out.values()))} entries")
    slug = {g["genre"]: g["slug"] for g in G}
    for name in sys.argv[3:]:
        print(name, "|", ", ".join(out.get(slug.get(name), ["(none)"])))


if __name__ == "__main__":
    main()
