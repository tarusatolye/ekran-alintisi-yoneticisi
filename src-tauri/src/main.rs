#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--help" || a == "-h") {
        ekran_goruntusu_yoneticisi_lib::help_cli();
        return;
    }
    if args.iter().any(|a| a == "--probe") {
        ekran_goruntusu_yoneticisi_lib::probe_cli();
        return;
    }
    if args.iter().any(|a| a == "--self-test") {
        std::process::exit(ekran_goruntusu_yoneticisi_lib::self_test_cli());
    }
    ekran_goruntusu_yoneticisi_lib::run();
}
