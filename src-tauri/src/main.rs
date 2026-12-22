#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod catalog;
mod chat;
mod credentials;
mod decisions;
mod embeddings;
mod i18n;
mod protocol;
mod providers;
#[cfg(test)]
mod tests;
mod workspace;

fn main() {
    decisions::run();
}
