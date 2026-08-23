//! Tek maç izi: 10 sn'de bir cephe durumu.
//! `cargo run -p eraclash-sim --example trace --release`

use eraclash_sim::bot::{bot_cmd, NORMAL};
use eraclash_sim::*;

fn main() {
    let seed: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(5);
    let mut sim = Sim::new();
    let mut rngs = [Rng::new(seed), Rng::new(seed * 31 + 7)];
    while sim.result == MatchResult::Ongoing && sim.tick <= HARD_CAP_TICK + 1 {
        let mut cmds = Vec::new();
        for p in 0..2u8 {
            if let Some(c) = bot_cmd(&sim, p, &mut rngs[p as usize], &NORMAL) {
                cmds.push((p, c));
            }
        }
        sim.step(&cmds);
        if sim.tick % 200 == 0 {
            let front0 = sim.units.iter().filter(|u| u.owner == 0).map(|u| u.x).max();
            let front1 = sim.units.iter().filter(|u| u.owner == 1).map(|u| u.x).min();
            println!(
                "t={:>4} ({:>3}sn) | HP {:>4}/{:<4} | çağ {}/{} | birim {}v{} | cephe {:?}..{:?} | besin {:>4}/{:<4} | dna {:>5}/{:<5}",
                sim.tick,
                sim.tick / TICKS_PER_SEC,
                sim.players[0].base_hp,
                sim.players[1].base_hp,
                sim.players[0].age,
                sim.players[1].age,
                sim.field_count(0),
                sim.field_count(1),
                front0,
                front1,
                sim.players[0].gold_milli / 1000,
                sim.players[1].gold_milli / 1000,
                sim.players[0].dna,
                sim.players[1].dna,
            );
        }
    }
    println!("Sonuç: {:?} @ tick {}", sim.result, sim.tick);
}
