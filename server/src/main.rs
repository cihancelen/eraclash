//! Eraclash sunucusu: hayalet havuzu + günlük challenge + skor tablosu.
//!
//! Doğrulama ilkesi (GDD 13): istemciye güvenilmez. Gönderilen her galibiyet,
//! aynı input listesi ve bot seed'iyle sunucuda YENİDEN OYNATILIR — deterministik
//! sim sayesinde sonuç birebir çıkmak zorundadır. Tutmuyorsa kayıt reddedilir.

use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Json, Router};
use eraclash_sim::bot::{bot_cmd, profile};
use eraclash_sim::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tower_http::cors::CorsLayer;

type InputList = Vec<(u32, Cmd)>;

// Cmd'nin Deserialize'ı sim crate'inde mevcut; input listesi istemcinin
// kaydettiği (tick, komut) çiftleriyle birebir aynı JSON şekli.

#[derive(Serialize, Deserialize, Clone)]
struct Ghost {
    id: u64,
    name: String,
    diff: u8,
    seed: u32,
    win_ticks: u32,
    inputs: InputList,
}

#[derive(Serialize, Deserialize, Clone)]
struct ScoreRow {
    name: String,
    ticks: u32,
}

#[derive(Serialize, Deserialize, Default)]
struct Store {
    next_id: u64,
    ghosts: Vec<Ghost>,
    daily: HashMap<String, Vec<ScoreRow>>, // tarih → skorlar (kişi başı en iyi)
}

#[derive(Clone)]
struct App {
    store: Arc<Mutex<Store>>,
    path: PathBuf,
}

impl App {
    fn save(&self, s: &Store) {
        if let Ok(json) = serde_json::to_string(s) {
            let _ = std::fs::create_dir_all(self.path.parent().unwrap_or(&self.path));
            let _ = std::fs::write(&self.path, json);
        }
    }
}

/// İstemcinin `Game::tick` düzeniyle birebir aynı yeniden oynatma:
/// her tick önce oyuncunun (player 0) komutları, sonra botun komutu.
fn replay_vs_bot(seed: u32, diff: u8, inputs: &InputList) -> (MatchResult, u32) {
    let mut sim = Sim::new();
    let mut rng = Rng::new(seed as u64 + 1); // Game::new ile aynı
    let prof = profile(diff);
    let mut k = 0usize;
    while sim.result == MatchResult::Ongoing && sim.tick <= HARD_CAP_TICK + 1 {
        let t = sim.tick;
        let mut cmds: Vec<(u8, Cmd)> = Vec::new();
        while k < inputs.len() && inputs[k].0 == t {
            cmds.push((0, inputs[k].1));
            k += 1;
        }
        if let Some(c) = bot_cmd(&sim, 1, &mut rng, &prof) {
            cmds.push((1, c));
        }
        sim.step(&cmds);
    }
    (sim.result, sim.tick)
}

fn today_utc() -> String {
    // gün hassasiyeti yeterli: epoch gününden YYYY-MM-DD (chrono'suz, kaba ama sabit)
    let days = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        / 86_400;
    // 1970-01-01'den itibaren sivil takvim (Howard Hinnant algoritması)
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

fn daily_seed(date: &str) -> u32 {
    let mut h = 0xcbf2_9ce4_8422_2325u64;
    for b in date.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01B3);
    }
    (h >> 16) as u32
}

// ---- endpoint'ler ----

async fn health() -> &'static str {
    "ok"
}

#[derive(Serialize)]
struct DailyInfo {
    date: String,
    seed: u32,
    difficulty: u8,
}

async fn daily_info() -> Json<DailyInfo> {
    let date = today_utc();
    Json(DailyInfo { seed: daily_seed(&date), date, difficulty: 1 })
}

#[derive(Deserialize)]
struct GhostUpload {
    name: String,
    diff: u8,
    seed: u32,
    inputs: InputList,
}

#[derive(Serialize)]
struct GhostAck {
    id: u64,
    verified: bool,
    win_ticks: u32,
}

async fn ghost_upload(
    State(app): State<App>,
    Json(up): Json<GhostUpload>,
) -> Result<Json<GhostAck>, (StatusCode, String)> {
    if up.inputs.len() > 5_000 {
        return Err((StatusCode::BAD_REQUEST, "kayıt çok büyük".into()));
    }
    let (result, ticks) = replay_vs_bot(up.seed, up.diff, &up.inputs);
    if result != MatchResult::Win(0) {
        return Err((
            StatusCode::BAD_REQUEST,
            "doğrulama başarısız: bu kayıt kazanılmış bir maç değil".into(),
        ));
    }
    let mut s = app.store.lock().unwrap();
    s.next_id += 1;
    let id = s.next_id;
    let name = sanitize(&up.name);
    s.ghosts.push(Ghost { id, name, diff: up.diff, seed: up.seed, win_ticks: ticks, inputs: up.inputs });
    // havuzu sınırla: en yeni 200
    if s.ghosts.len() > 200 {
        let excess = s.ghosts.len() - 200;
        s.ghosts.drain(0..excess);
    }
    app.save(&s);
    Ok(Json(GhostAck { id, verified: true, win_ticks: ticks }))
}

#[derive(Deserialize)]
struct GhostQuery {
    not: Option<u64>,
}

async fn ghost_random(
    State(app): State<App>,
    Query(q): Query<GhostQuery>,
) -> Result<Json<Ghost>, StatusCode> {
    let s = app.store.lock().unwrap();
    let pool: Vec<&Ghost> = s.ghosts.iter().filter(|g| Some(g.id) != q.not).collect();
    if pool.is_empty() {
        return Err(StatusCode::NOT_FOUND);
    }
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .subsec_nanos() as usize;
    Ok(Json(pool[nanos % pool.len()].clone()))
}

#[derive(Deserialize)]
struct ScoreUpload {
    name: String,
    inputs: InputList,
}

#[derive(Serialize)]
struct ScoreAck {
    ticks: u32,
    rank: usize,
    board: Vec<ScoreRow>,
}

async fn daily_score(
    State(app): State<App>,
    Json(up): Json<ScoreUpload>,
) -> Result<Json<ScoreAck>, (StatusCode, String)> {
    if up.inputs.len() > 5_000 {
        return Err((StatusCode::BAD_REQUEST, "kayıt çok büyük".into()));
    }
    let date = today_utc();
    let (result, ticks) = replay_vs_bot(daily_seed(&date), 1, &up.inputs);
    if result != MatchResult::Win(0) {
        return Err((
            StatusCode::BAD_REQUEST,
            "doğrulama başarısız: günün maçı kazanılmamış".into(),
        ));
    }
    let name = sanitize(&up.name);
    let mut s = app.store.lock().unwrap();
    let rows = s.daily.entry(date).or_default();
    match rows.iter_mut().find(|r| r.name == name) {
        Some(r) => r.ticks = r.ticks.min(ticks), // kişi başı en iyi süre
        None => rows.push(ScoreRow { name: name.clone(), ticks }),
    }
    rows.sort_by_key(|r| r.ticks);
    let rank = rows.iter().position(|r| r.name == name).unwrap_or(0) + 1;
    let board: Vec<ScoreRow> = rows.iter().take(20).cloned().collect();
    app.save(&s);
    Ok(Json(ScoreAck { ticks, rank, board }))
}

async fn daily_board(State(app): State<App>) -> Json<Vec<ScoreRow>> {
    let s = app.store.lock().unwrap();
    Json(
        s.daily
            .get(&today_utc())
            .map(|rows| rows.iter().take(20).cloned().collect())
            .unwrap_or_default(),
    )
}

fn sanitize(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == ' ' || *c == '_' || *c == '-')
        .take(20)
        .collect();
    let trimmed = cleaned.trim().to_string();
    if trimmed.is_empty() { "isimsiz".into() } else { trimmed }
}

#[tokio::main]
async fn main() {
    let path = PathBuf::from(
        std::env::var("ERACLASH_DATA").unwrap_or_else(|_| "server/data/store.json".into()),
    );
    let store: Store = std::fs::read_to_string(&path)
        .ok()
        .and_then(|j| serde_json::from_str(&j).ok())
        .unwrap_or_default();
    let app = App { store: Arc::new(Mutex::new(store)), path };

    let router = Router::new()
        .route("/api/health", get(health))
        .route("/api/daily", get(daily_info))
        .route("/api/daily/score", post(daily_score))
        .route("/api/daily/board", get(daily_board))
        .route("/api/ghost", post(ghost_upload))
        .route("/api/ghost/random", get(ghost_random))
        .layer(CorsLayer::permissive())
        .with_state(app);

    let addr = "127.0.0.1:8787";
    println!("eraclash-server: http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, router).await.unwrap();
}
