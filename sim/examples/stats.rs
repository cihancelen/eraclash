//! Kaba denge telemetrisi: 200 bot maçının sonucu, süresi, biten çağlar.
//! `cargo run -p eraclash-sim --example stats --release`

use eraclash_sim::bot::bot_cmd;
use eraclash_sim::*;

fn main() {
    let (mut w0, mut w1, mut draw) = (0, 0, 0);
    let mut total_ticks = 0u64;
    let mut sd_matches = 0; // sudden death'e sarkan maç
    let mut age_sum = [0u64; 2];
    for seed in 1..=200u64 {
        let mut sim = Sim::new();
        let mut rngs = [Rng::new(seed), Rng::new(seed * 31 + 7)];
        while sim.result == MatchResult::Ongoing && sim.tick <= HARD_CAP_TICK + 1 {
            let mut cmds = Vec::new();
            for p in 0..2u8 {
                if let Some(c) = bot_cmd(&sim, p, &mut rngs[p as usize]) {
                    cmds.push((p, c));
                }
            }
            sim.step(&cmds);
        }
        match sim.result {
            MatchResult::Win(0) => w0 += 1,
            MatchResult::Win(1) => w1 += 1,
            _ => draw += 1,
        }
        total_ticks += sim.tick as u64;
        if sim.tick >= SUDDEN_DEATH_TICK {
            sd_matches += 1;
        }
        for p in 0..2 {
            age_sum[p] += sim.players[p].age as u64;
        }
    }
    println!("P0 {w0} | P1 {w1} | Berabere {draw}");
    println!("Ortalama süre: {:.1} sn", total_ticks as f64 / 200.0 / TICKS_PER_SEC as f64);
    println!("Sudden death'e sarkan: {sd_matches}/200");
    println!(
        "Maç sonu ort. çağ: P0 {:.2} / P1 {:.2}",
        age_sum[0] as f64 / 200.0,
        age_sum[1] as f64 / 200.0
    );
}
