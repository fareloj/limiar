#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod chat;
mod decisions;
mod embeddings;
mod protocol;
#[cfg(test)]
mod tests;
mod workspace;

fn main() {
    decisions::run();
}
