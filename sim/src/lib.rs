//! Eraclash deterministik sim çekirdeği.
//!
//! Kurallar: float yok, HashMap yok, sim çekirdeğinde RNG yok (bot ayrı RNG kullanır).
//! Tek girdi: (tick, oyuncu, komut) listesi. Aynı liste → aynı sonuç.
//! Sim render'ı bilmez; `fx` sadece render'a ipucu olan olay listesidir ve hash'e girmez.

pub mod bot;
pub mod data;
pub mod rng;

pub use data::*;
pub use rng::Rng;

use serde::{Deserialize, Serialize};

#[derive(Copy, Clone, Debug, PartialEq, Serialize, Deserialize)]
pub enum Cmd {
    Spawn(u8),  // slot 0..2
    Age(Branch), // dal seçimiyle çağ atla
    Event,      // çağ olayı
    Buy(Organ), // organ marketi: Besin'le satın al, maç boyunca sabit
}

#[derive(Copy, Clone, Debug, PartialEq, Serialize)]
pub enum MatchResult {
    Ongoing,
    Win(u8),
    Draw,
}

#[derive(Clone, Serialize)]
pub struct Unit {
    pub id: u32,
    pub owner: u8,
    pub age: u8,
    pub branch: Option<Branch>,
    pub slot: u8,
    pub role: Role,
    pub x: i32, // milli-birim, 0 = P0 yuvası, LANE_LEN = P1 yuvası
    pub hp: i32,
    pub max_hp: i32,
    pub cd: u32, // saldırı bekleme, tick
}

#[derive(Clone, Serialize)]
pub struct QueueItem {
    pub slot: u8,
    pub remaining: u32,
}

#[derive(Clone, Serialize)]
pub struct PlayerState {
    pub base_hp: i32,
    pub gold_milli: i64, // Besin ×1000
    pub dna: i64,        // XP: verilen hasardan
    pub age: u8,
    pub branch: Option<Branch>,
    pub morph_until: u32, // 0 = metamorfoz yok; aksi halde bitiş tick'i
    pub pending_branch: Option<Branch>,
    pub queue: Option<QueueItem>,
    pub event_uses: u8,
    pub event_ready_at: u32,
    pub event_pending: Option<(u32, EventKind)>, // (çözülme tick'i, tür) — telegraf
    pub invuln_until: u32,
    pub haste_until: u32,
    pub income_stolen_until: u32, // Parazit: gelirim rakibe akar
    pub turret_cd: u32,           // Asit Bezesi atış beklemesi
    pub spike_cd: u32,            // Diken Kabuğu temas beklemesi
    pub organs: [Option<Organ>; ORGAN_SLOTS],
    pub late_base_dmg: i64, // son 30 sn'de rakip yuvaya verilen hasar (tiebreak)
}

impl PlayerState {
    fn new() -> Self {
        PlayerState {
            base_hp: BASE_MAX_HP,
            gold_milli: 200_000, // açılış Besin'i: 200
            dna: 0,
            age: 1,
            branch: None,
            morph_until: 0,
            pending_branch: None,
            queue: None,
            event_uses: EVENT_USES,
            event_ready_at: 0,
            event_pending: None,
            invuln_until: 0,
            haste_until: 0,
            income_stolen_until: 0,
            turret_cd: 0,
            spike_cd: 0,
            organs: [None; ORGAN_SLOTS],
            late_base_dmg: 0,
        }
    }

    pub fn is_morphing(&self, tick: u32) -> bool {
        self.morph_until > tick
    }

    pub fn has_organ(&self, o: Organ) -> bool {
        self.organs.iter().any(|slot| *slot == Some(o))
    }

    pub fn free_organ_slot(&self) -> Option<usize> {
        self.organs.iter().position(|s| s.is_none())
    }
}

/// Render ve ses için ipuçları — hash'e ve oyun mantığına girmez.
#[derive(Clone, Serialize)]
pub enum Fx {
    Die { x: i32, owner: u8 },
    Aoe { from: i32, to: i32, owner: u8 },
    AgeUp { player: u8, age: u8 },
    EventCast { player: u8, kind: EventKind },
    SdPulse { dmg: i32 },
    Hit { x: i32, role: Role },   // saldıranın rolü: rol bazlı vuruş sesi (GDD 12)
    Spawn { owner: u8 },
    BaseHit { player: u8 },       // hasarı yiyen üs
    OrganBought { player: u8, organ: Organ },
}

#[derive(Clone, Serialize)]
pub struct Sim {
    pub tick: u32,
    pub players: [PlayerState; 2],
    pub units: Vec<Unit>,
    pub next_id: u32,
    pub result: MatchResult,
    pub fx: Vec<Fx>,
}

#[derive(Clone, Copy)]
enum Target {
    Unit(usize),
    Base,
}

impl Sim {
    pub fn new() -> Self {
        Sim {
            tick: 0,
            players: [PlayerState::new(), PlayerState::new()],
            units: Vec::new(),
            next_id: 1,
            result: MatchResult::Ongoing,
            fx: Vec::new(),
        }
    }

    pub fn field_count(&self, p: u8) -> usize {
        self.units.iter().filter(|u| u.owner == p).count()
    }

    /// Bir tick ilerlet. `cmds`: bu tick'te gelen (oyuncu, komut) çiftleri.
    pub fn step(&mut self, cmds: &[(u8, Cmd)]) {
        self.fx.clear();
        if self.result != MatchResult::Ongoing {
            return;
        }
        for &(p, cmd) in cmds {
            if p < 2 {
                self.apply_cmd(p, cmd);
            }
        }
        self.income();
        self.morph_progress();
        self.queue_progress();
        self.resolve_events();
        self.acid_glands();
        self.spike_shells();
        self.units_step();
        self.regen();
        self.sudden_death();
        self.check_result();
        self.tick += 1;
    }

    /// Yenileyici Doku: yuva 2 HP/sn kendini yeniler.
    fn regen(&mut self) {
        if self.tick % TICKS_PER_SEC != 0 {
            return;
        }
        for p in 0..2usize {
            if self.players[p].has_organ(Organ::Regen) && self.players[p].base_hp > 0 {
                self.players[p].base_hp = (self.players[p].base_hp + REGEN_PER_SEC).min(BASE_MAX_HP);
            }
        }
    }

    fn apply_cmd(&mut self, p: u8, cmd: Cmd) {
        let t = self.tick;
        let pi = p as usize;
        match cmd {
            Cmd::Spawn(slot) => {
                let slot = slot % 3;
                let ps = &self.players[pi];
                if ps.is_morphing(t) || ps.queue.is_some() {
                    return;
                }
                let def = unit_def(ps.age, ps.branch, slot);
                let cost_milli = def.cost as i64 * 1000;
                if ps.gold_milli < cost_milli {
                    return;
                }
                // Feromon Bezi: basma süresi -%25
                let train = if ps.has_organ(Organ::Pheromone) { def.train * 75 / 100 } else { def.train };
                let ps = &mut self.players[pi];
                ps.gold_milli -= cost_milli;
                ps.queue = Some(QueueItem { slot, remaining: train });
            }
            Cmd::Age(b) => {
                let ps = &self.players[pi];
                if ps.age >= MAX_AGE || ps.is_morphing(t) {
                    return;
                }
                let cost = age_up_cost(ps.age);
                if ps.dna < cost {
                    return;
                }
                let ps = &mut self.players[pi];
                ps.dna -= cost;
                ps.morph_until = t + MORPH_TICKS;
                ps.pending_branch = Some(b);
            }
            Cmd::Event => {
                let ps = &self.players[pi];
                let Some(branch) = ps.branch else { return };
                let Some(kind) = event_for(ps.age, branch) else { return };
                if ps.event_uses == 0
                    || t < ps.event_ready_at
                    || ps.event_pending.is_some()
                    || ps.is_morphing(t)
                {
                    return;
                }
                let ps = &mut self.players[pi];
                ps.event_uses -= 1;
                ps.event_ready_at = t + EVENT_CD_TICKS;
                ps.event_pending = Some((t + EVENT_TELEGRAPH_TICKS, kind));
                self.fx.push(Fx::EventCast { player: p, kind });
            }
            Cmd::Buy(organ) => {
                let ps = &self.players[pi];
                if ps.is_morphing(t) || ps.has_organ(organ) {
                    return;
                }
                let Some(slot) = ps.free_organ_slot() else { return };
                let cost_milli = organ_cost(organ) as i64 * 1000;
                if ps.gold_milli < cost_milli {
                    return;
                }
                let ps = &mut self.players[pi];
                ps.gold_milli -= cost_milli;
                ps.organs[slot] = Some(organ);
                self.fx.push(Fx::OrganBought { player: p, organ });
            }
        }
    }

    /// Pasif gelir + geri gelme bonusu + Parazit yönlendirmesi.
    fn income(&mut self) {
        let t = self.tick;
        let mut add = [0i64; 2];
        for p in 0..2usize {
            let o = 1 - p;
            let me = &self.players[p];
            let mut base = age_income_milli(me.age);
            if me.has_organ(Organ::Digest) {
                base = base * 120 / 100; // Sindirim Odası
            }
            let deficit = (self.players[o].base_hp - me.base_hp).max(0) as i64;
            // Geride olana %10–25 görünür bonus (eşik: 100 HP fark)
            let bonus_pct = if deficit >= 100 {
                (10 + deficit * 15 / BASE_MAX_HP as i64).min(25)
            } else {
                0
            };
            let inc = base + base * bonus_pct / 100;
            if me.income_stolen_until > t {
                add[o] += inc;
            } else {
                add[p] += inc;
            }
        }
        for p in 0..2usize {
            self.players[p].gold_milli += add[p];
        }
    }

    fn morph_progress(&mut self) {
        let t = self.tick;
        for p in 0..2usize {
            if self.players[p].morph_until != 0 && t >= self.players[p].morph_until {
                let ps = &mut self.players[p];
                ps.morph_until = 0;
                ps.age += 1;
                ps.branch = ps.pending_branch;
                ps.pending_branch = None;
                ps.base_hp = (ps.base_hp + MORPH_HEAL).min(BASE_MAX_HP);
                let age = ps.age;
                self.fx.push(Fx::AgeUp { player: p as u8, age });
            }
        }
    }

    fn queue_progress(&mut self) {
        let t = self.tick;
        for p in 0..2usize {
            if self.players[p].is_morphing(t) {
                continue; // metamorfoz sırasında kuyruk donar
            }
            let field = self.field_count(p as u8);
            let mut spawn: Option<u8> = None;
            if let Some(q) = &mut self.players[p].queue {
                if q.remaining > 0 {
                    q.remaining -= 1;
                }
                if q.remaining == 0 && field < MAX_FIELD_UNITS {
                    spawn = Some(q.slot);
                }
            }
            if let Some(slot) = spawn {
                self.players[p].queue = None;
                self.spawn_unit(p as u8, slot);
            }
        }
    }

    fn spawn_unit(&mut self, owner: u8, slot: u8) {
        let ps = &self.players[owner as usize];
        let (age, branch) = (ps.age, ps.branch);
        let def = unit_def(age, branch, slot);
        let x = if owner == 0 { 300 } else { LANE_LEN - 300 };
        self.fx.push(Fx::Spawn { owner });
        self.units.push(Unit {
            id: self.next_id,
            owner,
            age,
            branch,
            slot,
            role: def.role,
            x,
            hp: def.hp,
            max_hp: def.hp,
            cd: def.period,
        });
        self.next_id += 1;
    }

    fn resolve_events(&mut self) {
        let t = self.tick;
        for p in 0..2usize {
            let Some((rt, kind)) = self.players[p].event_pending else {
                continue;
            };
            if t < rt {
                continue;
            }
            self.players[p].event_pending = None;
            self.resolve_event(p as u8, kind);
        }
    }

    fn resolve_event(&mut self, p: u8, kind: EventKind) {
        let t = self.tick;
        let o = 1 - p as usize;
        match kind {
            EventKind::Shell => self.players[p as usize].invuln_until = t + 5 * TICKS_PER_SEC,
            EventKind::Haste => self.players[p as usize].haste_until = t + 3 * TICKS_PER_SEC,
            EventKind::SpikeStorm => {
                let dmg = 60 * self.players[p as usize].age as i32;
                self.aoe(o as u8, LANE_LEN / 3, 2 * LANE_LEN / 3, dmg, p);
            }
            EventKind::Parasite => {
                self.players[o].income_stolen_until = t + 5 * TICKS_PER_SEC;
            }
            EventKind::AcidCloud => {
                let (from, to) = if p == 0 { (LANE_LEN - 3_000, LANE_LEN) } else { (0, 3_000) };
                let dmg = 80 * self.players[p as usize].age as i32;
                self.aoe(o as u8, from, to, dmg, p);
            }
            EventKind::SpawnBurst => {
                for slot in 0..3u8 {
                    if self.field_count(p) < MAX_FIELD_UNITS {
                        self.spawn_unit(p, slot);
                    }
                }
            }
        }
    }

    /// [from, to] aralığındaki `victim` birimlerine alan hasarı; DNA + kill bonusu `source`'a.
    fn aoe(&mut self, victim: u8, from: i32, to: i32, dmg: i32, source: u8) {
        self.fx.push(Fx::Aoe { from, to, owner: source });
        if self.players[victim as usize].invuln_until > self.tick {
            return;
        }
        let mut dna_gain = 0i64;
        let mut victim_dna = 0i64;
        let mut gold_gain = 0i64;
        for u in self
            .units
            .iter_mut()
            .filter(|u| u.owner == victim && u.x >= from && u.x <= to)
        {
            let applied = dmg.min(u.hp).max(0);
            u.hp -= dmg;
            dna_gain += applied as i64;
            victim_dna += applied as i64 / 2; // evrimsel baskı
            if u.hp <= 0 {
                let cost = unit_def(u.age, u.branch, u.slot).cost;
                gold_gain += cost as i64 * 1000 * KILL_GOLD_PCT / 100;
            }
        }
        self.players[source as usize].dna += dna_gain;
        self.players[victim as usize].dna += victim_dna;
        self.players[source as usize].gold_milli += gold_gain;
        self.remove_dead();
    }

    /// Asit Bezesi: satın alınmışsa menzilli savunma (eski otomatik turret'in
    /// seçilebilir hali). Sudden death ve metamorfozda kapalı.
    fn acid_glands(&mut self) {
        let t = self.tick;
        if t >= SUDDEN_DEATH_TICK {
            return; // sudden death'te savunma organları kapalı
        }
        for p in 0..2usize {
            if !self.players[p].has_organ(Organ::AcidGland) || self.players[p].is_morphing(t) {
                continue;
            }
            if self.players[p].turret_cd > 0 {
                self.players[p].turret_cd -= 1;
                continue;
            }
            let base_x = if p == 0 { 0 } else { LANE_LEN };
            let mut best: Option<(usize, i32, u32)> = None;
            for (i, u) in self.units.iter().enumerate() {
                if u.owner as usize == p {
                    continue;
                }
                let d = (u.x - base_x).abs();
                if d <= TURRET_RANGE && best.map_or(true, |(_, bd, bid)| (d, u.id) < (bd, bid)) {
                    best = Some((i, d, u.id));
                }
            }
            let Some((i, _, _)) = best else { continue };
            let victim_owner = self.units[i].owner as usize;
            if self.players[victim_owner].invuln_until > t {
                continue; // hedef dokunulmaz — atış bekler
            }
            let dmg = turret_dmg(self.players[p].age);
            let (applied, dead, cost, ux) = {
                let u = &mut self.units[i];
                let applied = dmg.min(u.hp).max(0);
                u.hp -= dmg;
                (applied, u.hp <= 0, unit_def(u.age, u.branch, u.slot).cost, u.x)
            };
            if applied > 0 {
                self.fx.push(Fx::Hit { x: ux, role: Role::Ranged });
            }
            // turret hasarı atana DNA vermez (pasif savunma çağ atlamayı beslemesin);
            // hasarı yiyen taraf evrimsel baskı DNA'sını yine alır
            self.players[victim_owner].dna += applied as i64 / 2;
            if dead {
                self.players[p].gold_milli += cost as i64 * 1000 * KILL_GOLD_PCT / 100;
            }
            self.players[p].turret_cd = TURRET_PERIOD;
        }
        self.remove_dead();
    }

    /// Diken Kabuğu: yuvaya yaklaşan düşmanlara periyodik temas hasarı.
    /// (Yavaşlatma etkisi hareket adımında uygulanır.)
    fn spike_shells(&mut self) {
        let t = self.tick;
        if t >= SUDDEN_DEATH_TICK {
            return; // savunma organı: SD'de kapalı
        }
        for p in 0..2usize {
            if !self.players[p].has_organ(Organ::SpikeShell) || self.players[p].is_morphing(t) {
                continue;
            }
            if self.players[p].spike_cd > 0 {
                self.players[p].spike_cd -= 1;
                continue;
            }
            let base_x = if p == 0 { 0 } else { LANE_LEN };
            let dmg = spike_dmg(self.players[p].age);
            let mut gold_gain = 0i64;
            let mut victim_dna = [0i64; 2];
            let mut any = false;
            for u in self.units.iter_mut() {
                if u.owner as usize == p || (u.x - base_x).abs() > SPIKE_RANGE {
                    continue;
                }
                if self.players[u.owner as usize].invuln_until > t {
                    continue;
                }
                let applied = dmg.min(u.hp).max(0);
                u.hp -= dmg;
                any = true;
                victim_dna[u.owner as usize] += applied as i64 / 2; // evrimsel baskı
                if u.hp <= 0 {
                    let cost = unit_def(u.age, u.branch, u.slot).cost;
                    gold_gain += cost as i64 * 1000 * KILL_GOLD_PCT / 100;
                }
            }
            if any {
                self.fx.push(Fx::Hit { x: base_x, role: Role::Melee });
            }
            self.players[p].gold_milli += gold_gain;
            for v in 0..2usize {
                self.players[v].dna += victim_dna[v];
            }
            self.players[p].spike_cd = SPIKE_PERIOD;
        }
        self.remove_dead();
    }

    fn units_step(&mut self) {
        let t = self.tick;
        let n = self.units.len();
        for u in self.units.iter_mut() {
            if u.cd > 0 {
                u.cd -= 1;
            }
        }

        // 1) Hedef seçimi: menzilde düşman varsa saldır (dur), yoksa yürü.
        let mut attacks: Vec<(usize, Target)> = Vec::new();
        let mut attacked = vec![false; n];
        let mut is_moving = vec![false; n];
        for i in 0..n {
            let u = &self.units[i];
            let def = unit_def(u.age, u.branch, u.slot);
            let enemy_base_x = if u.owner == 0 { LANE_LEN } else { 0 };
            let mut in_range: Vec<(usize, i32, u32)> = (0..n)
                .filter(|&j| self.units[j].owner != u.owner)
                .map(|j| (j, (self.units[j].x - u.x).abs(), self.units[j].id))
                .filter(|&(_, d, _)| d <= def.range)
                .collect();
            in_range.sort_by_key(|&(_, d, id)| (d, id));
            let base_in_range = (enemy_base_x - u.x).abs() <= def.range;

            if !in_range.is_empty() || base_in_range {
                if u.cd == 0 {
                    if !in_range.is_empty() {
                        for &(j, _, _) in in_range.iter().take(def.multihit as usize) {
                            attacks.push((i, Target::Unit(j)));
                        }
                    } else {
                        attacks.push((i, Target::Base));
                    }
                    attacked[i] = true;
                }
                // menzilde hedef varken bekler
            } else {
                is_moving[i] = true;
            }
        }

        // 2) Hasar (eşzamanlı): sanal HP üzerinden uygula, DNA overkill'e kırpılır.
        let mut vhp: Vec<i32> = self.units.iter().map(|u| u.hp).collect();
        let mut base_hit = [0i32; 2];
        let mut dna_gain = [0i64; 2];
        let mut gold_gain = [0i64; 2];
        let mut late_dmg = [0i64; 2];
        let mut hit_fx: Vec<Fx> = Vec::new();
        for &(i, tgt) in &attacks {
            let a = &self.units[i];
            let def = unit_def(a.age, a.branch, a.slot);
            let ao = a.owner as usize;
            match tgt {
                Target::Unit(j) => {
                    let d = &self.units[j];
                    if self.players[d.owner as usize].invuln_until > t {
                        continue;
                    }
                    let mut dmg = def.dmg;
                    if beats(a.role, d.role) {
                        dmg = dmg * COUNTER_NUM / 100;
                    }
                    let was_alive = vhp[j] > 0;
                    let applied = dmg.min(vhp[j]).max(0);
                    vhp[j] -= dmg;
                    if applied > 0 {
                        hit_fx.push(Fx::Hit { x: d.x, role: a.role });
                    }
                    dna_gain[ao] += applied as i64;
                    // evrimsel baskı: alınan hasar da (yarım oranda) DNA verir —
                    // ordusu silinen taraf çağa kilitlenmesin (anti-snowball)
                    dna_gain[d.owner as usize] += applied as i64 / 2;
                    if was_alive && vhp[j] <= 0 {
                        let cost = unit_def(d.age, d.branch, d.slot).cost;
                        gold_gain[ao] += cost as i64 * 1000 * KILL_GOLD_PCT / 100;
                    }
                }
                Target::Base => {
                    let victim = 1 - ao;
                    hit_fx.push(Fx::BaseHit { player: victim as u8 });
                    base_hit[victim] += def.dmg;
                    dna_gain[ao] += def.dmg as i64 / BASE_DNA_DIV;
                    if t + TIEBREAK_WINDOW >= HARD_CAP_TICK {
                        late_dmg[ao] += def.dmg as i64;
                    }
                }
            }
        }
        for i in 0..n {
            self.units[i].hp = self.units[i].hp.min(vhp[i]);
            if attacked[i] {
                let u = &self.units[i];
                let period = unit_def(u.age, u.branch, u.slot).period;
                self.units[i].cd = period;
            }
        }
        self.fx.append(&mut hit_fx);
        for p in 0..2usize {
            // Kalın Zar: birim hasarı -%25 (SD pulse'ına işlemez)
            if self.players[p].has_organ(Organ::ThickMembrane) {
                base_hit[p] = base_hit[p] * 75 / 100;
            }
            self.players[p].base_hp -= base_hit[p];
            self.players[p].dna += dna_gain[p];
            self.players[p].gold_milli += gold_gain[p];
            self.players[p].late_base_dmg += late_dmg[p];
        }
        self.remove_dead();

        // 3) Hareket. Dost birimler birbirini BLOKLAMAZ: bloklama, öne geçen bir
        // menzilcinin tüm orduyu kendi azami menzilinde kilitlemesine yol açıyordu
        // (kalıcı stalemate). Yığılmayı render ayrıştırır; sim'de serbest geçiş.
        let n2 = self.units.len();
        for i in 0..n2 {
            let u = &self.units[i];
            let def = unit_def(u.age, u.branch, u.slot);
            let enemy_base_x = if u.owner == 0 { LANE_LEN } else { 0 };
            let any_in_range = self
                .units
                .iter()
                .any(|v| v.owner != u.owner && (v.x - u.x).abs() <= def.range);
            let base_in_range = (enemy_base_x - u.x).abs() <= def.range;
            if any_in_range || base_in_range {
                continue; // menzilde hedef varken durur
            }
            let owner = u.owner;
            let dir: i32 = if owner == 0 { 1 } else { -1 };
            let haste = self.players[owner as usize].haste_until > t;
            let mut sp = if haste { def.speed * 2 } else { def.speed };
            // Diken Kabuğu: rakip yuvanın dikenli bölgesinde yavaşlarsın
            let foe = 1 - owner as usize;
            let foe_base_x = if foe == 0 { 0 } else { LANE_LEN };
            if self.players[foe].has_organ(Organ::SpikeShell)
                && !self.players[foe].is_morphing(t)
                && t < SUDDEN_DEATH_TICK
                && (u.x - foe_base_x).abs() <= SPIKE_RANGE
            {
                sp /= 2;
            }
            let new_x = (u.x + dir * sp).clamp(0, LANE_LEN);
            self.units[i].x = new_x;
        }
    }

    fn remove_dead(&mut self) {
        let fx = &mut self.fx;
        self.units.retain(|u| {
            if u.hp <= 0 {
                fx.push(Fx::Die { x: u.x, owner: u.owner });
                false
            } else {
                true
            }
        });
    }

    fn sudden_death(&mut self) {
        let t = self.tick;
        if t < SUDDEN_DEATH_TICK {
            return;
        }
        let elapsed = t - SUDDEN_DEATH_TICK;
        if elapsed % SD_PULSE_TICKS == 0 {
            let idx = (elapsed / SD_PULSE_TICKS + 1) as i32;
            let dmg = SD_PULSE_DMG_STEP * idx;
            for p in 0..2usize {
                self.players[p].base_hp -= dmg;
            }
            self.fx.push(Fx::SdPulse { dmg });
        }
    }

    fn check_result(&mut self) {
        if self.result != MatchResult::Ongoing {
            return;
        }
        let h0 = self.players[0].base_hp;
        let h1 = self.players[1].base_hp;
        if h0 <= 0 || h1 <= 0 {
            self.result = if h0 <= 0 && h1 <= 0 {
                match h0.cmp(&h1) {
                    core::cmp::Ordering::Greater => MatchResult::Win(0),
                    core::cmp::Ordering::Less => MatchResult::Win(1),
                    core::cmp::Ordering::Equal => self.late_dmg_tiebreak(),
                }
            } else if h0 <= 0 {
                MatchResult::Win(1)
            } else {
                MatchResult::Win(0)
            };
            return;
        }
        if self.tick >= HARD_CAP_TICK {
            self.result = match h0.cmp(&h1) {
                core::cmp::Ordering::Greater => MatchResult::Win(0),
                core::cmp::Ordering::Less => MatchResult::Win(1),
                core::cmp::Ordering::Equal => self.late_dmg_tiebreak(),
            };
        }
    }

    /// Eşitlik bozucu: son 30 sn'de rakip yuvaya daha çok hasar veren kazanır.
    fn late_dmg_tiebreak(&self) -> MatchResult {
        let l0 = self.players[0].late_base_dmg;
        let l1 = self.players[1].late_base_dmg;
        match l0.cmp(&l1) {
            core::cmp::Ordering::Greater => MatchResult::Win(0),
            core::cmp::Ordering::Less => MatchResult::Win(1),
            core::cmp::Ordering::Equal => MatchResult::Draw,
        }
    }

    /// FNV-1a durum hash'i — determinism testi ve lockstep doğrulaması için.
    /// `fx` bilinçli olarak dahil değildir (sadece render ipucu).
    pub fn state_hash(&self) -> u64 {
        const PRIME: u64 = 0x0000_0100_0000_01B3;
        let mut h = 0xcbf2_9ce4_8422_2325u64;
        let mut mix = |v: u64| {
            h ^= v;
            h = h.wrapping_mul(PRIME);
        };
        mix(self.tick as u64);
        mix(self.next_id as u64);
        mix(match self.result {
            MatchResult::Ongoing => 0,
            MatchResult::Win(p) => 1 + p as u64,
            MatchResult::Draw => 9,
        });
        for ps in &self.players {
            mix(ps.base_hp as u64);
            mix(ps.gold_milli as u64);
            mix(ps.dna as u64);
            mix(ps.age as u64);
            mix(branch_code(ps.branch));
            mix(ps.morph_until as u64);
            mix(branch_code(ps.pending_branch));
            match &ps.queue {
                Some(q) => {
                    mix(1 + q.slot as u64);
                    mix(q.remaining as u64);
                }
                None => mix(0),
            }
            mix(ps.event_uses as u64);
            mix(ps.event_ready_at as u64);
            match &ps.event_pending {
                Some((rt, k)) => {
                    mix(*rt as u64);
                    mix(1 + *k as u64);
                }
                None => mix(0),
            }
            mix(ps.invuln_until as u64);
            mix(ps.haste_until as u64);
            mix(ps.income_stolen_until as u64);
            mix(ps.turret_cd as u64);
            mix(ps.spike_cd as u64);
            for o in &ps.organs {
                mix(match o {
                    None => 0,
                    Some(Organ::AcidGland) => 1,
                    Some(Organ::SpikeShell) => 2,
                    Some(Organ::Digest) => 3,
                    Some(Organ::Pheromone) => 4,
                    Some(Organ::ThickMembrane) => 5,
                    Some(Organ::Regen) => 6,
                });
            }
            mix(ps.late_base_dmg as u64);
        }
        for u in &self.units {
            mix(u.id as u64);
            mix(u.owner as u64);
            mix(u.age as u64);
            mix(branch_code(u.branch));
            mix(u.slot as u64);
            mix(u.x as u64);
            mix(u.hp as u64);
            mix(u.cd as u64);
        }
        h
    }
}

impl Default for Sim {
    fn default() -> Self {
        Self::new()
    }
}

fn branch_code(b: Option<Branch>) -> u64 {
    match b {
        None => 0,
        Some(Branch::A) => 1,
        Some(Branch::B) => 2,
    }
}
