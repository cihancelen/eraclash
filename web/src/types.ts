// Sim snapshot tipleri — sim-wasm'ın serde JSON çıktısıyla birebir.

export type Role = 'Tank' | 'Melee' | 'Ranged';
export type Branch = 'A' | 'B';
export type EventKind = 'Shell' | 'Haste' | 'SpikeStorm' | 'Parasite' | 'AcidCloud' | 'SpawnBurst';
export type MatchResult = 'Ongoing' | 'Draw' | { Win: number };
export type Organ = 'AcidGland' | 'SpikeShell' | 'Digest' | 'Pheromone' | 'ThickMembrane' | 'Regen';

export interface UnitSnap {
  id: number;
  owner: number;
  age: number;
  branch: Branch | null;
  slot: number;
  role: Role;
  x: number;
  hp: number;
  max_hp: number;
  cd: number;
}

export interface PlayerSnap {
  base_hp: number;
  gold_milli: number;
  dna: number;
  age: number;
  branch: Branch | null;
  morph_until: number;
  pending_branch: Branch | null;
  queue: { slot: number; remaining: number } | null;
  event_uses: number;
  event_ready_at: number;
  event_pending: [number, EventKind] | null;
  invuln_until: number;
  haste_until: number;
  income_stolen_until: number;
  turret_cd: number;
  spike_cd: number;
  organs: (Organ | null)[];
  late_base_dmg: number;
}

export type Fx =
  | { Die: { x: number; owner: number } }
  | { Aoe: { from: number; to: number; owner: number } }
  | { AgeUp: { player: number; age: number } }
  | { EventCast: { player: number; kind: EventKind } }
  | { SdPulse: { dmg: number } }
  | { Hit: { x: number; role: Role } }
  | { Spawn: { owner: number } }
  | { BaseHit: { player: number } }
  | { OrganBought: { player: number; organ: Organ } };

export interface SimSnap {
  tick: number;
  players: [PlayerSnap, PlayerSnap];
  units: UnitSnap[];
  next_id: number;
  result: MatchResult;
  fx: Fx[];
}

export interface UnitDef {
  name: string;
  role: Role;
  cost: number;
  train: number;
  hp: number;
  dmg: number;
  range: number;
  speed: number;
  period: number;
  multihit: number;
}

export interface AgeChoices {
  a: string;
  b: string;
  cost: number;
}

export type Cmd = { Spawn: number } | { Age: Branch } | 'Event' | { Buy: Organ };

export const ORGAN_INFO: Record<Organ, { name: string; emoji: string; desc: string; color: number }> = {
  AcidGland: { name: 'Asit Bezesi', emoji: '🧪', desc: 'Menzilli savunma salgısı', color: 0x7fe084 },
  SpikeShell: { name: 'Diken Kabuğu', emoji: '🦔', desc: 'Yaklaşanı deler ve yavaşlatır', color: 0xffb454 },
  Digest: { name: 'Sindirim Odası', emoji: '🌿', desc: 'Besin geliri +%20', color: 0x35e0b0 },
  Pheromone: { name: 'Feromon Bezi', emoji: '⚡', desc: 'Basma süresi -%25', color: 0xffe27a },
  ThickMembrane: { name: 'Kalın Zar', emoji: '🛡️', desc: 'Yuvaya birim hasarı -%25', color: 0x7ab8d9 },
  Regen: { name: 'Yenileyici Doku', emoji: '💚', desc: 'Yuva 2 HP/sn yenilenir', color: 0xb18cff },
};
export const ORGAN_ORDER: Organ[] = ['AcidGland', 'SpikeShell', 'Digest', 'Pheromone', 'ThickMembrane', 'Regen'];

export const LANE_LEN = 12000;
export const TICKS_PER_SEC = 20;
export const BASE_MAX_HP = 1000;
export const SUDDEN_DEATH_TICK = 3600;

export const EVENT_NAMES: Record<EventKind, string> = {
  Shell: 'Kabuk Kapanışı',
  Haste: 'Sürü İçgüdüsü',
  SpikeStorm: 'Diken Fırtınası',
  Parasite: 'Parazit',
  AcidCloud: 'Asit Bulutu',
  SpawnBurst: 'Yumurtlama',
};

export const AGE_NAMES = ['', 'Sular', 'Karaya Çıkış', 'Avcılar', 'Üstünlük'];
