# Çağlar Boyu Savaş (Eraclash) — Game Design Document (v0.3)

> v0.3: Faz 0 MVP kodlandı (`sim/`, `sim-wasm/`, `web/`). Aşağıdaki kurallar
> implementasyonda kalibre edildi; playtest verisiyle değişebilir.

> Taslak. Her bölümün sonunda **[KARAR]** etiketiyle açık kararlar var; bunları birlikte kapatacağız.

---

## 1. Vizyon

**Tek cümle:** Age of War'ın 3 dakikalık, online, her maçı farklı olan modern hali.

**Oyuncuya verilen his:** "Bir maç daha" — kısa, okunabilir, bir karar anında kazanılan/kaybedilen maçlar. Nostalji değil, tanıdık bir iskelet üzerinde yeni bir oyun.

**Tasarım sütunları** (her özellik bunlardan en az birine hizmet etmeli, hiçbirine zarar vermemeli):

1. **Hızlı** — maç ≤ 5 dk, maça girmek ≤ 10 sn, her karar ≤ 2 sn'de okunur.
2. **Asimetrik** — dallanan çağlar sayesinde iki oyuncu aynı oyunu oynamaz.
3. **Anlar** — çağ atlama, sudden death, çağ olayı: paylaşılabilir, hatırlanan anlar.
4. **Dürüst** — gizli bilgi yok, RNG minimum, kaybettiysen neden kaybettiğini bilirsin.

**Olmayacaklar:** üs inşası, kaynak toplama, harita keşfi, 10+ dakikalık maçlar, pay-to-win.

---

## 2. Core Loop

```
Maç öncesi (≤ 30 sn)       Maç (3–5 dk)                       Maç sonrası (≤ 20 sn)
┌─────────────────┐        ┌─────────────────────────────┐    ┌──────────────────┐
│ Deste seç       │  ───►  │ Birim bas ─► Çağ atla ─►    │ ─► │ Sonuç + replay   │
│ (3 birim/çağ)   │        │ Olay kullan ─► Sudden death │    │ + "Tekrar oyna"  │
└─────────────────┘        └─────────────────────────────┘    └──────────────────┘
```

Saniye-saniye loop (maç içi):

- Altın birikir → birim bas ya da biriktir (çağ için) → birimler şeritte yürür ve çarpışır → kill = XP → XP eşiğinde çağ atla.
- Tek gerçek karar: **"Şimdi mi basayım, çağ için mi biriktireyim?"** Bütün derinlik bu gerilimden türer.

---

## 3. Maç Yapısı

| Faz | Süre | Ne olur |
|---|---|---|
| Açılış | 0:00–0:30 | Her iki taraf Çağ 1, düşük gelir. Erken baskı vs. eko tercihi. |
| Orta | 0:30–3:00 | Çağ atlamalar, dallanma seçimleri, olay kullanımları. |
| Sudden death | 3:00+ | Her 10 sn'de her iki üsse artan hasar. Turtling imkânsız. |
| Hard cap | 5:00 | Düşük HP'li üs kaybeder. Eşitlikte son 30 sn'de daha çok hasar veren kazanır. Aynı kural iki üssün aynı tick'te düşmesinde de geçerli (MVP kalibrasyonu: SD hasarı simetrik olduğu için eşzamanlı ölüm sıktı). |

**[KARAR]** Sudden death 3:00'da mı 2:30'da mı başlamalı? Playtest'le kalibre edilecek; başlangıç 3:00.

---

## 4. Ekonomi

İki kaynak, ikisi de ekranda görünür:

- **Altın** — pasif gelir (çağa göre artar) + kill başına küçük bonus. Birim basmak için harcanır.
- **XP** — **verilen hasardan** gelir (kill'den değil). Çağ atlamak için harcanır. Orijinalden fark: XP harcanır, biriktirilmez → çağ atlamak gerçek bir maliyet.

Neden hasardan: kill-only XP çift kartopu üretir — geride olan kill alamaz → XP alamaz → çağ atlayamaz. Hasar bazlı XP'de kaybedilen savaşlar bile kırıntı bırakır; katkı orantılı olduğu için "dürüst" sütunuyla da uyumlu. Kill'e ayrıca küçük bir altın bonusu kalır (aşağıda).

**Evrimsel baskı (MVP'de kalibre edildi):** Birimlerinin **aldığı** hasar da yarım oranda DNA verir. Bot maçları hasar-bazlı XP'nin tek başına ölüm sarmalını kırmadığını gösterdi: ordusu silinen taraf hasar veremiyor, DNA'sız kalıp çağa kilitleniyordu. "Dayak yiyen taraf evrime yaklaşır" hem anti-snowball hem tema (evrimsel baskı adaptasyonu tetikler). İstisna: savunma organının (turret) verdiği hasar atana DNA kazandırmaz — pasif savunma çağ atlamayı beslememeli; hasarı yiyen tarafın baskı DNA'sı yine işler. Üsse verilen hasar 1/4 oranında DNA verir.

Denge kuralı: pasif gelir > kill geliri. Yoksa öne geçen kartopu gibi büyür. Kill bonusu toplam gelirin ≈ %20'sini geçmemeli.

**Geri gelme mekaniği (anti-snowball):** Geride olan tarafın (üs HP farkına göre) pasif geliri %10–25 artar. Ekranda gösterilir, gizli değil.

---

## 5. Çağlar ve Dallanma

5 çağ. 1. çağ herkes için ortak, sonraki her atlamada **iki yoldan biri** seçilir. Seçim geri alınamaz, rakibe görünür.

```
Çağ 1: Taş
   ├── Çağ 2A: Bronz (düzenli ordu, dayanıklı)
   └── Çağ 2B: Göçebe (hızlı, ucuz, kırılgan)
         ├── Çağ 3A: Kale (menzil, savunma)
         └── Çağ 3B: Akıncı (tempo, baskı)
               ├── Çağ 4A: Barut (alan hasarı)
               └── Çağ 4B: Endüstri (ekonomi, kitle)
                     ├── Çağ 5A: Modern (teknoloji, tek güçlü birimler)
                     └── Çağ 5B: Gelecek (sürü, drone)
```

Her dal bir **kimlik** taşır: savunma / tempo / alan / ekonomi. Dallar birbirine "hard counter" olmamalı; %55–45 bandında kalmalı.

**Çağ atlama anı (tasarım sütunu 3):**

- Atlama 3 saniye sürer. Bu sürede üs **savunmasız** (turret'ler kapalı, yeni birim basılamaz).
- Rakip ekranda bunu görür → all-in fırsatı.
- Süre bitince: yeni birimler, yeni turret, üs HP'sine %15 iyileşme, görsel dönüşüm.
- Sonuç: çağ atlamak hâlâ güçlü ama **zamanlama** gerektiriyor.

**[KARAR]** 5 çağ mı 4 çağ mı? 3 dk'lık maçta 5 çağ sıkışık olabilir. MVP'de 4 ile başla, 5. çağı playtest sonrası ekle.

**[KARAR]** Ağacın okunuşu net değil: gerçek binary tree mi (bir önceki dal sonraki seçenekleri kısıtlar), yoksa her atlamada A/B seçimi bir öncekinden bağımsız mı (Bronz'dan da Kale'ye gidilebilir)? Bağımsız okuma 8 dal içeriğiyle çalışır ve asset bütçesiyle tutarlı; gerçek binary tree 4 çağda 8 ayrı yaprak dal içeriği ister. Öneri: bağımsız seçim.

---

## 6. Birimler ve Roller

Her çağda 6 birim havuzu, maça **3'ü** seçilerek girilir (deste). Her çağda aynı 4 rol tekrarlanır, böylece okunabilirlik korunur:

| Rol | Görev | Kontrladığı | Kontrlanan |
|---|---|---|---|
| **Tank** | Öne yürür, hasar yer | Hücum | Menzil |
| **Hücum** | Yakın mesafe yüksek DPS | Menzil | Tank |
| **Menzil** | Geriden vurur, kırılgan | Tank | Hücum |
| **Özel** | Dala özgü (kuşatma, iyileştirme, hız) | — | — |

Taş-kağıt-makas %65–35 bandında; hard counter yok, "yanlış cevap verirsen kaybedersin" değil "geç cevap verirsen kaybedersin".

Birim kartı şablonu (her birim için doldurulacak):

```
İsim · Çağ · Dal · Rol
Maliyet (altın) · Basma süresi · Nüfus limiti (varsa)
HP · Hasar · Menzil · Hız · Saldırı aralığı
Özellik (varsa, tek cümle)
Siluet notu (görsel ekip için)
```

**Nüfus limiti:** şeritte aynı anda max 8 birim/taraf. Spam'i engeller, performansı sabitler, mobilde okunabilirliği korur.

**Dost birimler birbirini bloklamaz (MVP'de kalibre edildi):** İlk implementasyondaki "öndekini geçemezsin" kuralı, öne geçen bir menzilcinin tüm orduyu kendi azami menzilinde kilitlemesine ve kalıcı stalemate'e yol açtı (200 bot maçının ~yarısı berabere, sıfır üs yıkımı). Kural kaldırılınca beraberlik 200'de 1'e düştü, ortalama maç 2:52'ye oturdu. Yığılmayı render ayrıştırır; tank önde durma hissi birim hızlarıyla korunur.

---

## 7. Savunma: Organ Marketi

**Karar (kapandı, playtest sonrası revize):** Otomatik turret yok. Savunma ve eko
güçlendirmeleri, Besin'le maç içinde satın alınan **organlar**dır — kule değil,
yuvanın evrimleştirdiği uzuvlar.

- Yuvada **2 organ yuvası**. Satın alınan organ o maç boyunca sabittir, satılmaz,
  kopyası alınamaz. Rakibe görünür (dürüstlük sütunu).
- Organ etkileri çağla ölçeklenir → erken alım değer kaybetmez.
- **Savunma organları sudden death'te ve metamorfozda kapalı** (turtling kuralı);
  eko organları çalışmaya devam eder.
- Bu, Besin'e DNA'daki gerilimin aynısını verir: "birim mi basayım, organ mı alayım?"
  (Telemetride geç oyunda 16k Besin'in boşta biriktiği görülmüştü — market bu açığı kapatır.)

| Organ | Tür | Etki | Fiyat |
|---|---|---|---|
| Asit Bezesi | Savunma | Menzilli salgı (eski turret'in seçilebilir hali) | 280 |
| Diken Kabuğu | Savunma | Yaklaşana temas hasarı + %50 yavaşlatma | 240 |
| Sindirim Odası | Eko | Pasif gelir +%20 | 320 |
| Feromon Bezi | Eko | Basma süresi -%25 | 300 |
| Kalın Zar | Savunma-pasif | Yuvaya birim hasarı -%25 (SD hasarına işlemez) | 300 |
| Yenileyici Doku | Savunma-pasif | Yuva 2 HP/sn yenilenir | 260 |

**Hybrid ilerleme:** organ çeşitleri galibiyetle açılır (başlangıçta 3 açık:
Asit Bezesi, Diken Kabuğu, Sindirim Odası; her galibiyet bir yenisini açar).
Maç içi alım her zaman Besin'le. Günün Maçı'nda kilitler yok sayılır (adil yarış).
Kilitler şimdilik istemci tarafında (localStorage); hesap sistemi gelince sunucuya taşınır.

---

## 8. Çağ Olayları (Ultimate)

Meteor'un yerine, dala özgü **olay**. Her oyuncunun maç başına 2 kullanımı var, cooldown 60 sn. Aktive etmek 1 saniyelik telegraf gösterir (rakip tepki verebilir).

| Dal | Olay | Etki |
|---|---|---|
| Bronz | Falanks | 5 sn boyunca kendi birimlerin hasar almaz |
| Göçebe | Baskın | Şeritteki tüm kendi birimlerin 3 sn hız ×2 |
| Kale | Kuşatma yağmuru | Şeritin orta üçte birine alan hasarı |
| Akıncı | Yağma | Rakibin 5 sn gelirini çalarsın |
| Barut | Bombardıman | Rakip üssün önündeki alana büyük hasar |
| Endüstri | Seferberlik | 3 birim ücretsiz anında basılır |
| Modern | EMP | Rakip turret'ler ve basma 4 sn durur |
| Gelecek | Sürü | 6 zayıf drone anında |

Tasarım kuralı: olay tek başına maç kazandırmaz, **bir avantajı büyütür** ya da **bir hatayı cezalandırır**.

Alan hasarlı olaylar (Diken Fırtınası, Asit Bulutu) çağla ölçeklenir; sabit hasar geç çağda hiçbir şey öldüremiyordu (MVP kalibrasyonu).

---

## 9. Oyun Modları (faz sırasıyla)

| Faz | Mod | Altyapı ihtiyacı |
|---|---|---|
| 0 | **vs AI** (3 zorluk) | Sadece sim |
| 1 | **Ghost match** — rakibin kaydedilmiş input'larına karşı | Input kaydı + depolama |
| 1 | **Günlük challenge** — seed'li AI maçı, global sıralama | Leaderboard |
| 2 | **1v1 gerçek zamanlı** | WebSocket relay, lockstep |
| 3 | **2v2** | Lockstep 4 oyuncu |
| 3 | **Replay & izleme** | Ghost altyapısıyla bedava |

Ghost match detayı: Faz 1'in kalbi. Oyuncu bir maç oynar, input'ları sunucuya gider. Başka oyuncu eşleşince o kayıtla oynar. Ghost tepki veremez, bu yüzden ghost'un oynadığı maçın kendisi "iyi" olmalı → sadece kazanılmış maçlar ghost havuzuna girer.

**Uygulandı (Faz 0'da öne alındı):** input kaydı + kayda karşı oynama client'ta; sunucu tarafı da ayakta (`server/`): hayalet havuzu (son 200 galibiyet), rastgele rakip dağıtımı, günlük challenge (tarihten türeyen seed, herkese aynı Normal bot) ve skor tablosu. **Doğrulama ilkesi:** istemciye güvenilmez — her galibiyet sunucuda aynı input + bot seed'iyle yeniden oynatılır, sonuç tutmazsa reddedilir (deterministik sim = bedava anti-cheat). Bilinen taviz: kazanan input'lar o maçın rakibine verilmiş tepkilerdi; yeni maçta zamanlamalar anlamsızlaşabilir. Gerçek eşleştirme/ELO Faz 1.

---

## 10. Kontrol ve Arayüz

**Yön:** Yatay (geçici karar). Sim tarafında şerit soyut bir 1D eksen; render yönü sonradan değişebilir. Dikeye geçiş kararı Faz 1 sonunda.

**Mobil kısıtlar (web'de de uygulanır):**

- Dokunma hedefi min 48px.
- Hover yok, tooltip yok; bilgi her zaman ekranda.
- Tek ekran, scroll yok, zoom yok.

**HUD (yatay düzen):**

```
┌──────────────────────────────────────────────────────┐
│ [Üs HP]  Altın 240  XP ███░░  ⏱ 2:14      [Rakip HP] │
│                                                      │
│  ▓▓▓  →    ○  ○     ●  ●   ←  ▓▓▓                    │
│  üs                                   rakip üs       │
│                                                      │
│ [Birim 1] [Birim 2] [Birim 3]   [Çağ Atla]  [Olay]   │
└──────────────────────────────────────────────────────┘
```

5 buton, hepsi başparmak mesafesinde. Başka hiçbir şeye dokunulmaz.

---

## 11. Görsel Yön

- **Siluet önce:** Her birim 32px'te tanınmalı. Rol, silüetin şekliyle kodlanır (tank geniş, menzil ince/uzun, hücum kompakt).
- **Stil:** Stilize flat/vektör, kalın dış çizgi. Piksel art değil (remake algısından kaçınmak için).
- **Palet:** Her dal için bir ana renk ailesi; çağ ilerledikçe doygunluk artar. Oyuncu/rakip ayrımı renkle değil **yön + outline rengiyle** (renk körlüğü).
- **Çağ atlama:** Üs 3 sn'de morph olur, ekran sarsılır, renk paleti geçiş yapar. Bu oyunun "trailer anı".
- **Asset bütçesi (MVP, 4 çağ × 2 dal):** ~48 birim + 8 üs + 8 turret + 8 olay efekti. Başlangıçta placeholder geometri ile.

---

## 12. Ses

- Her çağ bir müzik katmanı; çağ atlayınca katman ekleniyor (layered soundtrack).
- Sudden death'te tempo artar.
- Her rolün kendi vuruş sesi (gözü kapalı da ne bastığını bilmeli).
- **Uygulandı (asset'siz):** Tümü WebAudio sentezi — katmanlar: pad (çağ 1) → bas (2) →
  pentatonik arp (3) → perküsyon (4); SD'de 100→132 BPM. Vuruşlar rol bazlı
  (tank tok, hücum ısırık, menzil "plip"), metamorfoz swell'i, olay telegraf bipi,
  SD gümlemesi, sonuç müzikleri. Mute kalıcı. Gerçek ses tasarımı Faz 1 sanat işiyle gelir.

---

## 13. Teknik Mimari

```
┌─────────────── Rust (sim crate) ───────────────┐
│ Deterministik, sabit 20 tick/sn, fixed-point   │
│ Input: (tick, oyuncu, komut) listesi           │
│ Output: state snapshot, olaylar                 │
│ float yok · HashMap yok · RNG seed'li           │
└──────────┬─────────────────────┬───────────────┘
           │ wasm-bindgen        │ native
     ┌─────▼──────┐       ┌──────▼───────────┐
     │ Web client │       │ Sunucu (tokio)   │
     │ PixiJS +TS │◄─WS──►│ relay + doğrulama│
     │ sadece     │       │ ghost depolama   │
     │ render     │       │ leaderboard      │
     └────────────┘       └──────────────────┘
```

Temel kurallar:

- **Sim render'ı bilmez.** Render sim'i sadece okur.
- Sim'in tek girdisi input listesi. Aynı liste → aynı sonuç, her platformda. Bu replay, ghost ve anti-cheat'i bedavaya getirir.
- Client tahmin (prediction) **yok**; lockstep'te 1 tick (50 ms) gecikme kabul. Mobil ağlarda 100–150 ms için input delay 2–3 tick'e çıkar.
- Determinism testi CI'da: 1000 rastgele maç, native vs wasm hash karşılaştırması.

Komut seti (tamamı):

```
SpawnUnit(slot: 0..2)
AdvanceAge(branch: A | B)
UseEvent
Buy(organ)
```

Dört komut. Tüm oyun bu. (Organ Marketi revizesiyle üçten dörde çıktı.)

---

## 14. MVP Kapsamı (Faz 0)

**Dahil:**

- Sim crate: 4 çağ, 2 dal, her dalda 3 birim (deste seçimi yok, sabit), turret otomatik, olaylar, sudden death.
- Web client: placeholder geometri, HUD, vs AI (tek zorluk).
- Determinism testi.

**Hariç:** deste seçimi, ses, gerçek art, online, hesap sistemi.

**Bitti sayılır:** Üç farklı insan 10'ar maç oynar ve "bir daha" der. Demezse mekanik değişir, scope büyümez.

---

## 15. Tema: Evrim Evreni

**Karar (kapandı):** Tarihsel tema yerine tamamen yeni evren — **evrim**. Yaratık uygarlıkları evrimleşerek savaşır; çağ atlama bir **metamorfoz**dur.

**Neden çalışır:**

- Okunabilirlik bedava: roller hayvan arketiplerinden okunur (kabuklu = tank, yırtıcı = hücum, dikenli/zehirli = menzil). "Her karar ≤ 2 sn'de okunur" sütunu korunur.
- Siluet-önce görsel yönle (bölüm 11) doğal uyum: hayvan siluetleri 32px'te ayırt edilir.
- Çağ atlama = metamorfoz: üs (yuva) kozaya girer, 3 sn savunmasızlık fantaziyle örtüşür, morph "trailer anı" temadan bedava gelir.
- Sıfır remake algısı.

**Kaynakların tematik adları:** Altın → **Besin**, XP → **DNA** (hasar verdikçe DNA toplanır, evrim sıçraması DNA harcar — hasar-bazlı XP kararıyla birebir örtüşür). Üs → **Yuva**, turret → **savunma organı**.

**Çağ ve dal haritası (MVP: 4 çağ):**

| Çağ | Ad | Dal A | Dal B |
|---|---|---|---|
| 1 | Sular (ortak) | — | — |
| 2 | Karaya Çıkış | **Kabuklular** (dayanıklı, yavaş) | **Sürüngenler** (hızlı, ucuz, kırılgan) |
| 3 | Avcılar | **Dikenliler** (menzil, savunma) | **Yırtıcılar** (tempo, baskı) |
| 4 | Üstünlük | **Zehirliler** (alan hasarı) | **Koloni** (kitle, ekonomi) |
| 5 (sonra) | Kıyamet | **Kadim Devler** (tek güçlü birimler) | **Sporlular** (sürü) |

Dal kimlikleri (savunma/tempo/alan/kitle) sim tarafında soyut kalır; tema yalnızca sunum katmanıdır. "Sim render'ı bilmez" kuralı burada da geçerli: reskin sim'e dokunmaz.

**Olayların tematik karşılıkları (bölüm 8 ile aynı mekanikler):**

| Dal | Olay | Etki (değişmedi) |
|---|---|---|
| Kabuklular | Kabuk Kapanışı | 5 sn kendi birimlerin hasar almaz |
| Sürüngenler | Sürü İçgüdüsü | 3 sn hız ×2 |
| Dikenliler | Diken Fırtınası | Şeridin orta üçte birine alan hasarı |
| Yırtıcılar | Parazit | Rakibin 5 sn gelirini çalarsın |
| Zehirliler | Asit Bulutu | Rakip yuva önüne büyük alan hasarı |
| Koloni | Yumurtlama | 3 birim ücretsiz anında |
| Kadim Devler | Kükreme (5. çağ) | Rakip savunma organları ve basma 4 sn durur |
| Sporlular | Spor Patlaması (5. çağ) | 6 zayıf spor-birim anında |

**[KARAR]** Oyun adı: "Çağlar Boyu Savaş / Eraclash" evrim evreninde hâlâ oturuyor mu? (Eraclash çalışır; Türkçe ad yeniden düşünülebilir.)

---

## 16. Açık Kararlar (özet)

| # | Karar | Öneri |
|---|---|---|
| 1 | Yatay / dikey | Yatay başla, Faz 1 sonunda yeniden bak |
| 2 | 4 çağ / 5 çağ | 4 ile başla |
| 3 | Sudden death zamanı | 3:00 |
| 4 | Savunma | **KAPANDI (revize): Organ Marketi** — otomatik turret kalktı (bkz. bölüm 7) |
| 5 | Nüfus limiti | 8 |
| 6 | Tick rate | 20/sn |
| 7 | Geri gelme bonusu | %10–25, görünür |
| 8 | Tema | **KAPANDI: Evrim evreni** (bkz. bölüm 15) |
| 9 | XP kaynağı | **KAPANDI: Verilen hasardan** (kill-only kartopu riskine karşı) |
| 10 | Dallanma yapısı: binary tree mi, atlamada bağımsız A/B mi? | Bağımsız seçim öner (bkz. bölüm 5) |
| 11 | Oyun adı (evrim evreninde) | Eraclash kalabilir; Türkçe ad açık |
