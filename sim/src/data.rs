//! Oyun verisi: birim tanımları, çağ/dal tabloları, olaylar.
//! Tamamı tamsayı aritmetiği — float yok. Konumlar/menziller milli-birim,
//! hızlar milli-birim/tick, süreler tick (20 tick = 1 sn).

use serde::{Deserialize, Serialize};

#[derive(Copy, Clone, PartialEq, Eq, Debug, Serialize, Deserialize)]
pub enum Role {
    Tank,
    Melee,  // Hücum
    Ranged, // Menzil
}

#[derive(Copy, Clone, PartialEq, Eq, Debug, Serialize, Deserialize)]
pub enum Branch {
    A,
    B,
}

#[derive(Copy, Clone, PartialEq, Eq, Debug, Serialize, Deserialize)]
pub enum EventKind {
    Shell,      // Kabuk Kapanışı: 5 sn kendi birimlerin hasar almaz
    Haste,      // Sürü İçgüdüsü: 3 sn hız ×2
    SpikeStorm, // Diken Fırtınası: şeridin orta üçte birine alan hasarı
    Parasite,   // Parazit: rakibin 5 sn pasif geliri sana akar
    AcidCloud,  // Asit Bulutu: rakip yuva önündeki birimlere büyük hasar
    SpawnBurst, // Yumurtlama: 3 birim ücretsiz anında
}

// --- Sabitler ---
pub const TICKS_PER_SEC: u32 = 20;
pub const LANE_LEN: i32 = 12_000;
pub const MAX_FIELD_UNITS: usize = 8; // nüfus limiti / taraf
pub const UNIT_SPACING: i32 = 350;
pub const BASE_MAX_HP: i32 = 1000;
pub const MAX_AGE: u8 = 4; // MVP: 4 çağ
pub const MORPH_TICKS: u32 = 60; // çağ atlama 3 sn savunmasız
pub const MORPH_HEAL: i32 = BASE_MAX_HP * 15 / 100;
pub const SUDDEN_DEATH_TICK: u32 = 3 * 60 * TICKS_PER_SEC; // 3:00
pub const SD_PULSE_TICKS: u32 = 10 * TICKS_PER_SEC; // 10 sn'de bir
pub const SD_PULSE_DMG_STEP: i32 = 15; // her pulse 15 artar: 15, 30, 45...
pub const HARD_CAP_TICK: u32 = 5 * 60 * TICKS_PER_SEC; // 5:00
pub const TIEBREAK_WINDOW: u32 = 30 * TICKS_PER_SEC; // son 30 sn hasarı
pub const EVENT_USES: u8 = 2;
pub const EVENT_CD_TICKS: u32 = 60 * TICKS_PER_SEC;
pub const EVENT_TELEGRAPH_TICKS: u32 = TICKS_PER_SEC; // 1 sn telegraf
pub const TURRET_RANGE: i32 = 2_400;
pub const TURRET_PERIOD: u32 = 20;
pub const COUNTER_NUM: i32 = 135; // rol avantajı: ×1.35 (%65-35 bandı)
pub const KILL_GOLD_PCT: i64 = 20; // kill bonusu: maliyetin %20'si
pub const BASE_DNA_DIV: i64 = 4; // üsse hasar → DNA'nın 1/4'ü

#[derive(Copy, Clone, Debug, Serialize)]
pub struct UnitDef {
    pub name: &'static str,
    pub role: Role,
    pub cost: i32,  // Besin (altın), tam sayı
    pub train: u32, // basma süresi, tick
    pub hp: i32,
    pub dmg: i32,
    pub range: i32, // milli-birim
    pub speed: i32, // milli-birim / tick
    pub period: u32, // saldırı aralığı, tick
    pub multihit: u8, // tek vuruşta hedef sayısı (Zehirliler: 2)
}

/// (çağ, dal, slot) → birim tanımı. Slotlar sabit rol sırası: Tank, Hücum, Menzil.
/// Çağ ölçeklemesi + dal kimliği çarpanları; tamamı tamsayı.
pub fn unit_def(age: u8, branch: Option<Branch>, slot: u8) -> UnitDef {
    let role = [Role::Tank, Role::Melee, Role::Ranged][(slot as usize) % 3];
    // basma süreleri kısa tutulur: "bir birim daha" temposu (playtest geri bildirimi —
    // uzun kuyruk AoW hissini öldürüyordu)
    let (mut cost, mut train, mut hp, mut dmg, range0, mut speed, period) = match role {
        Role::Tank => (160, 30u32, 140, 7, 350, 30, 20u32),
        Role::Melee => (120, 20, 70, 13, 350, 42, 16),
        Role::Ranged => (140, 24, 55, 9, 2_600, 34, 24),
    };
    let mut range = range0;
    let mut multihit = 1u8;

    let mut a = 1u8;
    while a < age {
        hp = hp * 160 / 100;
        dmg = dmg * 160 / 100;
        cost = cost * 140 / 100;
        a += 1;
    }

    if let Some(b) = branch {
        match (age, b) {
            (2, Branch::A) => { hp = hp * 130 / 100; speed = speed * 85 / 100; } // Kabuklular
            (2, Branch::B) => { cost = cost * 80 / 100; hp = hp * 80 / 100; speed = speed * 125 / 100; } // Sürüngenler
            (3, Branch::A) => { hp = hp * 110 / 100; if role == Role::Ranged { range = range * 135 / 100; } } // Dikenliler
            (3, Branch::B) => { speed = speed * 120 / 100; dmg = dmg * 115 / 100; } // Yırtıcılar
            (4, Branch::A) => { dmg = dmg * 90 / 100; multihit = 2; } // Zehirliler
            (4, Branch::B) => { cost = cost * 75 / 100; train = train * 80 / 100; hp = hp * 85 / 100; } // Koloni
            _ => {}
        }
    }

    UnitDef { name: unit_name(age, branch, slot), role, cost, train, hp, dmg, range, speed, period, multihit }
}

fn unit_name(age: u8, branch: Option<Branch>, slot: u8) -> &'static str {
    match (age, branch, slot % 3) {
        (1, _, 0) => "Trilobit",
        (1, _, 1) => "Yüzgeçli",
        (1, _, 2) => "Fıskiye",
        (2, Some(Branch::A), 0) => "Zırhlı Yengeç",
        (2, Some(Branch::A), 1) => "Kıskaç",
        (2, Some(Branch::A), 2) => "Dikenatar",
        (2, Some(Branch::B), 0) => "Kayasırtı",
        (2, Some(Branch::B), 1) => "Komodo",
        (2, Some(Branch::B), 2) => "Tükürükçü",
        // isimler üretilen sanata uyduruldu (sanat kazandı — yeniden üretim pahalı)
        (3, Some(Branch::A), 0) => "Oklu Dev",
        (3, Some(Branch::A), 1) => "Dikenkaplan",
        (3, Some(Branch::A), 2) => "Kozapüskürten",
        (3, Some(Branch::B), 0) => "Kaya Kartalı",
        (3, Some(Branch::B), 1) => "Pençegaga",
        (3, Some(Branch::B), 2) => "Hava Mantarı",
        (4, Some(Branch::A), 0) => "Denizgölgesi",
        (4, Some(Branch::A), 1) => "Zehirpençe",
        (4, Some(Branch::A), 2) => "Plazma Atar",
        (4, Some(Branch::B), 0) => "Kraliçe Muhafızı",
        (4, Some(Branch::B), 1) => "Asker Karınca",
        (4, Some(Branch::B), 2) => "Eşekarısı",
        _ => "???",
    }
}

pub fn branch_name(age: u8, branch: Branch) -> &'static str {
    match (age, branch) {
        (2, Branch::A) => "Kabuklular",
        (2, Branch::B) => "Sürüngenler",
        (3, Branch::A) => "Dikenliler",
        (3, Branch::B) => "Kanatlılar",
        (4, Branch::A) => "Hibritler",
        (4, Branch::B) => "Koloni",
        _ => "Sular",
    }
}

/// Pasif gelir, milli-Besin / tick. (çağ 1..=4)
pub fn age_income_milli(age: u8) -> i64 {
    [0, 2_000, 2_750, 3_750, 5_000][age.min(4) as usize]
}

/// Mevcut çağdan bir sonrakine geçiş DNA maliyeti.
pub fn age_up_cost(current_age: u8) -> i64 {
    [0, 900, 2_200, 4_200][current_age.min(3) as usize]
}

/// Savunma organı (turret) vuruş hasarı — 2 slotun toplamı.
pub fn turret_dmg(age: u8) -> i32 {
    [0, 10, 15, 22, 32][age.min(4) as usize]
}

/// Dalın çağ olayı. Çağ 1'in olayı yok.
pub fn event_for(age: u8, branch: Branch) -> Option<EventKind> {
    match (age, branch) {
        (2, Branch::A) => Some(EventKind::Shell),
        (2, Branch::B) => Some(EventKind::Haste),
        (3, Branch::A) => Some(EventKind::SpikeStorm),
        (3, Branch::B) => Some(EventKind::Parasite),
        (4, Branch::A) => Some(EventKind::AcidCloud),
        (4, Branch::B) => Some(EventKind::SpawnBurst),
        _ => None,
    }
}

// --- Organlar (savunma/eko marketi) ---
// Otomatik turret yok: savunma ve eko güçlendirmeleri Besin'le satın alınan,
// maç boyunca sabit organlardır. 2 yuva; kopya organ alınamaz; rakibe görünür.

#[derive(Copy, Clone, PartialEq, Eq, Debug, Serialize, Deserialize)]
pub enum Organ {
    AcidGland,     // Asit Bezesi: menzilli savunma (eski turret'in seçilebilir hali)
    SpikeShell,    // Diken Kabuğu: yuvaya yaklaşana temas hasarı + yavaşlatma
    Digest,        // Sindirim Odası: pasif gelir +%20
    Pheromone,     // Feromon Bezi: basma süresi -%25
    ThickMembrane, // Kalın Zar: yuvaya birim hasarı -%25 (SD hasarına işlemez)
    Regen,         // Yenileyici Doku: yuva 2 HP/sn yeniler
}

pub const ALL_ORGANS: [Organ; 6] = [
    Organ::AcidGland,
    Organ::SpikeShell,
    Organ::Digest,
    Organ::Pheromone,
    Organ::ThickMembrane,
    Organ::Regen,
];

pub const ORGAN_SLOTS: usize = 2;

pub fn organ_cost(o: Organ) -> i32 {
    match o {
        Organ::AcidGland => 280,
        Organ::SpikeShell => 240,
        Organ::Digest => 320,
        Organ::Pheromone => 300,
        Organ::ThickMembrane => 300,
        Organ::Regen => 260,
    }
}

pub const SPIKE_RANGE: i32 = 1_400;
pub const SPIKE_PERIOD: u32 = 20;
pub fn spike_dmg(age: u8) -> i32 {
    [0, 6, 9, 13, 18][age.min(4) as usize]
}
pub const REGEN_PER_SEC: i32 = 2;

/// Rol avantajı: Tank > Hücum > Menzil > Tank.
pub fn beats(attacker: Role, defender: Role) -> bool {
    matches!(
        (attacker, defender),
        (Role::Tank, Role::Melee) | (Role::Melee, Role::Ranged) | (Role::Ranged, Role::Tank)
    )
}
