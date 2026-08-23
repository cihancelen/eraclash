# Eraclash

Age of War'ın 3 dakikalık, deterministik, evrim temalı modern hali. Tasarım: [GDD.md](GDD.md).

## Yapı

```
sim/       Rust — deterministik sim çekirdeği (20 tick/sn, tamsayı aritmetiği, RNG'siz çekirdek)
sim-wasm/  wasm-bindgen köprüsü (JSON snapshot API)
web/       Vite + TypeScript + PixiJS client (placeholder geometri, vs AI)
```

Sim render'ı bilmez; client sadece snapshot okur ve `(tick, oyuncu, komut)` gönderir.
Komut seti: `Spawn(slot)`, `Age(A|B)`, `Event` — üç komut, tüm oyun bu.

## Çalıştırma

```bash
# testler (determinism dahil: kayıt → replay → hash karşılaştırması)
cargo test -p eraclash-sim

# denge telemetrisi: 200 bot maçı
cargo run -p eraclash-sim --example stats --release

# tek maç izi
cargo run -p eraclash-sim --example trace --release -- 5

# oyun (wasm build + dev server)
cd web && npm install && npm run dev
```

## Kontroller

| Girdi | Eylem |
|---|---|
| İlk 3 buton / `1` `2` `3` | Birim bas (Tank / Hücum / Menzil) |
| Evrim A/B / `q` `w` | Çağ atla (dal seçimi) — 3 sn savunmasız metamorfoz |
| Olay / `e` | Dal olayı (maç başına 2, 60 sn cooldown, 1 sn telegraf) |

## MVP durumu (Faz 0)

- [x] Sim: 4 çağ × 2 dal, 21 birim, otomatik savunma organı, 6 olay, sudden death (3:00), hard cap (5:00)
- [x] Determinism testi (kayıt/replay hash)
- [x] Web client: HUD, vs AI, sonuç ekranı, "bir maç daha"
- [x] 3 zorluk seviyesi — bot hile yapmaz, karar kalitesiyle ölçeklenir
      (telemetri: normal-kolay 196-4, zor-normal 118-75)
- [x] Native vs wasm hash karşılaştırması (`cd web && npm run check:determinism`, CI'da da koşar)
- [x] Ses (Faz 1'den öne alındı): WebAudio sentezi — rol bazlı vuruşlar, çağla
      katmanlanan müzik, SD'de tempo artışı, kalıcı mute
- [x] Yerel hayalet maç (Faz 1'den öne alındı): kazandığın maçın input kaydına
      karşı oyna — sadece galibiyet kaydedilir, hayalet tepki veremez (GDD 9).
      Sunucu havuzu + eşleştirme Faz 1'de.
- [ ] Playtest kalibrasyonu ("üç kişi 10'ar maç, 'bir daha' diyor mu?")
