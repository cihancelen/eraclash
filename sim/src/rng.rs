//! Deterministik xorshift64* RNG. Sim çekirdeği RNG kullanmaz (RNG minimum);
//! bot kararlarındaki çeşitlilik için ayrı bir örnek tutulur.

use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct Rng(pub u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Rng(if seed == 0 { 0x9E37_79B9_7F4A_7C15 } else { seed })
    }

    pub fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    pub fn range(&mut self, n: u64) -> u64 {
        self.next() % n.max(1)
    }
}
