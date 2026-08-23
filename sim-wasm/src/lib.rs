//! wasm-bindgen köprüsü. Sim çekirdeğine dokunmaz; sadece JSON'la dışarı açar.
//! Oyuncu 0 = insan, oyuncu 1 = bot (client istedikçe).

use eraclash_sim::bot::{bot_cmd, profile, BotProfile};
use eraclash_sim::*;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Game {
    sim: Sim,
    bot_rng: Rng,
    bot_enabled: bool,
    bot_profile: BotProfile,
}

#[wasm_bindgen]
impl Game {
    /// `difficulty`: 0 = kolay, 1 = normal, 2 = zor
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32, bot_enabled: bool, difficulty: u8) -> Game {
        Game {
            sim: Sim::new(),
            bot_rng: Rng::new(seed as u64 + 1),
            bot_enabled,
            bot_profile: profile(difficulty),
        }
    }

    /// Bir tick ilerlet. `player_cmds_json`: oyuncu 0'ın bu tick komutları,
    /// ör. `[{"Spawn":1}]`, `[{"Age":"A"}]`, `["Event"]`.
    pub fn tick(&mut self, player_cmds_json: &str) {
        let mut cmds: Vec<(u8, Cmd)> = Vec::new();
        if let Ok(list) = serde_json::from_str::<Vec<Cmd>>(player_cmds_json) {
            for c in list {
                cmds.push((0, c));
            }
        }
        if self.bot_enabled {
            if let Some(c) = bot_cmd(&self.sim, 1, &mut self.bot_rng, &self.bot_profile) {
                cmds.push((1, c));
            }
        }
        self.sim.step(&cmds);
    }

    /// Ham input listesiyle tick: `[[player, cmd], ...]` — determinizm testi ve
    /// ileride lockstep için (bot devre dışıyken iki oyuncunun inputu dışarıdan gelir).
    pub fn tick_raw(&mut self, cmds_json: &str) {
        let list: Vec<(u8, Cmd)> = serde_json::from_str(cmds_json).unwrap_or_default();
        self.sim.step(&list);
    }

    /// Tüm durum JSON — render sadece bunu okur.
    pub fn snapshot(&self) -> String {
        serde_json::to_string(&self.sim).unwrap_or_else(|_| "{}".into())
    }

    /// Bir oyuncunun güncel 3 slot birim tanımı (buton etiketleri için).
    pub fn slot_defs(&self, player: u8) -> String {
        let ps = &self.sim.players[(player as usize).min(1)];
        let defs: Vec<_> = (0..3u8).map(|s| unit_def(ps.age, ps.branch, s)).collect();
        serde_json::to_string(&defs).unwrap_or_else(|_| "[]".into())
    }

    /// Bir sonraki çağın dal adları + DNA maliyeti: {"a":..,"b":..,"cost":..}
    pub fn age_choices(&self, player: u8) -> String {
        let ps = &self.sim.players[(player as usize).min(1)];
        if ps.age >= MAX_AGE {
            return "null".into();
        }
        let next = ps.age + 1;
        format!(
            "{{\"a\":\"{}\",\"b\":\"{}\",\"cost\":{}}}",
            branch_name(next, Branch::A),
            branch_name(next, Branch::B),
            age_up_cost(ps.age)
        )
    }

    pub fn state_hash(&self) -> String {
        format!("{:016x}", self.sim.state_hash())
    }

    /// Organ marketi kataloğu: [{kind, cost, owned}]
    pub fn market(&self, player: u8) -> String {
        let ps = &self.sim.players[(player as usize).min(1)];
        let items: Vec<serde_json::Value> = ALL_ORGANS
            .iter()
            .map(|&o| {
                serde_json::json!({
                    "kind": o,
                    "cost": organ_cost(o),
                    "owned": ps.has_organ(o),
                })
            })
            .collect();
        serde_json::to_string(&items).unwrap_or_else(|_| "[]".into())
    }
}
