//! Deterministik bot. Sim'in dışında yaşar: durumu okur, komut önerir.
//! Ürettiği komutlar sıradan input'tur — replay/ghost aynı input listesinden geçer.

use crate::data::*;
use crate::rng::Rng;
use crate::{Cmd, MatchResult, Sim};

pub fn bot_cmd(sim: &Sim, p: u8, rng: &mut Rng) -> Option<Cmd> {
    if sim.result != MatchResult::Ongoing {
        return None;
    }
    let t = sim.tick;
    // kişilik: seed'den türeyen saldırganlık (0..3) — aynileşen ayna maçları kırar
    let aggression = rng.0 % 3;
    // kaba karar temposu: 5 tick'te bir düşün (oyuncular farklı fazda)
    if t % 5 != (p as u32 * 2) % 5 {
        return None;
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

    // olay: rakip kalabalıksa ve hazırsa
    if ps.branch.is_some()
        && ps.event_uses > 0
        && t >= ps.event_ready_at
        && ps.event_pending.is_none()
        && enemy.len() >= (3 - aggression as usize / 2)
        && rng.range(100) < 40 + aggression * 20
    {
        return Some(Cmd::Event);
    }

    // çağ atlama: DNA yetiyorsa ve an güvenliyse (saldırgan bot daha az bekler).
    // Çaresizlik: üs HP yarının altındaysa riski göze al — %15 iyileşme + güçlü birimler.
    let desperate = ps.base_hp < BASE_MAX_HP / 2;
    let safe_units = (enemy.len().min(3)).saturating_sub(aggression as usize / 2);
    let safe_moment = (!threatened && my_units >= safe_units) || desperate;
    if ps.age < MAX_AGE && ps.dna >= age_up_cost(ps.age) && safe_moment {
        let b = if rng.range(2) == 0 { Branch::A } else { Branch::B };
        return Some(Cmd::Age(b));
    }

    // birim bas: rakibin bana en yakın biriminin rolünü kontra et
    if ps.queue.is_none() && my_units < MAX_FIELD_UNITS {
        let front = enemy.iter().min_by_key(|u| {
            let d = if p == 0 { u.x } else { LANE_LEN - u.x };
            (d, u.id)
        });
        let slot: u8 = match front.map(|u| u.role) {
            Some(Role::Tank) => 2,   // Menzil, Tank'ı yener
            Some(Role::Ranged) => 1, // Hücum, Menzil'i yener
            Some(Role::Melee) => 0,  // Tank, Hücum'u yener
            None => rng.range(3) as u8,
        };
        let def = unit_def(ps.age, ps.branch, slot);
        if ps.gold_milli >= def.cost as i64 * 1000 {
            return Some(Cmd::Spawn(slot));
        }
    }
    None
}
