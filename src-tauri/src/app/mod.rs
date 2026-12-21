pub mod commands;
pub mod event;
pub mod layout;
mod shake;
pub mod state;
pub mod totals;
pub mod window;

#[cfg(windows)]
mod privacy;

#[cfg(windows)] mod lens;

#[cfg(windows)]
pub mod startup;

#[cfg(windows)]
pub mod smart;
