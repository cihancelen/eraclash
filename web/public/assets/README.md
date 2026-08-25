# Sprite teslim şeması

Her varlık **ayrı, transparan arka planlı PNG** olarak buraya konur. Dosya
adı/konumu tutarsa motor otomatik kullanır; eksik olanlar prosedürel çizimle
devam eder (karışık mod sorunsuz çalışır). Boyut serbest (512–1024 önerilir);
motor ölçekler. Yön: **sağa bakan** (sol taraf motor tarafından aynalanır).

## Birimler → `units/<çağdal>/<rol>.png`

| Klasör | tank.png | melee.png | ranged.png |
|---|---|---|---|
| `units/1/`  | Trilobit | Yüzgeçli | Fıskiye |
| `units/2A/` | Zırhlı Yengeç | Kıskaç | Dikenatar |
| `units/2B/` | Kayasırtı | Komodo | Tükürükçü |
| `units/3A/` | Oklu Dev | Dikenkaplan | Kozapüskürten |
| `units/3B/` | Kaya Kartalı | Pençegaga | Hava Mantarı |
| `units/4A/` | Denizgölgesi | Zehirpençe | Plazma Atar |
| `units/4B/` | Kraliçe Muhafızı | Asker Karınca | Eşekarısı *(sanat bekleniyor)* |

## Yuvalar → `bases/<çağdal>.png`

`bases/1.png`, `bases/2A.png`, `bases/2B.png`, `bases/3A.png`,
`bases/3B.png`, `bases/4A.png`, `bases/4B.png` *(tümü sanat bekliyor)*

## Organ ikonları → `organs/<ad>.png`

`acid.png` (Asit Bezesi) · `spike.png` (Diken Kabuğu) · `digest.png`
(Sindirim Odası) · `pheromone.png` (Feromon Bezi) · `membrane.png`
(Kalın Zar) · `regen.png` (Yenileyici Doku)

## Notlar

- Kompozit sheet İŞE YARAMAZ (etiketler gömülü) — ChatGPT'den her görseli
  tek tek transparan PNG olarak indirt.
- Sahiplik rengi sprite'a boyanmaz: motor birimin altına takım halkası çizer.
- Zemin şeritleri/projektiller için yol sonra eklenecek; şimdilik birim,
  yuva ve organ öncelikli.
