use std::time::{Duration, Instant};

/// Count deliberate reversals in a short burst. Ignore tiny moves and steady travel.
#[derive(Default)]
pub struct ShakeDetector {
    anchor: Option<(f64, f64)>,
    direction: (f64, f64),
    started: Option<Instant>,
    reversals: u8,
}

impl ShakeDetector {
    pub fn update(&mut self, x: f64, y: f64, now: Instant) -> bool {
        let (ax, ay) = *self.anchor.get_or_insert((x, y));
        let (dx, dy) = (x - ax, y - ay);
        if dx * dx + dy * dy < 42. * 42. {
            return false;
        }
        self.anchor = Some((x, y));
        let (ux, uy) = self.direction;
        if self
            .started
            .is_none_or(|t| now.duration_since(t) > Duration::from_millis(650))
        {
            self.started = Some(now);
            self.reversals = 0;
        } else if dx * ux + dy * uy < 0. {
            self.reversals += 1;
        }
        self.direction = (dx, dy);
        if self.reversals >= 3 {
            self.started = None;
            return true;
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn detected(positions: &[i32], step_ms: u64) -> bool {
        let mut detector = ShakeDetector::default();
        let start = Instant::now();
        positions.iter().enumerate().any(|(i, x)| {
            detector.update(
                *x as f64,
                0.,
                start + Duration::from_millis(i as u64 * step_ms),
            )
        })
    }

    #[test]
    fn rapid_reversals_only() {
        assert!(detected(&[0, 100, 0, 100, 0], 80));
        assert!(!detected(&[0, 100, 0, 100, 0], 350));
        assert!(!detected(&[0, 10, 0, 10, 0], 30));
        assert!(!detected(&[0, 100, 200, 300, 400], 10));
    }
}
