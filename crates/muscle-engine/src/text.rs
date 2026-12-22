//! Turns free-text exercise titles into comparable tokens.
//!
//! People name custom exercises in their own language and style ("Tirage horizontal assis
//! à la machine", "Curl poulie avec cuff"). Both custom and built-in titles go through the same
//! pipeline: lower case, accents folded, French terms translated, plurals and spelling
//! variants unified, filler words dropped.

/// Multi-word expressions, rewritten before the title is split into words.
/// Longer expressions come first so they win over their parts.
const PHRASES: &[(&str, &str)] = &[
    ("tirage lourd d epaule", "clean pull"),
    ("tirage lourd d arrache", "snatch pull"),
    ("epaule jete", "clean jerk"),
    ("clean jete", "clean jerk"),
    // Snatch pulls load the body like clean pulls; jerks share one family whatever the style.
    ("snatch pull", "clean pull"),
    ("power jerk", "split jerk"),
    ("push jerk", "split jerk"),
    ("en force", "power"),
    ("souleve de terre jambes tendues", "straight leg deadlift"),
    ("souleve de terre roumain", "romanian deadlift"),
    ("souleve de terre", "deadlift"),
    ("split squat bulgare", "bulgarian split squat"),
    ("squat bulgare", "bulgarian split squat"),
    ("haussements d epaules", "shrug"),
    ("haussement d epaules", "shrug"),
    ("arriere d epaule", "rear delt"),
    ("arriere d epaules", "rear delt"),
    ("developpe couche", "bench press"),
    ("developpe militaire", "overhead press"),
    ("developpe epaules", "shoulder press"),
    ("elevations laterales", "lateral raise"),
    ("elevation laterale", "lateral raise"),
    ("elevation lateral", "lateral raise"),
    ("elevations frontales", "front raise"),
    ("elevation frontale", "front raise"),
    ("front elevation", "front raise"),
    ("tirage horizontal", "row"),
    ("tirage vertical", "lat pulldown"),
    ("tirage poitrine", "lat pulldown"),
    ("tirage menton", "upright row"),
    ("tirage haut", "high pull"),
    ("chin row", "upright row"),
    ("arm curl", "biceps curl"),
    ("upper pec", "incline chest"),
    ("enroule bassin", "reverse crunch"),
    ("life fitness", ""),
    ("v bar", ""),
    ("v grip", ""),
    // The 45° bench, whatever it is named after.
    ("45 hip extension", "hyperextension"),
    ("banc a lombaires", "back extension"),
    ("extension dos", "back extension"),
    ("poids du corps", "bodyweight"),
    ("hammer strength", ""),
    ("prise neutre", "neutral"),
    ("prise large", "wide"),
    ("prise serree", "close"),
    ("close grip", "close"),
    ("wide grip", "wide"),
    ("reverse grip", "reverse"),
    ("rear delts", "rear delt"),
    ("single arm", "single"),
    ("one arm", "single"),
    ("un bras", "single"),
    ("une jambe", "single leg"),
    ("vis a vis", "cable crossover"),
    ("iso lateral", "isolateral"),
    ("pull down", "pulldown"),
    ("lat pull", "lat pulldown"),
    ("push down", "pushdown"),
    ("press down", "pushdown"),
    ("pull up", "pullup"),
    ("chin up", "chinup"),
    ("push up", "pushup"),
    ("sit up", "situp"),
    ("step up", "stepup"),
];

/// Single words rewritten to their canonical form; an empty target drops the word.
const WORDS: &[(&str, &str)] = &[
    // plurals and spelling variants
    ("curls", "curl"),
    ("raises", "raise"),
    ("rows", "row"),
    ("rowing", "row"),
    ("extensions", "extension"),
    ("flys", "fly"),
    ("flyes", "fly"),
    ("flies", "fly"),
    ("crossovers", "crossover"),
    ("squats", "squat"),
    ("lunges", "lunge"),
    ("dips", "dip"),
    ("shrugs", "shrug"),
    ("pushdowns", "pushdown"),
    ("pressdown", "pushdown"),
    ("pulldowns", "pulldown"),
    ("deadlifts", "deadlift"),
    ("thrusts", "thrust"),
    ("kickbacks", "kickback"),
    ("presses", "press"),
    ("presse", "press"),
    ("benchpress", "bench press"),
    ("pullups", "pullup"),
    ("pushups", "pushup"),
    ("chinups", "chinup"),
    ("calves", "calf"),
    ("hamstrings", "hamstring"),
    ("glutes", "glute"),
    ("delts", "delt"),
    ("dealt", "delt"),
    ("tricep", "triceps"),
    ("bicep", "biceps"),
    ("shoulders", "shoulder"),
    ("obliques", "oblique"),
    ("legs", "leg"),
    ("arms", "arm"),
    ("hips", "hip"),
    ("bracchialis", "brachialis"),
    ("brachial", "brachialis"),
    ("dumbbells", "dumbbell"),
    ("dumbbelle", "dumbbell"),
    ("db", "dumbbell"),
    ("bar", "barbell"),
    ("cables", "cable"),
    ("ropes", "rope"),
    ("bands", "band"),
    ("kb", "kettlebell"),
    ("kettlebells", "kettlebell"),
    ("plates", "plate"),
    ("unilateral", "single"),
    ("unilt", "single"),
    ("uni", "single"),
    ("isolateral", ""),
    // French
    ("fente", "lunge"),
    ("fentes", "lunge"),
    ("ecarte", "fly"),
    ("ecartes", "fly"),
    ("mollet", "calf"),
    ("mollets", "calf"),
    ("ischio", "hamstring"),
    ("ischios", "hamstring"),
    ("fessier", "glute"),
    ("fessiers", "glute"),
    ("abducteur", "abduction"),
    ("abducteurs", "abduction"),
    ("adducteur", "adduction"),
    ("adducteurs", "adduction"),
    ("deltoide", "delt"),
    ("deltoides", "delt"),
    ("pec", "chest"),
    ("pecs", "chest"),
    ("pectoraux", "chest"),
    ("poitrine", "chest"),
    ("epaule", "shoulder"),
    ("epaules", "shoulder"),
    ("dos", "back"),
    ("jambe", "leg"),
    ("jambes", "leg"),
    ("bras", "arm"),
    ("hanche", "hip"),
    ("hanches", "hip"),
    ("gainage", "plank"),
    ("traction", "pullup"),
    ("tractions", "pullup"),
    ("pompe", "pushup"),
    ("pompes", "pushup"),
    ("marteau", "hammer"),
    ("haltere", "dumbbell"),
    ("halteres", "dumbbell"),
    ("barre", "barbell"),
    ("poulie", "cable"),
    ("poulies", "cable"),
    ("corde", "rope"),
    ("elastique", "band"),
    ("assis", "seated"),
    ("debout", "standing"),
    ("allonge", "lying"),
    ("inclinee", "incline"),
    ("inclines", "incline"),
    ("inclinees", "incline"),
    ("declinee", "decline"),
    ("unilaterale", "single"),
    ("unilateraux", "single"),
    ("unilaterales", "single"),
    ("frontal", "front"),
    ("frontale", "front"),
    ("frontales", "front"),
    ("laterale", "lateral"),
    ("laterales", "lateral"),
    ("lateraux", "lateral"),
    ("banc", "bench"),
    ("couche", "bench"),
    ("elevation", "raise"),
    ("elevations", "raise"),
    ("tirage", "pull"),
    ("supination", "supinated"),
    ("supi", "supinated"),
    ("developpe", "press"),
    ("arrache", "snatch"),
    ("jete", "split jerk"),
    ("suspendu", "hanging"),
    ("abdominal", "crunch"),
    ("abdominals", "crunch"),
    ("abdominaux", "crunch"),
    ("abdos", "crunch"),
    ("abs", "crunch"),
    // spelling mistakes and other words seen in custom titles
    ("poignet", "wrist"),
    ("poignets", "wrist"),
    ("palloff", "pallof"),
    ("rotary", "rotation"),
    ("abductor", "abduction"),
    ("adductor", "adduction"),
];

/// Words that say nothing about the movement.
const STOP_WORDS: &[&str] = &[
    "a",
    "au",
    "aux",
    "avec",
    "d",
    "de",
    "des",
    "du",
    "en",
    "et",
    "l",
    "la",
    "le",
    "les",
    "par",
    "pour",
    "sur",
    "vers",
    "and",
    "in",
    "of",
    "on",
    "the",
    "to",
    "with",
    "avant",
    "chargeable",
    "focus",
    "grip",
    "lest",
    "leste",
    "lested",
    "mode",
    "new",
    "old",
    "prise",
    "special",
    "speciale",
    "variante",
    "variation",
    "version",
    "x",
    "heavy",
    "lourd",
    // gym equipment brands
    "cybex",
    "glutebuilder",
    "hammerstrength",
    "lifefitness",
    "matric",
    "matrix",
    "nautilus",
    "panatta",
    "precor",
    "technogy",
    "technogym",
];

/// Equipment, compared separately from the movement. A rope is not in the list: it
/// changes the movement (a rope curl is a hammer curl).
pub(crate) const EQUIPMENT: &[&str] = &[
    "barbell",
    "band",
    "bodyweight",
    "cable",
    "dumbbell",
    "ez",
    "kettlebell",
    "machine",
    "plate",
    "smith",
    "suspension",
];

/// Words that refine a movement without changing it much.
pub(crate) const MODIFIERS: &[&str] = &[
    "assisted",
    "close",
    "horizontal",
    "kneeling",
    "lying",
    "neutral",
    "seated",
    "single",
    "standing",
    "supinated",
    "vertical",
    "weighted",
    "wide",
];

/// Muscle names: they repeat what the Hevy group already says, so they weigh less.
pub(crate) const MUSCLE_WORDS: &[&str] = &[
    "biceps",
    "calf",
    "chest",
    "delt",
    "glute",
    "hamstring",
    "triceps",
];

/// Canonical tokens of a title, in order, without duplicates.
pub(crate) fn tokens(title: &str) -> Vec<String> {
    // "épaulé" (the clean) and "épaule" (the shoulder) only differ by the accent.
    let title = title
        .to_lowercase()
        .replace("épaulés", " clean ")
        .replace("épaulé", " clean ");
    let folded: String = title.chars().flat_map(fold).collect();
    let mut text = format!(
        " {} ",
        folded.split_whitespace().collect::<Vec<_>>().join(" ")
    );
    for (from, to) in PHRASES {
        let (from, to) = (format!(" {from} "), format!(" {to} "));
        while text.contains(&from) {
            text = text.replace(&from, &to);
        }
    }
    let mut result: Vec<String> = Vec::new();
    for word in text.split_whitespace() {
        let canonical = WORDS
            .iter()
            .find(|(from, _)| *from == word)
            .map_or(word, |(_, to)| *to);
        for token in canonical.split_whitespace() {
            let keep = !STOP_WORDS.contains(&token) && !token.chars().all(|c| c.is_ascii_digit());
            if keep && !result.iter().any(|t| t == token) {
                result.push(token.to_owned());
            }
        }
    }
    result
}

/// Lower case, accents removed, anything but letters and digits turned into a space.
fn fold(c: char) -> Vec<char> {
    let lower: Vec<char> = c.to_lowercase().collect();
    lower
        .into_iter()
        .flat_map(|c| match c {
            'à' | 'â' | 'ä' | 'á' => vec!['a'],
            'é' | 'è' | 'ê' | 'ë' => vec!['e'],
            'î' | 'ï' | 'í' => vec!['i'],
            'ô' | 'ö' | 'ó' => vec!['o'],
            'ù' | 'û' | 'ü' | 'ú' => vec!['u'],
            'ç' => vec!['c'],
            'œ' => vec!['o', 'e'],
            c if c.is_ascii_alphanumeric() => vec![c],
            _ => vec![' '],
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::tokens;

    #[test]
    fn translates_french_titles_into_the_built_in_vocabulary() {
        assert_eq!(
            tokens("Tirage horizontal assis à la machine"),
            ["row", "seated", "machine"]
        );
        assert_eq!(
            tokens("Élévations latérales sur banc incliné"),
            ["lateral", "raise", "bench", "incline"]
        );
        assert_eq!(
            tokens("Développé Couché Haltères"),
            ["bench", "press", "dumbbell"]
        );
        assert_eq!(
            tokens("Écarté à la poulie un bras"),
            ["fly", "cable", "single"]
        );
    }

    #[test]
    fn unifies_plurals_spelling_variants_and_compound_movements() {
        assert_eq!(tokens("Ropes Curls"), ["rope", "curl"]);
        assert_eq!(
            tokens("Lat pull down (close grip)"),
            ["lat", "pulldown", "close"]
        );
        assert_eq!(tokens("Pull Up (Weighted)"), ["pullup", "weighted"]);
        assert_eq!(tokens("Rear dealt fly"), ["rear", "delt", "fly"]);
    }

    #[test]
    fn reads_french_weightlifting_terms_without_confusing_the_clean_with_the_shoulder() {
        assert_eq!(tokens("Épaulé-jeté"), ["clean", "jerk"]);
        assert_eq!(tokens("Jeté technique"), ["split", "jerk", "technique"]);
        assert_eq!(tokens("Tirage lourd d'arraché"), ["clean", "pull"]);
        assert_eq!(tokens("Arraché en force"), ["snatch", "power"]);
        assert_eq!(tokens("Tirage lourd d'épaulé"), ["pull", "clean"]);
        assert_eq!(tokens("Développé épaules"), ["shoulder", "press"]);
    }

    #[test]
    fn drops_filler_words_numbers_and_brand_names() {
        assert_eq!(tokens("Leg press Hammer Strength"), ["leg", "press"]);
        assert_eq!(tokens("Squat #2"), ["squat"]);
        assert_eq!(tokens("Chest press Technogym (old)"), ["chest", "press"]);
    }
}
