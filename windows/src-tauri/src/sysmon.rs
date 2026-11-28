// CPU, GPU, RAM and temperatures for the island's Performance tab and its heat
// warning. One thread reads them every 3 s and sends them to the island as
// `system-stats`; nothing leaves the computer and no admin right is asked for.
//
// CPU and RAM come from sysinfo. Temperatures are the sensors the OS lets an
// ordinary app read (many on Linux; on Windows often none without admin, then
// the tab says so). An NVIDIA card's use and temperature come from nvidia-smi,
// which its driver installs; other cards show their use as unknown.

use std::process::Command;
use std::time::Duration;

use serde::Serialize;
use sysinfo::{Components, CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};
use tauri::{AppHandle, Emitter};

use crate::platform;

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    /// Use of all cores, %.
    pub cpu: f32,
    pub cpu_name: String,
    /// Bytes.
    pub ram_used: u64,
    pub ram_total: u64,
    /// °C, when a sensor can be read.
    pub cpu_temp: Option<f32>,
    pub gpu: Option<f32>,
    pub gpu_temp: Option<f32>,
    pub gpu_name: Option<String>,
}

/// The CPU's temperature among the sensors (label, °C): the hottest one named
/// like a CPU ("cpu", "core", "package", "tctl", "k10temp"…), else the hottest.
pub fn cpu_temp(readings: &[(String, f32)]) -> Option<f32> {
    let sane = |t: &f32| t.is_finite() && *t > 0.0 && *t < 130.0;
    let max = |it: &mut dyn Iterator<Item = f32>| it.fold(None, |m: Option<f32>, t| Some(m.map_or(t, |m| m.max(t))));
    const CPU: [&str; 7] = ["cpu", "core", "package", "tctl", "tdie", "k10temp", "coretemp"];
    let named = max(&mut readings.iter().filter(|(l, t)| {
        let l = l.to_ascii_lowercase();
        sane(t) && CPU.iter().any(|k| l.contains(k)) && !l.contains("gpu")
    }).map(|(_, t)| *t));
    named.or_else(|| max(&mut readings.iter().map(|(_, t)| *t).filter(sane)))
}

/// One line of `nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,name
/// --format=csv,noheader,nounits`: "45, 61, NVIDIA GeForce RTX 4060".
pub fn parse_nvidia(line: &str) -> Option<(f32, f32, String)> {
    let mut parts = line.splitn(3, ',').map(str::trim);
    let use_ = parts.next()?.parse().ok()?;
    let temp = parts.next()?.parse().ok()?;
    let name = parts.next()?.to_string();
    Some((use_, temp, name))
}

fn nvidia() -> Option<(f32, f32, String)> {
    let out = platform::no_console(Command::new("nvidia-smi").args([
        "--query-gpu=utilization.gpu,temperature.gpu,name",
        "--format=csv,noheader,nounits",
    ]))
    .output()
    .ok()?;
    if !out.status.success() {
        return None;
    }
    parse_nvidia(String::from_utf8_lossy(&out.stdout).lines().next()?)
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let mut sys = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::nothing().with_cpu_usage())
                .with_memory(MemoryRefreshKind::nothing().with_ram()),
        );
        let cpu_name = sys.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_default();
        let mut sensors = Components::new_with_refreshed_list();
        // Asked once: no driver, no nvidia-smi to spawn every few seconds.
        let mut has_nvidia = nvidia().is_some();
        loop {
            std::thread::sleep(Duration::from_secs(3));
            sys.refresh_cpu_usage();
            sys.refresh_memory();
            sensors.refresh(false);
            let readings: Vec<(String, f32)> =
                sensors.iter().filter_map(|c| c.temperature().map(|t| (c.label().to_string(), t))).collect();
            let gpu = if has_nvidia { nvidia() } else { None };
            has_nvidia = has_nvidia && gpu.is_some();
            let stats = Stats {
                cpu: sys.global_cpu_usage(),
                cpu_name: cpu_name.clone(),
                ram_used: sys.used_memory(),
                ram_total: sys.total_memory(),
                cpu_temp: cpu_temp(&readings),
                gpu: gpu.as_ref().map(|g| g.0),
                gpu_temp: gpu.as_ref().map(|g| g.1),
                gpu_name: gpu.map(|g| g.2),
            };
            let _ = app.emit("system-stats", stats);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_cpu_sensor_is_the_hottest_one_named_like_a_cpu() {
        let r = |v: &[(&str, f32)]| v.iter().map(|(l, t)| (l.to_string(), *t)).collect::<Vec<_>>();
        assert_eq!(cpu_temp(&r(&[("acpitz temp1", 48.0), ("coretemp Package id 0", 71.0), ("coretemp Core 1", 66.0)])), Some(71.0));
        assert_eq!(cpu_temp(&r(&[("k10temp Tctl", 62.5), ("amdgpu edge", 80.0)])), Some(62.5));
        // No CPU-named sensor: the hottest one is the best guess.
        assert_eq!(cpu_temp(&r(&[("acpitz temp1", 48.0), ("nvme Composite", 51.0)])), Some(51.0));
        // Junk readings are left out.
        assert_eq!(cpu_temp(&r(&[("cpu", -273.0), ("cpu", f32::NAN)])), None);
        assert_eq!(cpu_temp(&[]), None);
    }

    #[test]
    fn nvidia_smi_lines() {
        assert_eq!(parse_nvidia("45, 61, NVIDIA GeForce RTX 4060"), Some((45.0, 61.0, "NVIDIA GeForce RTX 4060".into())));
        assert_eq!(parse_nvidia("[N/A], 61, Quadro"), None);
        assert_eq!(parse_nvidia(""), None);
    }
}
