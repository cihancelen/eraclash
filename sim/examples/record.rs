//! Determinizm fikstürü üretir: N bot maçının input listesi + final hash, JSON.
//! Node tarafı aynı inputları wasm'da oynatıp hash'i karşılaştırır.
//! `cargo run -p eraclash-sim --example record --release`

use eraclash_sim::bot::{bot_cmd, NORMAL};
use eraclash_sim::*;

#[derive(serde::Serialize)]
struct Rec {
    seed: u64,
    steps: usize,
    inputs: Vec<(u32, u8, Cmd)>,
    hash: String,
}

fn main() {
    let mut recs = Vec::new();
    for seed in 1..=10u64 {
        let mut sim = Sim::new();
        let mut rngs = [Rng::new(seed), Rng::new(seed * 31 + 7)];
        let mut inputs = Vec::new();
        let mut steps = 0usize;
        while sim.result == MatchResult::Ongoing && sim.tick <= HARD_CAP_TICK + 1 {
            let mut cmds = Vec::new();
            for p in 0..2u8 {
                if let Some(c) = bot_cmd(&sim, p, &mut rngs[p as usize], &NORMAL) {
                    inputs.push((sim.tick, p, c));
                    cmds.push((p, c));
                }
            }
            sim.step(&cmds);
            steps += 1;
        }
        recs.push(Rec { seed, steps, inputs, hash: format!("{:016x}", sim.state_hash()) });
    }
    println!("{}", serde_json::to_string(&recs).unwrap());
}
