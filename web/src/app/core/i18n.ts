import { Injectable, Pipe, PipeTransform, inject, signal } from '@angular/core';

export type Lang = 'en' | 'fr';

const EN = {
  'app.name': 'Muscle Map for Hevy',
  'app.independent': 'Independent companion app, not affiliated with or endorsed by Hevy.',
  'nav.exercises': 'My exercises',
  'nav.demo': 'Demo data',
  'nav.language': 'Français',

  'connect.title': 'See which muscles your workouts really train',
  'connect.pitch':
    'Hevy sorts each exercise into one broad muscle group: “Shoulders” lumps the front, side and rear delts together, “Biceps” hides the brachialis… Muscle Map splits your Hevy workouts over 28 muscles, with research-based weights for every exercise.',
  'connect.button': 'Connect with Hevy',
  'connect.demo': 'Try the demo first',
  'connect.privacy.title': 'What happens with your data',
  'connect.privacy.read':
    'Read-only access to your workouts and exercises. Nothing is written to your Hevy account.',
  'connect.privacy.keep':
    'We keep only what the report needs: exercises, sets, reps and weights. No AI, no sharing, no ads.',
  'connect.privacy.delete':
    'Delete everything from this app at any time; revoke access in Hevy under Profile › Settings › Apps and AI plugins.',

  'period.label': 'Period',
  'hero.sets': 'working sets per week',
  'hero.workouts': '{n} workouts over {weeks} weeks',
  'map.front': 'Front',
  'map.back': 'Back',
  'map.estimated': '{pct}% estimated',
  'map.hevyGroup': 'In Hevy: {group}',
  'unit.setsPerWeek': 'sets/week',
  'muscles.title': 'All muscles',
  'muscles.note':
    'Sets per week for each muscle. The shaded part of each bar is the growth zone, 10 to 20 sets.',
  'lifting.title': 'Weightlifting',
  'lifting.note':
    'Snatches, cleans and jerks train technique and power more than muscle size: they are counted here, not on the map.',
  'lifting.sets': 'sets',
  'lifting.reps': 'reps',
  'lifting.tonnage': 'lifted',
  'lifting.snatch': 'Snatch',
  'lifting.clean': 'Clean',
  'lifting.jerk': 'Jerk',
  'lifting.clean_and_jerk': 'Clean & jerk',
  'lifting.pull': 'Pulls',
  'lifting.squat': 'Squats',
  'region.chest': 'Chest',
  'region.shoulders': 'Shoulders',
  'region.arms': 'Arms',
  'region.back': 'Back',
  'region.core': 'Core',
  'region.legs': 'Legs',
  'region.neck': 'Neck',

  'exercises.title': 'My custom exercises',
  'exercises.intro':
    'Hevy only files custom exercises under a broad group, so their muscles are guessed. Match each one to a built-in exercise, or pick its muscles yourself.',
  'exercises.sets': '{n} sets in the last year',
  'exercises.matched': 'Counted like {title}',
  'exercises.ownMuscles': 'Counted with your own muscles',
  'exercises.undo': 'Undo',
  'exercises.none': 'No close built-in exercise.',
  'exercises.empty': 'No custom exercise in the last year: everything is counted precisely.',
  'exercises.demoReadOnly': 'Demo data: choices are not saved.',
  'confidence.exact': 'same name',
  'confidence.high': 'close match',
  'confidence.medium': 'possible match',
  'confidence.low': 'weak match',

  'settings.forget': 'Disconnect and delete my data',
  'settings.forgetConfirm':
    'Delete everything this app holds about you? Revoke access in Hevy too, under Apps and AI plugins.',
  'error.hevy': 'Hevy cannot be reached right now.',
  'error.retry': 'Try again',
  loading: 'Loading your workouts…',
  'hevy.shoulders': 'Shoulders',
  'hevy.chest': 'Chest',
  'hevy.biceps': 'Biceps',
  'hevy.triceps': 'Triceps',
  'hevy.forearms': 'Forearms',
  'hevy.lats': 'Lats',
  'hevy.upper_back': 'Upper back',
  'hevy.traps': 'Traps',
  'hevy.lower_back': 'Lower back',
  'hevy.abdominals': 'Abdominals',
  'hevy.quadriceps': 'Quadriceps',
  'hevy.hamstrings': 'Hamstrings',
  'hevy.glutes': 'Glutes',
  'hevy.abductors': 'Abductors',
  'hevy.adductors': 'Adductors',
  'hevy.calves': 'Calves',
  'hevy.neck': 'Neck',
  'hevy.cardio': 'Cardio',
  'hevy.full_body': 'Full body',
  'hevy.other': 'Other',
  'nav.overview': 'Overview',
  'nav.byMuscle': 'By muscle',
  'muscle.label': 'Muscle',
  'muscle.estimated': '{pct}% of these sets are estimated from Hevy’s groups.',
  'muscle.estimatedLink': 'Map your custom exercises',
  'muscle.sources': 'Your exercises for this muscle',
  'muscle.sourcesNote': 'Your sets of each exercise per week, times its weight on this muscle.',
  'muscle.noSets': 'No sets for this muscle over the period.',
  'muscle.exercises': 'Every exercise that trains it',
  'muscle.search': 'Filter by name',
  'muscle.none': 'No exercise matches.',
  'muscle.also': 'Also: {list}',
  'muscle.sets': '{n} sets',
  'muscle.edit': 'Edit its muscles',
  'badge.custom': 'Custom',
  'badge.estimate': 'Estimated',
  'badge.lifting': 'Weightlifting, counted apart',
  'level.target': 'Primary',
  'level.strong': 'Strong',
  'level.synergist': 'Moderate',
  'level.minor': 'Light',
  'editor.title': 'Muscles of “{title}”',
  'editor.hint': 'For one set of this exercise, how much does each muscle count?',
  'editor.weightOf': 'Weight of {name}',
  'editor.remove': 'Remove {name}',
  'editor.add': 'Add a muscle',
  'editor.choose': 'Choose…',
  'editor.empty': 'Add at least one muscle.',
  'editor.save': 'Save',
  'editor.saving': 'Saving…',
  'editor.cancel': 'Cancel',
  'editor.failed': 'Could not save. Try again.',
  'editor.demo': 'Demo data: nothing is saved.',
  'exercises.chooseMuscles': 'Choose the muscles myself',
  'exercises.editMuscles': 'Edit the muscles',
  'map3d.label': 'Your muscles in 3D, coloured by weekly sets',
  'map3d.views': 'Turn the figure',
  'map3d.hint': 'Drag to turn · tap a muscle',
  'zone.none': 'Not trained',
  'zone.low': 'Light',
  'zone.maintenance': 'Maintenance',
  'zone.growth': 'Growth zone',
  'zone.high': 'High volume',
  'nav.label': 'Sections',
  'nav.languageLabel': 'Switch to French',
  'period.short.4': '4 wk',
  'period.short.12': '3 mo',
  'period.short.26': '6 mo',
  'period.short.52': '1 yr',
  'period.long.4': 'Last 4 weeks',
  'period.long.12': 'Last 3 months',
  'period.long.26': 'Last 6 months',
  'period.long.52': 'Last 12 months',
  'zones.title': 'Your muscles by zone',
  'zones.muscles': '{n}',
  'zones.source':
    'Sets per week, each set counted for the exercise’s weight on the muscle. Growth zone after Schoenfeld et al. 2017 and Baz-Valle et al. 2022.',
  'zoneRange.none': '0',
  'zoneRange.low': 'under 4',
  'zoneRange.maintenance': '4 to 10',
  'zoneRange.growth': '10 to 20',
  'zoneRange.high': 'over 20',
  'insight.priorities': 'Work on these first',
  'insight.missing': 'About {n} more sets a week to reach the growth zone',
  'insight.allGood': 'Every main muscle is in the growth zone. Keep it up.',
  'insight.ratio': '{ratio} more sets on one side than on the other.',
  'pair.delts': 'Front and rear delts',
  'pair.thighs': 'Quads and hamstrings',
  'pair.torso': 'Chest and upper back',
  'pair.arms': 'Biceps and triceps',
  'insight.hidden': 'What Hevy doesn’t show',
  'insight.hevySays': 'Hevy files all of these under one group, “{group}”. Muscle by muscle:',
  'insight.estimated': '{pct}% of your sets are estimated',
  'insight.estimatedText':
    'They come from custom exercises Hevy only files under a broad group. Say what they are and the map gets sharper.',
  'insight.estimatedLink': 'Match your custom exercises',
  'app.short': 'Muscle Map',
  'verdict.none':
    'No sets for this muscle over the period: about {n} a week would bring it to the growth zone.',
  'verdict.low': 'About {n} more sets a week to reach the growth zone (10 to 20).',
  'verdict.maintenance': 'Enough to keep it. About {n} more sets a week to reach the growth zone.',
  'verdict.growth': 'In the growth zone: 10 to 20 sets a week.',
  'verdict.high': 'Over 20 sets a week: more volume still helps some, with smaller returns.',
  'reco.title': 'To reach the growth zone',
  'reco.note': 'Any one of these is enough on its own. Exercises you already do come first.',
  'reco.known': 'You already do it',
  'reco.more': '+{n} sets/week',
  'reco.sets': '{n} sets/week',
  'exercises.toMatch': 'To match ({n})',
  'exercises.matchedTitle': 'Matched ({n})',
  'exercises.looksLike': 'Looks like',
  'exercises.useIt': 'Use it',
  'exercises.or': 'Or:',
  'exercises.estimatedNow': 'Guessed for now:',
  'editor.scale': 'One dot: the muscle helps a little. Four: it does most of the work.',
  'panel.close': 'Close',
  'panel.open': 'Exercises and advice',
  'view.label': 'Colour by',
  'view.muscles': 'Muscle Map',
  'view.hevy': 'As in Hevy',
  'view.hevyNote':
    'Hevy gives one number per group: each group is one patch of colour. Tap one to see what it hides.',
  'zones.hint': 'Tap a zone to show only its muscles.',
  'panel.details': 'Details',
  'zones.accessories':
    '{n} small accessory muscles (neck, forearms, hip flexors…) left untrained stay grey: few people train them on purpose.',
  'panel.hevyKicker': 'In Hevy, a single group',
  'panel.hevySplit': 'Muscle Map splits it into {n} muscles:',
  'panel.hevyHow':
    "Hevy counts a whole set for each exercise's main group only; Muscle Map shares every set among the muscles it works.",
  'panel.backToMuscles': 'Back to the detailed view',
};

export type TranslationKey = keyof typeof EN;

const FR: Record<TranslationKey, string> = {
  'app.name': 'Muscle Map pour Hevy',
  'app.independent':
    'Application compagnon indépendante, ni affiliée à Hevy ni approuvée par Hevy.',
  'nav.exercises': 'Mes exercices',
  'nav.demo': 'Données de démo',
  'nav.language': 'English',

  'connect.title': 'Voyez quels muscles vos séances travaillent vraiment',
  'connect.pitch':
    'Hevy range chaque exercice dans un seul grand groupe musculaire : « Épaules » mélange l’avant, le côté et l’arrière de l’épaule, « Biceps » cache le brachial… Muscle Map répartit vos séances Hevy sur 28 muscles, avec pour chaque exercice des coefficients tirés de la recherche.',
  'connect.button': 'Se connecter avec Hevy',
  'connect.demo': 'Voir la démo d’abord',
  'connect.privacy.title': 'Ce que deviennent vos données',
  'connect.privacy.read':
    'Accès en lecture seule à vos séances et exercices. Rien n’est écrit dans votre compte Hevy.',
  'connect.privacy.keep':
    'Seul ce dont le rapport a besoin est conservé : exercices, séries, répétitions et charges. Pas d’IA, pas de partage, pas de publicité.',
  'connect.privacy.delete':
    'Supprimez tout depuis l’application quand vous voulez ; retirez l’accès dans Hevy sous Profil › Réglages › Apps et plugins IA.',

  'period.label': 'Période',
  'hero.sets': 'séries de travail par semaine',
  'hero.workouts': '{n} séances sur {weeks} semaines',
  'map.front': 'Face',
  'map.back': 'Dos',
  'map.estimated': '{pct} % estimé',
  'map.hevyGroup': 'Dans Hevy : {group}',
  'unit.setsPerWeek': 'séries/sem.',
  'muscles.title': 'Tous les muscles',
  'muscles.note':
    'Séries par semaine pour chaque muscle. La partie ombrée de chaque barre est la zone de progression, de 10 à 20 séries.',
  'lifting.title': 'Haltérophilie',
  'lifting.note':
    'Arrachés, épaulés et jetés travaillent la technique et la puissance plus que le volume musculaire : ils sont comptés ici, pas sur la carte.',
  'lifting.sets': 'séries',
  'lifting.reps': 'répétitions',
  'lifting.tonnage': 'soulevés',
  'lifting.snatch': 'Arraché',
  'lifting.clean': 'Épaulé',
  'lifting.jerk': 'Jeté',
  'lifting.clean_and_jerk': 'Épaulé-jeté',
  'lifting.pull': 'Tirages',
  'lifting.squat': 'Squats',
  'region.chest': 'Pectoraux',
  'region.shoulders': 'Épaules',
  'region.arms': 'Bras',
  'region.back': 'Dos',
  'region.core': 'Tronc',
  'region.legs': 'Jambes',
  'region.neck': 'Cou',

  'exercises.title': 'Mes exercices perso',
  'exercises.intro':
    'Hevy range les exercices perso dans un seul grand groupe : leurs muscles sont donc devinés. Associez chacun à un exercice de base, ou choisissez vous-même ses muscles.',
  'exercises.sets': '{n} séries sur la dernière année',
  'exercises.matched': 'Compté comme {title}',
  'exercises.ownMuscles': 'Compté avec vos propres muscles',
  'exercises.undo': 'Annuler',
  'exercises.none': 'Aucun exercice de base proche.',
  'exercises.empty':
    'Aucun exercice personnalisé sur la dernière année : tout est compté précisément.',
  'exercises.demoReadOnly': 'Données de démo : les choix ne sont pas enregistrés.',
  'confidence.exact': 'même nom',
  'confidence.high': 'très proche',
  'confidence.medium': 'possible',
  'confidence.low': 'peu probable',

  'settings.forget': 'Se déconnecter et supprimer mes données',
  'settings.forgetConfirm':
    'Supprimer tout ce que l’application conserve sur vous ? Retirez aussi l’accès dans Hevy, sous Apps et plugins IA.',
  'error.hevy': 'Hevy est injoignable pour le moment.',
  'error.retry': 'Réessayer',
  loading: 'Chargement de vos séances…',
  'hevy.shoulders': 'Épaules',
  'hevy.chest': 'Pectoraux',
  'hevy.biceps': 'Biceps',
  'hevy.triceps': 'Triceps',
  'hevy.forearms': 'Avant-bras',
  'hevy.lats': 'Dorsaux',
  'hevy.upper_back': 'Haut du dos',
  'hevy.traps': 'Trapèzes',
  'hevy.lower_back': 'Bas du dos',
  'hevy.abdominals': 'Abdominaux',
  'hevy.quadriceps': 'Quadriceps',
  'hevy.hamstrings': 'Ischio-jambiers',
  'hevy.glutes': 'Fessiers',
  'hevy.abductors': 'Abducteurs',
  'hevy.adductors': 'Adducteurs',
  'hevy.calves': 'Mollets',
  'hevy.neck': 'Cou',
  'hevy.cardio': 'Cardio',
  'hevy.full_body': 'Corps entier',
  'hevy.other': 'Autre',
  'nav.overview': 'Vue d’ensemble',
  'nav.byMuscle': 'Par muscle',
  'muscle.label': 'Muscle',
  'muscle.estimated': '{pct} % de ces séries sont estimées à partir des groupes Hevy.',
  'muscle.estimatedLink': 'Associer vos exercices perso',
  'muscle.sources': 'Vos exercices pour ce muscle',
  'muscle.sourcesNote':
    'Vos séries de chaque exercice par semaine, multipliées par la part de ce muscle.',
  'muscle.noSets': 'Aucune série pour ce muscle sur la période.',
  'muscle.exercises': 'Tous les exercices qui le travaillent',
  'muscle.search': 'Filtrer par nom',
  'muscle.none': 'Aucun exercice ne correspond.',
  'muscle.also': 'Aussi : {list}',
  'muscle.sets': '{n} séries',
  'muscle.edit': 'Modifier ses muscles',
  'badge.custom': 'Perso',
  'badge.estimate': 'Estimé',
  'badge.lifting': 'Haltérophilie, comptée à part',
  'level.target': 'Principal',
  'level.strong': 'Fort',
  'level.synergist': 'Moyen',
  'level.minor': 'Léger',
  'editor.title': 'Muscles de « {title} »',
  'editor.hint': 'Pour une série de cet exercice, combien compte chaque muscle ?',
  'editor.weightOf': 'Part de {name}',
  'editor.remove': 'Retirer {name}',
  'editor.add': 'Ajouter un muscle',
  'editor.choose': 'Choisir…',
  'editor.empty': 'Ajoutez au moins un muscle.',
  'editor.save': 'Enregistrer',
  'editor.saving': 'Enregistrement…',
  'editor.cancel': 'Annuler',
  'editor.failed': 'Échec de l’enregistrement. Réessayez.',
  'editor.demo': 'Données de démo : rien n’est enregistré.',
  'exercises.chooseMuscles': 'Choisir les muscles moi-même',
  'exercises.editMuscles': 'Modifier les muscles',
  'map3d.label': 'Vos muscles en 3D, colorés selon les séries par semaine',
  'map3d.views': 'Tourner la figure',
  'map3d.hint': 'Glissez pour tourner · touchez un muscle',
  'zone.none': 'Pas travaillé',
  'zone.low': 'Peu travaillé',
  'zone.maintenance': 'Entretien',
  'zone.growth': 'Zone de progression',
  'zone.high': 'Volume élevé',
  'nav.label': 'Sections',
  'nav.languageLabel': 'Passer en anglais',
  'period.short.4': '4 sem.',
  'period.short.12': '3 mois',
  'period.short.26': '6 mois',
  'period.short.52': '1 an',
  'period.long.4': '4 dernières semaines',
  'period.long.12': '3 derniers mois',
  'period.long.26': '6 derniers mois',
  'period.long.52': '12 derniers mois',
  'zones.title': 'Vos muscles par zone',
  'zones.muscles': '{n}',
  'zones.source':
    'Séries par semaine, chaque série comptée selon la part du muscle dans l’exercice. Zone de progression d’après Schoenfeld et al. 2017 et Baz-Valle et al. 2022.',
  'zoneRange.none': '0',
  'zoneRange.low': 'moins de 4',
  'zoneRange.maintenance': '4 à 10',
  'zoneRange.growth': '10 à 20',
  'zoneRange.high': 'plus de 20',
  'insight.priorities': 'À travailler en priorité',
  'insight.missing': 'Environ {n} séries de plus par semaine pour la zone de progression',
  'insight.allGood':
    'Tous vos muscles principaux sont dans la zone de progression. Continuez comme ça.',
  'insight.ratio': '{ratio} plus de séries d’un côté que de l’autre.',
  'pair.delts': 'Épaule : avant et arrière',
  'pair.thighs': 'Cuisse : avant et arrière',
  'pair.torso': 'Pectoraux et haut du dos',
  'pair.arms': 'Biceps et triceps',
  'insight.hidden': 'Ce que Hevy ne montre pas',
  'insight.hevySays': 'Hevy range tout cela dans un seul groupe, « {group} ». Muscle par muscle :',
  'insight.estimated': '{pct} % de vos séries sont estimées',
  'insight.estimatedText':
    'Elles viennent d’exercices perso que Hevy range seulement dans un grand groupe. Dites à quoi ils correspondent et la carte devient plus précise.',
  'insight.estimatedLink': 'Associer vos exercices perso',
  'app.short': 'Muscle Map',
  'verdict.none':
    'Aucune série pour ce muscle sur la période : environ {n} par semaine l’amèneraient dans la zone de progression.',
  'verdict.low':
    'Environ {n} séries de plus par semaine pour atteindre la zone de progression (10 à 20).',
  'verdict.maintenance':
    'Assez pour l’entretenir. Environ {n} séries de plus par semaine pour la zone de progression.',
  'verdict.growth': 'Dans la zone de progression : 10 à 20 séries par semaine.',
  'verdict.high':
    'Plus de 20 séries par semaine : le volume en plus aide encore, avec des gains plus faibles.',
  'reco.title': 'Pour atteindre la zone de progression',
  'reco.note':
    'Une seule de ces options suffit. Les exercices que vous faites déjà passent en premier.',
  'reco.known': 'Vous le faites déjà',
  'reco.more': '+{n} séries/sem.',
  'reco.sets': '{n} séries/sem.',
  'exercises.toMatch': 'À associer ({n})',
  'exercises.matchedTitle': 'Déjà associés ({n})',
  'exercises.looksLike': 'Ressemble à',
  'exercises.useIt': 'Utiliser',
  'exercises.or': 'Ou :',
  'exercises.estimatedNow': 'Deviné pour l’instant :',
  'editor.scale': 'Un point : le muscle aide un peu. Quatre : il fait l’essentiel du travail.',
  'panel.close': 'Fermer',
  'panel.open': 'Exercices et conseils',
  'view.label': 'Colorer selon',
  'view.muscles': 'Muscle Map',
  'view.hevy': 'Comme Hevy',
  'view.hevyNote':
    'Hevy donne un seul chiffre par groupe : chaque groupe forme un seul bloc de couleur. Touchez-en un pour voir ce qu’il cache.',
  'zones.hint': 'Touchez une zone pour n’afficher que ses muscles.',
  'panel.details': 'Détails',
  'zones.accessories':
    '{n} petits muscles annexes (cou, avant-bras, fléchisseurs de hanche…) non travaillés restent en gris : peu de gens les travaillent exprès.',
  'panel.hevyKicker': 'Dans Hevy, un seul groupe',
  'panel.hevySplit': 'Muscle Map le découpe en {n} muscles :',
  'panel.hevyHow':
    'Hevy compte une série entière pour le groupe principal de chaque exercice ; Muscle Map répartit chaque série entre les muscles qu’il travaille.',
  'panel.backToMuscles': 'Revenir à la vue détaillée',
};

const DICTIONARIES: Record<Lang, Record<TranslationKey, string>> = { en: EN, fr: FR };

@Injectable({ providedIn: 'root' })
export class I18n {
  readonly lang = signal<Lang>(navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en');

  t(key: TranslationKey, params: Record<string, string | number> = {}): string {
    return DICTIONARIES[this.lang()][key].replace(/\{(\w+)\}/g, (_, name: string) =>
      String(params[name] ?? ''),
    );
  }

  number(value: number, fractionDigits = 1): string {
    return new Intl.NumberFormat(this.lang(), {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(value);
  }

  /** Hevy's name for one of its muscle groups, in the current language. */
  hevyGroup(group: string): string {
    const key = `hevy.${group}` as TranslationKey;
    return key in EN ? this.t(key) : group;
  }

  toggle(): void {
    this.lang.update((lang) => (lang === 'en' ? 'fr' : 'en'));
    document.documentElement.lang = this.lang();
  }
}

/** `{{ 'key' | t: { n: 3 } }}`, re-evaluated when the language changes. */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18n);

  transform(key: TranslationKey, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}
