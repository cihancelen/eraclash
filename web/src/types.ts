// Sim snapshot tipleri — sim-wasm'ın serde JSON çıktısıyla birebir.

export type Role = 'Tank' | 'Melee' | 'Ranged';
export type Branch = 'A' | 'B';
export type EventKind = 'Shell' | 'Haste' | 'SpikeStorm' | 'Parasite' | 'AcidCloud' | 'SpawnBurst';
export type MatchResult = 'Ongoing' | 'Draw' | { Win: number };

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
  | { BaseHit: { player: number } };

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

export type Cmd = { Spawn: number } | { Age: Branch } | 'Event';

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
