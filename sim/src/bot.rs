//! Deterministik bot. Sim'in dışında yaşar: durumu okur, komut önerir.
//! Ürettiği komutlar sıradan input'tur — replay/ghost aynı input listesinden geçer.
//!
//! Zorluk hile ile değil karar kalitesiyle ölçeklenir: bot hiçbir gizli bilgiye
//! ya da kaynak avantajına sahip değildir; sadece daha sık/isabetli düşünür.

use crate::data::*;
use crate::rng::Rng;
use crate::{Cmd, MatchResult, Sim};

#[derive(Copy, Clone, Debug)]
pub struct BotProfile {
    pub think_period: u32,        // kaç tick'te bir karar anı
    pub act_pct: u64,             // karar anında harekete geçme olasılığı (%)
    pub counter_pct: u64,         // kontra isabet oranı (%, aksi halde rastgele slot)
    pub event_pct: u64,           // olay kullanma isteği (%)
    pub event_min_enemies: usize, // olay için sahadaki asgari rakip birim
    pub desperate_age: bool,      // üs yarı candayken riskli çağ atlaması yapar mı
    pub smart: bool,              // kompozisyon kontrası + olaya türe özel zamanlama
}

pub const EASY: BotProfile = BotProfile {
    think_period: 20,
    act_pct: 55,
    counter_pct: 30,
    event_pct: 25,
    event_min_enemies: 4,
    desperate_age: false,
    smart: false,
};

pub const NORMAL: BotProfile = BotProfile {
    think_period: 8,
    act_pct: 85,
    counter_pct: 75,
    event_pct: 55,
    event_min_enemies: 3,
    desperate_age: true,
    smart: false,
};

pub const HARD: BotProfile = BotProfile {
    think_period: 3,
    act_pct: 100,
    counter_pct: 100,
    event_pct: 85,
    event_min_enemies: 2,
    desperate_age: true,
    smart: true,
};

pub fn profile(level: u8) -> BotProfile {
    match level {
        0 => EASY,
        2 => HARD,
        _ => NORMAL,
    }
}

pub fn bot_cmd(sim: &Sim, p: u8, rng: &mut Rng, prof: &BotProfile) -> Option<Cmd> {
    if sim.result != MatchResult::Ongoing {
        return None;
    }
    let t = sim.tick;
    // karar temposu (oyuncular farklı fazda düşünsün)
    if t % prof.think_period != (p as u32 * 2) % prof.think_period {
        return None;
    }
    if rng.range(100) >= prof.act_pct {
        return None; // bu karar anını pas geç
    }
    let ps = &sim.players[p as usize];
    if ps.is_morphing(t) {
        return None;
    }
    let my_units = sim.field_count(p);
    let enemy: Vec<_> = sim.units.iter().filter(|u| u.owner != p).collect();

    // tehdit: rakip birim benim üçte birimde mi
    let threatened = enemy.iter().any(|u| {
        if p == 0 {
            u.x < LANE_LEN / 3
        } else {
            u.x > 2 * LANE_LEN / 3
        }
    });

    // olay: rakip kalabalıksa ve hazırsa; akıllı bot türe özel zamanlar
    if let Some(branch) = ps.branch {
        let ready = ps.event_uses > 0 && t >= ps.event_ready_at && ps.event_pending.is_none();
        if ready && rng.range(100) < prof.event_pct {
            let good = if prof.smart {
                match event_for(ps.age, branch) {
                    // AoE: bölgede yeterli hedef olsun
                    Some(EventKind::SpikeStorm) => enemy
                        .iter()
                        .filter(|u| u.x >= LANE_LEN / 3 && u.x <= 2 * LANE_LEN / 3)
                        .count()
                        >= 3,
                    Some(EventKind::AcidCloud) => {
                        let (from, to) = if p == 0 { (LANE_LEN - 3_000, LANE_LEN) } else { (0, 3_000) };
                        enemy.iter().filter(|u| u.x >= from && u.x <= to).count() >= 2
                    }
                    // Kabuk: kalabalığa dalarken; Sürü: iterken; Yumurtlama: yer varken
                    Some(EventKind::Shell) => enemy.len() >= my_units.max(2),
                    Some(EventKind::Haste) => my_units >= 3,
                    Some(EventKind::SpawnBurst) => my_units <= MAX_FIELD_UNITS - 3,
                    Some(EventKind::Parasite) => true,
                    None => false,
                }
            } else {
                enemy.len() >= prof.event_min_enemies
            };
            if good {
                return Some(Cmd::Event);
            }
        }
    }

    // organ alımı: boş yuva varsa ve birim basmaya yetecek rezervin üstünde
    // birikim varsa. Tehdit altında savunma, rahatken eko önceliklidir.
    if let Some(_slot) = ps.free_organ_slot() {
        let reserve = 200_000i64; // 200 Besin rezerv: market ordu basmayı boğmasın
        let prefs: [Organ; 4] = if threatened || enemy.len() > my_units + 1 {
            [Organ::AcidGland, Organ::SpikeShell, Organ::ThickMembrane, Organ::Digest]
        } else {
            [Organ::Digest, Organ::Pheromone, Organ::AcidGland, Organ::Regen]
        };
        for o in prefs {
            if ps.has_organ(o) {
                continue;
            }
            if ps.gold_milli >= organ_cost(o) as i64 * 1000 + reserve && rng.range(100) < 70 {
                return Some(Cmd::Buy(o));
            }
            break; // sadece öncelikli organ için biriktir
        }
    }

    // çağ atlama: DNA yetiyorsa ve an güvenliyse.
    // Çaresizlik: üs HP yarının altındaysa riski göze al — %15 iyileşme + güçlü birimler.
    let desperate = prof.desperate_age && ps.base_hp < BASE_MAX_HP / 2;
    let safe_moment = (!threatened && my_units >= enemy.len().min(3)) || desperate;
    if ps.age < MAX_AGE && ps.dna >= age_up_cost(ps.age) && safe_moment {
        let b = if rng.range(2) == 0 { Branch::A } else { Branch::B };
        return Some(Cmd::Age(b));
    }

    // birim bas: kontra hedefi — akıllı bot rakip ordunun en kalabalık rolünü,
    // diğerleri bana en yakın birimin rolünü kontralar (isabet profile bağlı)
    if ps.queue.is_none() && my_units < MAX_FIELD_UNITS {
        let target_role = if prof.smart {
            let mut counts = [0usize; 3]; // Tank, Melee, Ranged
            for u in &enemy {
                counts[match u.role {
                    Role::Tank => 0,
                    Role::Melee => 1,
                    Role::Ranged => 2,
                }] += 1;
            }
            if enemy.is_empty() {
                None
            } else {
                let best = (0..3).max_by_key(|&i| (counts[i], 2 - i)).unwrap();
                Some([Role::Tank, Role::Melee, Role::Ranged][best])
            }
        } else {
            enemy
                .iter()
                .min_by_key(|u| {
                    let d = if p == 0 { u.x } else { LANE_LEN - u.x };
                    (d, u.id)
                })
                .map(|u| u.role)
        };
        let slot: u8 = match target_role {
            Some(role) if rng.range(100) < prof.counter_pct => match role {
                Role::Tank => 2,   // Menzil, Tank'ı yener
                Role::Ranged => 1, // Hücum, Menzil'i yener
                Role::Melee => 0,  // Tank, Hücum'u yener
            },
            _ => rng.range(3) as u8,
        };
        let def = unit_def(ps.age, ps.branch, slot);
        if ps.gold_milli >= def.cost as i64 * 1000 {
            return Some(Cmd::Spawn(slot));
        }
    }
    None
}
