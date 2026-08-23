//! Determinism testi: bot-vs-bot maç oyna, input'ları kaydet, tekrar oynat,
//! her adımda ve sonda hash birebir tutmalı. GDD 13: "Aynı liste → aynı sonuç."

use eraclash_sim::bot::{bot_cmd, NORMAL};
use eraclash_sim::*;

type InputLog = Vec<(u32, u8, Cmd)>;

/// İki botla maç koştur; (input listesi, tick başına hash listesi, sonuç) döndür.
fn run_bots(seed: u64) -> (InputLog, Vec<u64>, MatchResult) {
    let mut sim = Sim::new();
    let mut rngs = [Rng::new(seed), Rng::new(seed.wrapping_mul(0x9E37).wrapping_add(7))];
    let mut inputs: InputLog = Vec::new();
    let mut hashes = Vec::new();
    while sim.result == MatchResult::Ongoing && sim.tick <= HARD_CAP_TICK + 1 {
        let mut cmds: Vec<(u8, Cmd)> = Vec::new();
        for p in 0..2u8 {
            if let Some(c) = bot_cmd(&sim, p, &mut rngs[p as usize], &NORMAL) {
                inputs.push((sim.tick, p, c));
                cmds.push((p, c));
            }
        }
        sim.step(&cmds);
        hashes.push(sim.state_hash());
    }
    (inputs, hashes, sim.result)
}

/// Kaydedilmiş input'ları temiz bir sim'e tekrar oynat.
fn replay(inputs: &InputLog, steps: usize) -> Vec<u64> {
    let mut sim = Sim::new();
    let mut hashes = Vec::new();
    let mut k = 0usize;
    for _ in 0..steps {
        let t = sim.tick;
        let mut cmds: Vec<(u8, Cmd)> = Vec::new();
        while k < inputs.len() && inputs[k].0 == t {
            cmds.push((inputs[k].1, inputs[k].2));
            k += 1;
        }
        sim.step(&cmds);
        hashes.push(sim.state_hash());
    }
    hashes
}

#[test]
fn replay_hash_matches() {
    for seed in 1..=40u64 {
        let (inputs, hashes, _) = run_bots(seed);
        let replayed = replay(&inputs, hashes.len());
        assert_eq!(hashes.len(), replayed.len(), "seed {seed}: adım sayısı");
        for (i, (a, b)) in hashes.iter().zip(replayed.iter()).enumerate() {
            assert_eq!(a, b, "seed {seed}: tick {i} hash farklı");
        }
    }
}

#[test]
fn same_seed_same_match() {
    for seed in [3u64, 17, 99] {
        let (_, h1, r1) = run_bots(seed);
        let (_, h2, r2) = run_bots(seed);
        assert_eq!(h1.last(), h2.last(), "seed {seed}");
        assert_eq!(r1, r2, "seed {seed}");
    }
}

#[test]
fn every_match_ends() {
    for seed in 1..=40u64 {
        let (_, hashes, result) = run_bots(seed);
        assert_ne!(result, MatchResult::Ongoing, "seed {seed} bitmedi");
        // hard cap + sudden death: maç 5:00'ı (6000 tick) aşamaz
        assert!(hashes.len() <= HARD_CAP_TICK as usize + 2, "seed {seed} çok uzun");
    }
}

#[test]
fn age_up_flow() {
    let mut sim = Sim::new();
    sim.players[0].dna = age_up_cost(1);
    sim.step(&[(0, Cmd::Age(Branch::A))]);
    assert!(sim.players[0].is_morphing(sim.tick));
    assert_eq!(sim.players[0].dna, 0, "DNA harcanmalı");
    for _ in 0..MORPH_TICKS + 1 {
        sim.step(&[]);
    }
    assert_eq!(sim.players[0].age, 2);
    assert_eq!(sim.players[0].branch, Some(Branch::A));
}

#[test]
fn spawn_costs_gold_and_fields_unit() {
    let mut sim = Sim::new();
    let def = unit_def(1, None, 0);
    let before = sim.players[0].gold_milli;
    sim.step(&[(0, Cmd::Spawn(0))]);
    // maliyet düşer, o tick'in geliri eklenir
    assert_eq!(sim.players[0].gold_milli, before - def.cost as i64 * 1000 + age_income_milli(1));
    // kuyruk süresi kadar bekle → birim sahada
    for _ in 0..def.train + 1 {
        sim.step(&[]);
    }
    assert_eq!(sim.field_count(0), 1);
}

#[test]
fn counter_table_is_cyclic() {
    assert!(beats(Role::Tank, Role::Melee));
    assert!(beats(Role::Melee, Role::Ranged));
    assert!(beats(Role::Ranged, Role::Tank));
    assert!(!beats(Role::Melee, Role::Tank));
}
