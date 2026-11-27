// Kohako runs without a console window: Maru is the whole UI.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    kohako_lib::run()
}
