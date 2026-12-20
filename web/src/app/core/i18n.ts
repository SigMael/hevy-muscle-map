import { Injectable, Pipe, PipeTransform, inject, signal } from '@angular/core';

export type Lang = 'en' | 'fr';

const EN = {
  'app.name': 'Muscle Map for Hevy',
  'app.tagline': 'See exactly which muscles your Hevy workouts train.',
  'app.independent': 'Independent companion app, not affiliated with or endorsed by Hevy.',
  'nav.exercises': 'My exercises',
  'nav.demo': 'Demo data',
  'nav.logout': 'Log out',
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
  'period.weeks': '{n} weeks',
  'hero.sets': 'working sets per week',
  'hero.workouts': '{n} workouts over {weeks} weeks',
  'map.front': 'Front',
  'map.back': 'Back',
  'map.legend': 'Sets per week',
  'map.untrained': 'Not trained',
  'map.estimated': '{pct}% estimated',
  'map.hevyGroup': 'In Hevy: {group}',
  'map.title': 'Where your sets went',
  'unit.setsPerWeek': 'sets/week',
  'muscles.title': 'By muscle',
  'muscles.note':
    'Fractional sets: a set counts 1 for the muscles an exercise targets and a fraction for the others, as in recent dose-response research.',
  'estimated.callout':
    '{pct}% of this volume is estimated from Hevy’s muscle groups, because it comes from custom exercises.',
  'estimated.link': 'Match my custom exercises',
  'compare.title': 'Hevy’s groups, split',
  'compare.note':
    'Hevy counts each set once, under the exercise’s main group. Here every muscle an exercise works gets its share.',
  'compare.hevy': 'Hevy',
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

  'exercises.title': 'Your custom exercises',
  'exercises.intro':
    'Custom exercises only have Hevy’s coarse groups, so their muscles are estimated. Pick the built-in exercise that moves the same way and its research-based weights apply, or choose the muscles yourself.',
  'exercises.sets': '{n} sets in the last year',
  'exercises.matched': 'Counted like {title}',
  'exercises.ownMuscles': 'Counted with your own muscles',
  'exercises.estimated': 'Estimated from Hevy’s groups',
  'exercises.use': 'Use {title}',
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
  'map.open': 'Tap or click a muscle to see the exercises that train it.',
  'muscle.label': 'Muscle',
  'muscle.estimated': '{pct}% of these sets are estimated from Hevy’s groups.',
  'muscle.estimatedLink': 'Map your custom exercises',
  'muscle.sources': 'Where these sets come from',
  'muscle.sourcesNote': 'Your sets of each exercise per week, times its weight on this muscle.',
  'muscle.noSets': 'No sets for this muscle over the period.',
  'muscle.exercises': 'Exercises that train it',
  'muscle.more': 'Show {n} more',
  'muscle.less': 'Show only yours',
  'muscle.noneDone': 'None done over the period.',
  'muscle.search': 'Filter by name',
  'muscle.none': 'No exercise matches.',
  'muscle.also': 'Also: {list}',
  'muscle.sets': '{n} sets',
  'muscle.edit': 'Edit its muscles',
  'badge.custom': 'Custom',
  'badge.estimate': 'Estimated',
  'badge.correction': 'Your choice',
  'badge.lifting': 'Weightlifting, counted apart',
  'level.target': 'Target',
  'level.strong': 'Strong',
  'level.synergist': 'Synergist',
  'level.minor': 'Minor',
  'levelHint.target': 'a set counts as 1 set',
  'levelHint.strong': 'a set counts as ¾ of a set',
  'levelHint.synergist': 'a set counts as ½ set',
  'levelHint.minor': 'a set counts as ¼ of a set',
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
  'exercises.countsFor': 'Counts for: {list}',
  'exercises.chooseMuscles': 'Choose the muscles',
  'exercises.editMuscles': 'Edit the muscles',
};

export type TranslationKey = keyof typeof EN;

const FR: Record<TranslationKey, string> = {
  'app.name': 'Muscle Map pour Hevy',
  'app.tagline': 'Voyez précisément quels muscles vos séances Hevy font travailler.',
  'app.independent':
    'Application compagnon indépendante, ni affiliée à Hevy ni approuvée par Hevy.',
  'nav.exercises': 'Mes exercices',
  'nav.demo': 'Données de démo',
  'nav.logout': 'Se déconnecter',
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
  'period.weeks': '{n} semaines',
  'hero.sets': 'séries de travail par semaine',
  'hero.workouts': '{n} séances sur {weeks} semaines',
  'map.front': 'Face',
  'map.back': 'Dos',
  'map.legend': 'Séries par semaine',
  'map.untrained': 'Non travaillé',
  'map.estimated': '{pct} % estimé',
  'map.hevyGroup': 'Dans Hevy : {group}',
  'map.title': 'Où vont vos séries',
  'unit.setsPerWeek': 'séries/sem.',
  'muscles.title': 'Par muscle',
  'muscles.note':
    'Séries fractionnaires : une série compte 1 pour les muscles ciblés et une fraction pour les autres, comme dans la recherche récente sur la relation dose-réponse.',
  'estimated.callout':
    '{pct} % de ce volume est estimé à partir des groupes Hevy, car il vient d’exercices personnalisés.',
  'estimated.link': 'Associer mes exercices perso',
  'compare.title': 'Les groupes Hevy, détaillés',
  'compare.note':
    'Hevy compte chaque série une fois, dans le groupe principal de l’exercice. Ici, chaque muscle sollicité reçoit sa part.',
  'compare.hevy': 'Hevy',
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

  'exercises.title': 'Vos exercices personnalisés',
  'exercises.intro':
    'Les exercices personnalisés n’ont que les groupes larges de Hevy : leurs muscles sont donc estimés. Choisissez l’exercice de base qui suit le même mouvement, et ses coefficients s’appliquent, ou choisissez vous-même les muscles.',
  'exercises.sets': '{n} séries sur la dernière année',
  'exercises.matched': 'Compté comme {title}',
  'exercises.ownMuscles': 'Compté avec vos propres muscles',
  'exercises.estimated': 'Estimé à partir des groupes Hevy',
  'exercises.use': 'Utiliser {title}',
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
  'map.open': 'Touchez ou cliquez un muscle pour voir les exercices qui le travaillent.',
  'muscle.label': 'Muscle',
  'muscle.estimated': '{pct} % de ces séries sont estimées à partir des groupes Hevy.',
  'muscle.estimatedLink': 'Associer vos exercices perso',
  'muscle.sources': 'D’où viennent ces séries',
  'muscle.sourcesNote':
    'Vos séries de chaque exercice par semaine, multipliées par la part de ce muscle.',
  'muscle.noSets': 'Aucune série pour ce muscle sur la période.',
  'muscle.exercises': 'Les exercices qui le travaillent',
  'muscle.more': 'Voir les {n} autres',
  'muscle.less': 'Voir seulement les vôtres',
  'muscle.noneDone': 'Aucun fait sur la période.',
  'muscle.search': 'Filtrer par nom',
  'muscle.none': 'Aucun exercice ne correspond.',
  'muscle.also': 'Aussi : {list}',
  'muscle.sets': '{n} séries',
  'muscle.edit': 'Modifier ses muscles',
  'badge.custom': 'Perso',
  'badge.estimate': 'Estimé',
  'badge.correction': 'Votre choix',
  'badge.lifting': 'Haltérophilie, comptée à part',
  'level.target': 'Cible',
  'level.strong': 'Fort',
  'level.synergist': 'Synergiste',
  'level.minor': 'Mineur',
  'levelHint.target': 'une série compte pour 1 série',
  'levelHint.strong': 'une série compte pour ¾ de série',
  'levelHint.synergist': 'une série compte pour ½ série',
  'levelHint.minor': 'une série compte pour ¼ de série',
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
  'exercises.countsFor': 'Compte pour : {list}',
  'exercises.chooseMuscles': 'Choisir les muscles',
  'exercises.editMuscles': 'Modifier les muscles',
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
