# Eraclash — AI Görsel Üretim Prompt'ları (ChatGPT / gpt-image)

> Kullanım: Her istekte önce **MASTER STİL** bloğunu yapıştır, altına istediğin
> varlığın prompt'unu ekle. Prompt'lar İngilizce — görsel modeller İngilizce'de
> daha isabetli. Aynı sohbette üretmeye devam et ve "keep the exact same art
> style as the previous image" de; tutarlılık için en güçlü araç bu.

## Teknik istekler (her üretimde geçerli)

- Boyut: **1024×1024, transparan arka planlı PNG** ("transparent background" iste).
- Tek karakter/nesne, **yandan görünüm, sağa bakan** (motor sola bakanı aynalar).
- Zemin gölgesi YOK (motor kendisi çizer), sahne/arka plan YOK, yazı YOK.
- Üretim sonrası: kenar temizliği gerekirse "remove any background remnants,
  crisp edges" diyerek yeniden iste. Atlas paketlemeyi biz motor tarafında yaparız.
- Animasyon karesi İSTEME: motor yürüme/zıplama/saldırı animasyonunu prosedürel
  yapıyor; tek duruş yeterli. (İleride 2 karelik yürüyüş isteyebiliriz.)

## Renk anahtarı (prompt'larda hex olarak geçiyor)

| Aile | Hex |
|---|---|
| Çağ 1 Sular (ortak) | gövde `#5A7CA3`, koyu ton `#3E5875` |
| A dalı (amber) Ç2/Ç3/Ç4 | `#B8862F` / `#D49A26` / `#F0A81C` |
| B dalı (mor) Ç2/Ç3/Ç4 | `#7A5CB8` / `#8A54D4` / `#9A48F0` |
| Dış çizgi | `#0B1220` (koyu lacivert) |
| Zemin/gece paleti | `#0B1220`, `#13223C`, `#1A2C4A` |

---

## MASTER STİL (her prompt'un başına yapıştır)

```
2D game sprite for a stylized evolution-themed lane-battle strategy game.
Flat vector art style, bold thick outline in dark navy #0B1220, flat color
fills with at most one darker shade tone per surface, no gradients, no 3D,
no realism, no pixel art. Cute-but-fierce creature design with one large
expressive eye. Side view, facing right, full body visible, centered.
Isolated on a fully transparent background. No ground shadow, no scenery,
no text, no watermark. The silhouette must stay readable when scaled down
to 32 pixels: exaggerated proportions, chunky shapes, minimal small details.
Consistent art style across all images in this set.
```

**Rol silüet dili** (prompt'larda tekrar eder — GDD 11):
- **Tank** → geniş, alçak, kubbeli/zırhlı, ağır duruş
- **Hücum** → kompakt, çevik, öne uzanan pençe/çene
- **Menzil** → ince, dik, sırt dikenli, püskürtme hortumlu/namlulu

---

## 1) BİRİMLER (21 sprite)

### Çağ 1 — Sular (ortak, mavi-gri `#5A7CA3`)

**Trilobit (Tank)**
```
"Trilobit" — a prehistoric armored sea-bug TANK unit. Wide, low, domed
segmented shell like a trilobite, three visible shell plates in darker
#3E5875, stubby little legs, one big friendly-but-determined eye at the
front. Body color #5A7CA3. Heavy, immovable stance.
```

**Yüzgeçli (Hücum)**
```
"Yüzgeçli" — a compact amphibious BRAWLER unit. Small round fish-like body
#5A7CA3 with prominent fins repurposed as slashing blades pointing forward,
open mouth with tiny teeth, energetic lunging pose, one big eager eye.
Darker fin details #3E5875.
```

**Fıskiye (Menzil)**
```
"Fıskiye" — a slim upright RANGED squid-anemone unit. Tall thin tubular
body #5A7CA3, a nozzle-like siphon pointing forward ready to squirt water,
three small dorsal frills on its back #3E5875, delicate tentacle feet,
one big focused eye.
```

### Çağ 2A — Kabuklular (amber `#B8862F`, dayanıklı)

**Zırhlı Yengeç (Tank)**
```
"Zırhlı Yengeç" — an armored crab TANK unit. Very wide low body covered by
a thick amber #B8862F shell with rivet-like bumps, two heavy folded claws
held like a shield in front, short sturdy legs, one determined eye peeking
from under the shell rim. Darker shell edge #8A6420.
```

**Kıskaç (Hücum)**
```
"Kıskaç" — a compact crustacean BRAWLER unit. Small muscular amber #B8862F
body, one oversized snapping pincer thrust forward (asymmetric, huge), the
other arm small, springy bent legs ready to lunge, one fierce eye.
```

**Dikenatar (Menzil)**
```
"Dikenatar" — a slim upright RANGED shrimp-like unit. Tall narrow amber
#B8862F body, a row of launchable spines along its back like loaded darts,
a thin tail-cannon aimed forward, delicate legs, one calculating eye.
```

### Çağ 2B — Sürüngenler (mor `#7A5CB8`, hızlı-kırılgan)

**Kayasırtı (Tank)**
```
"Kayasırtı" — a rocky-backed lizard TANK unit. Wide low purple #7A5CB8
body with a cracked stone-plate ridge along its back in darker #5A3F94,
thick short legs, head lowered like a battering ram, one stubborn eye.
```

**Komodo (Hücum)**
```
"Komodo" — a sleek monitor-lizard BRAWLER unit. Compact agile purple
#7A5CB8 body low to the ground, mid-stride sprinting pose, open jaw with
small fangs, whip tail curved behind, one hungry eye.
```

**Tükürükçü (Menzil)**
```
"Tükürükçü" — a slim upright spitting-lizard RANGED unit. Tall thin purple
#7A5CB8 body standing on two legs, inflated throat sac ready to spit,
small dorsal spikes, long snout aimed forward, one squinting eye.
```

### Çağ 3A — Dikenliler (amber `#D49A26`, menzil-savunma)

**Oklu Dev (Tank)**
```
"Oklu Dev" — a giant porcupine TANK unit. Wide heavy amber #D49A26 body
bristling with thick quills over its dome-shaped back (quills in darker
#A87718), sturdy pillar legs, protective hunkered stance, one calm eye.
```

**Pençeli (Hücum)**
```
"Pençeli" — a badger-like BRAWLER unit. Compact powerful amber #D49A26
body, two huge digging claws raised forward, striped darker back #A87718,
aggressive forward-leaning pose, one wild eye.
```

**Dikenfırlatan (Menzil)**
```
"Dikenfırlatan" — a slim upright RANGED unit. Tall thin amber #D49A26
creature whose back is a rack of long javelin-like spines, one spine held
loaded in a whip-like tail launcher aimed forward, thin agile legs, one
sharp sniper eye.
```

### Çağ 3B — Yırtıcılar (mor `#8A54D4`, tempo-baskı)

**Boynuzlu (Tank)**
```
"Boynuzlu" — a horned beast TANK unit. Wide muscular purple #8A54D4 body,
massive forward-curving battering horn on its head in darker #6A3BB0,
thick neck, charging stance with one front leg raised, one furious eye.
```

**Raptor (Hücum)**
```
"Raptor" — a swift predator BRAWLER unit. Compact aerodynamic purple
#8A54D4 raptor body, sickle claw raised on one foot, feather-like spikes
on head and tail in darker #6A3BB0, sprinting pounce pose, one predatory eye.
```

**Gölge Avcı (Menzil)**
```
"Gölge Avcı" — a slim upright ambush RANGED unit. Tall thin purple #8A54D4
creature with a hooded cobra-like silhouette, dorsal shadow-fin spikes,
a blowpipe-like snout aimed forward, wispy tail, one glowing narrowed eye.
```

### Çağ 4A — Zehirliler (amber `#F0A81C`, alan hasarı)

**Zehir Devi (Tank)**
```
"Zehir Devi" — a toxic giant TANK unit. Very wide bloated amber #F0A81C
body with bubbling toxin sacs on its back (sickly green #7FE084 accents),
drooping poisonous spines, slow heavy stance on four thick legs, one
half-lidded dangerous eye.
```

**Akrep (Hücum)**
```
"Akrep" — a scorpion BRAWLER unit. Compact armored amber #F0A81C scorpion,
two pincers forward, segmented tail arched over its back ending in a
dripping green #7FE084 stinger, low fast stance, one menacing eye.
```

**Asit Salyangozu (Menzil)**
```
"Asit Salyangozu" — a slim upright acid-launcher RANGED unit. Snail-like
amber #F0A81C creature with a tall spiral shell modified into an acid
mortar tube pointing forward, green #7FE084 acid drips from the muzzle,
eye stalk with one big eye.
```

### Çağ 4B — Koloni (mor `#9A48F0`, kitle-eko)

**Kraliçe Muhafızı (Tank)**
```
"Kraliçe Muhafızı" — a royal insect guard TANK unit. Wide heavy purple
#9A48F0 beetle body with a crowned pronotum shield in darker #7A32C8,
overlapping chitin plates, braced wide stance, one loyal stern eye.
```

**Asker Karınca (Hücum)**
```
"Asker Karınca" — a soldier ant BRAWLER unit. Compact purple #9A48F0 ant
with oversized serrated mandibles open forward, segmented body, six wiry
legs in running pose, one disciplined eye.
```

**Eşekarısı (Menzil)**
```
"Eşekarısı" — a wasp RANGED unit. Slim upright purple #9A48F0 wasp
hovering just above the ground (small wing blur), striped abdomen in
darker #7A32C8 ending in a needle stinger aimed forward like a rifle,
dangling thin legs, one buzzing angry eye.
```

---

## 2) YUVALAR (7 üs — her çağ organik bir kovan/organizma)

Ortak ek (her yuva prompt'una ekle):
```
A living organic NEST/HIVE base structure, not a building. Dome-shaped
blob anchored to the ground, soft asymmetric silhouette, a glowing inner
nucleus visible through a translucent membrane window, small root-like
tendrils at the base. Same flat vector style, thick #0B1220 outline,
transparent background, no scenery.
```

**Sular Yuvası (Çağ 1)** — `a small translucent cell-like nest #5A7CA3, jelly membrane, tiny bubbles inside, two little antenna stalks on top`

**Karaya Çıkış A — Kabuk Yuva** — `amber #B8862F nest armored with overlapping crab-shell plates, barnacle bumps, three short spikes on top`

**Karaya Çıkış B — Sürüngen Yuva** — `purple #7A5CB8 nest wrapped in scaled lizard hide, a ridge of small stone plates, three short spikes on top`

**Avcılar A — Diken Yuva** — `amber #D49A26 nest bristling with long defensive quills, four spikes, tougher membrane`

**Avcılar B — Yırtıcı Yuva** — `purple #8A54D4 nest with horn-like growths and claw marks, four spikes, aggressive silhouette`

**Üstünlük A — Zehir Yuva** — `large amber #F0A81C nest with bubbling toxin sacs and green #7FE084 drips, five spikes, ominous glow`

**Üstünlük B — Koloni Kovanı** — `large purple #9A48F0 hive with hexagonal comb cells, small worker insects crawling on it, five spikes, papery texture suggestion (still flat fills)`

---

## 3) ORGAN İKONLARI (6 adet — market + yuva rozetleri)

Ortak ek:
```
A small circular game ICON on transparent background, flat vector style,
bold #0B1220 outline, single centered symbol, readable at 24 pixels,
subtle circular badge backing in a muted dark navy #16233B.
```

- **Asit Bezesi**: `a green #7FE084 gland sac dripping one acid drop`
- **Diken Kabuğu**: `an orange #FFB454 half-shell with three sharp spikes`
- **Sindirim Odası**: `a teal #35E0B0 stomach-leaf hybrid with a swirl inside`
- **Feromon Bezi**: `a yellow #FFE27A scent gland with three speed-line wisps`
- **Kalın Zar**: `a blue #7AB8D9 cell-membrane shield, double-layered rim`
- **Yenileyici Doku**: `a soft purple #B18CFF regenerating tissue heart with a plus-shaped sparkle`

---

## 4) ARKA PLAN KATMANLARI (parallax)

Boyutlar: **2048×512, yatayda döşenebilir (seamlessly tileable horizontally)**.

**Uzak sırt katmanı**
```
Horizontally tileable 2D game background layer: a distant silhouette
mountain ridge in flat dark blue #13223C on a fully transparent background,
soft irregular peaks, no details, no stars, flat vector style. 2048x512.
```

**Yakın sırt katmanı**
```
Same style: a closer hill ridge silhouette in flat blue #1A2C4A with
occasional giant fossil bones and fern silhouettes barely darker than the
hill, transparent background, horizontally tileable. 2048x512.
```

**Zemin şeridi**
```
Same style: a ground strip for a side-scrolling lane, flat #101A2E top
surface with a crisp #2A3F61 edge line, scattered small darker pebbles and
tiny glowing spores #7AB8D9 at 15% opacity, transparent above the ground
line, horizontally tileable. 2048x256.
```

**Sudden death varyantı** — üç katmanı da şu ekle yeniden iste:
`recolor to an ominous red-tinted night: hills #2A1020 and #301631, ground #1C0F18, edge line #5C2733`

---

## 5) EFEKT SPRITE'LARI

- **Tükürük mermisi**: `a tiny glowing green #BFE86A spit droplet with a short motion tail, flat vector, transparent background, readable at 8 pixels`
- **Asit fıskiyesi**: `a small arc of three green #7FE084 acid droplets, flat vector, transparent`
- **Ölüm pufu**: `a soft round burst of 5 pale #D8E6F5 bubbles/spores, flat vector, transparent`
- **Metamorfoz kozası**: `a glowing purple #B18CFF cocoon shell with cracks of light, oval, flat vector, transparent`
- **Diken bölgesi işareti**: `a row of three small orange #FFB454 ground spikes, flat vector, transparent`

## 6) OLAY İKONLARI (6 — buton için, organ ikonlarıyla aynı ortak ek)

- **Kabuk Kapanışı**: `a golden #FFE27A closed clam shell with a shine`
- **Sürü İçgüdüsü**: `three yellow #FFE27A speed arrows in formation`
- **Diken Fırtınası**: `falling orange #FFB454 spikes like rain`
- **Parazit**: `a purple #8A54D4 leech curled into a coin shape`
- **Asit Bulutu**: `a green #7FE084 dripping cloud`
- **Yumurtlama**: `three glowing purple #9A48F0 eggs in a nest curve`

## 7) BONUS — Logo denemesi

> Not: AI modelleri yazıyı sık bozar; birkaç deneme gerekebilir, en kötü
> tipografiyi elle yaparız, arkadaki maskotu kullanırız.

```
Game logo concept: the word "ERACLASH" in chunky rounded display letters,
left half tinted teal #35E0B0 evolving into purple #B18CFF on the right,
a tiny cute trilobite mascot perched on the final letter, flat vector
style, thick dark outline, transparent background.
```

---

## Üretim akışı önerisi

1. Tek sohbette çalış; ilk olarak Trilobit'i üret, beğenene kadar iterate et.
2. Beğendiğin ilk görseli **stil çapası** yap: sonraki her istekte "match the
   exact style of the first image" de (veya görseli tekrar yükle).
3. Aile aile ilerle (önce Çağ 1'in 3'ü, sonra 2A...) — aile içi tutarlılık
   en kritik olan.
4. Bitince klasörle: `web/assets/units/`, `bases/`, `organs/`, `fx/`, `bg/`.
   Motor entegrasyonunu (sprite atlas + Pixi yükleme) ben yaparım — dosyaları
   koyman yeterli.
