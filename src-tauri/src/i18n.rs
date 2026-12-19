use std::sync::atomic::{AtomicU8, Ordering};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Locale {
    PtBr,
    En,
}

impl Locale {
    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value {
            "pt-BR" => Some(Self::PtBr),
            "en" => Some(Self::En),
            _ => None,
        }
    }
}

static CURRENT: AtomicU8 = AtomicU8::new(0);

pub(crate) fn current() -> Locale {
    if CURRENT.load(Ordering::Relaxed) == 1 {
        Locale::En
    } else {
        Locale::PtBr
    }
}

pub(crate) fn set(locale: Locale) {
    CURRENT.store(
        match locale {
            Locale::PtBr => 0,
            Locale::En => 1,
        },
        Ordering::Relaxed,
    );
}

pub(crate) fn tr_for(locale: Locale, pt: &'static str, en: &'static str) -> &'static str {
    match locale {
        Locale::PtBr => pt,
        Locale::En => en,
    }
}

pub(crate) fn tr(pt: &'static str, en: &'static str) -> &'static str {
    tr_for(current(), pt, en)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn translates_per_locale_without_touching_global_state() {
        assert_eq!(tr_for(Locale::PtBr, "Olá", "Hello"), "Olá");
        assert_eq!(tr_for(Locale::En, "Olá", "Hello"), "Hello");
        assert_eq!(Locale::parse("pt-BR"), Some(Locale::PtBr));
        assert_eq!(Locale::parse("en"), Some(Locale::En));
        assert_eq!(Locale::parse("es"), None);
    }
}
