//! Kaba denge telemetrisi: zorluk eşleşmeleri, 200'er maç.
//! `cargo run -p eraclash-sim --example stats --release`

use eraclash_sim::bot::{bot_cmd, profile, BotProfile};
use eraclash_sim::*;

fn run(seed: u64, p0: &BotProfile, p1: &BotProfile) -> (MatchResult, u32) {
    let mut sim = Sim::new();
    let mut rngs = [Rng::new(seed), Rng::new(seed * 31 + 7)];
    let profs = [p0, p1];
    while sim.result == MatchResult::Ongoing && sim.tick <= HARD_CAP_TICK + 1 {
        let mut cmds = Vec::new();
        for p in 0..2u8 {
            if let Some(c) = bot_cmd(&sim, p, &mut rngs[p as usize], profs[p as usize]) {
                cmds.push((p, c));
            }
        }
        sim.step(&cmds);
    }
    (sim.result, sim.tick)
}

fn matchup(name: &str, l0: u8, l1: u8) {
    let (mut w0, mut w1, mut draw) = (0, 0, 0);
    let mut total_ticks = 0u64;
    let (p0, p1) = (profile(l0), profile(l1));
    for seed in 1..=200u64 {
        let (r, t) = run(seed, &p0, &p1);
        match r {
            MatchResult::Win(0) => w0 += 1,
            MatchResult::Win(1) => w1 += 1,
            _ => draw += 1,
        }
        total_ticks += t as u64;
    }
    println!(
        "{name:<16} | P0 {w0:>3} | P1 {w1:>3} | Berabere {draw:>3} | ort. {:>5.1} sn",
        total_ticks as f64 / 200.0 / TICKS_PER_SEC as f64
    );
}

fn main() {
    matchup("normal-normal", 1, 1);
    matchup("zor-kolay", 2, 0);
    matchup("normal-kolay", 1, 0);
    matchup("zor-normal", 2, 1);
}
