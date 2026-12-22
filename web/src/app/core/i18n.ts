import { Injectable, Pipe, PipeTransform, inject, signal } from '@angular/core';

export type Lang = 'en' | 'fr';

const EN = {
  'app.name': 'Muscle Map for Hevy',
  'app.independent': 'Independent companion app, not affiliated with or endorsed by Hevy.',
  'nav.exercises': 'My exercises',
  'nav.demo': 'Demo data',
  'nav.mine': 'Use my Hevy workouts',
  'nav.language': 'Français',

  'connect.title': 'See which muscles your workouts really train',
  'connect.pitch':
    'Hevy counts your sets by broad muscle group: “Shoulders” lumps the front, side and rear delts together, “Biceps” hides the brachialis… Muscle Map splits your Hevy workouts over 31 muscles, with research-based weights for every exercise.',
  'connect.button': 'Connect with Hevy',
  'connect.demo': 'Try the demo first',
  'connect.privacy.title': 'What happens with your data',
  'connect.privacy.read':
    'Read-only access to your workouts, routines and exercises. Nothing is written to your Hevy account.',
  'connect.privacy.keep':
    'We keep only what the report needs: exercises, sets, reps and weights. No AI, no sharing, no ads.',
  'connect.privacy.delete':
    'Delete everything from this app at any time; revoke access in Hevy under Profile › Settings › Apps and AI plugins.',

  'period.label': 'Period',
  'hero.sets': 'working sets per week',
  'hero.workouts': '{n} {n|workout|workouts} over {weeks} {weeks|week|weeks}',
  'map.front': 'Front',
  'map.back': 'Back',
  'map.estimated': '{pct}% estimated',
  'map.hevyGroup': 'In Hevy: {group}',
  'unit.setsPerWeek': 'sets/week',
  'muscles.title': 'All muscles',
  'muscles.lifting':
    '{n} {n|set|sets} of snatches, cleans and jerks {n|counts|count} for no muscle: they train technique and power more than size.',
  'region.chest': 'Chest',
  'region.shoulders': 'Shoulders',
  'region.arms': 'Arms',
  'region.back': 'Back',
  'region.core': 'Core',
  'region.legs': 'Legs',
  'region.neck': 'Neck',

  'exercises.title': 'My custom exercises',
  'exercises.intro':
    'Hevy only files a custom exercise under a broad group. Say which Hevy exercise each one is, and its sets count for the right muscles.',
  'exercises.ownMuscles': 'Counted with your own muscles',
  'exercises.undo': 'Undo',
  'exercises.empty': 'No custom exercise in the last year: everything is counted precisely.',
  'exercises.demoReadOnly': 'Demo data: choices are not saved.',
  'confidence.exact': 'equivalent',
  'confidence.high': 'close match',
  'confidence.medium': 'possible match',
  'confidence.low': 'weak match',

  'settings.forget': 'Disconnect and delete my data',
  'settings.forgetConfirm':
    'Delete everything this app holds about you? Revoke access in Hevy too, under Apps and AI plugins.',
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
  'muscle.estimated':
    '{pct}% of these sets are estimated: they come from custom exercises you have not matched yet.',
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
  'exercises.editMuscles': 'Edit the muscles',
  'map3d.label': 'Your muscles in 3D, coloured by weekly sets',
  'map3d.views': 'Turn the figure',
  'map3d.hint': 'Drag to turn · tap a muscle',
  'zone.none': 'Not trained',
  'zone.low': 'Light',
  'zone.growth': 'Growth zone',
  'zone.solid': 'Solid volume',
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
    'Sets per week, each set counted for the exercise’s weight on the muscle. Marks after Pelland et al. (67 studies): from 4 sets the gain can be measured, 5 to 10 bring the most per set, then each set brings a little less.',
  'zoneRange.none': '0',
  'zoneRange.low': 'under 4',
  'zoneRange.growth': '4 to 10',
  'zoneRange.solid': '10 to 20',
  'zoneRange.high': 'over 20',
  'insight.ratio': '{ratio} more sets on one side than on the other.',
  'pair.delts': 'Front and rear delts',
  'pair.thighs': 'Quads and hamstrings',
  'pair.torso': 'Chest and upper back',
  'pair.arms': 'Biceps and triceps',
  'insight.estimated': '{pct}% of your sets are estimated',
  'insight.estimatedText':
    'They come from custom exercises you have not matched yet, counted as the built-in exercise their name matches or from Hevy’s broad groups. Confirm what they are and the map gets sharper.',
  'insight.estimatedLink': 'Match your custom exercises',
  'versus.kicker': 'Hevy next to Muscle Map',
  'versus.headline': 'One number for “{group}” in Hevy, a {ratio} gap in your training',
  'versus.note':
    'Sets per week. Hevy counts 1 set for an exercise’s primary group and 0.5 for each secondary one, warm-ups included. Muscle Map leaves warm-ups out and counts each set from 0.25 to 1 for every muscle it works.',
  'versus.explore': 'Compare on the figure',
  'insight.notCounted':
    '{pct}% of your sets are not counted at all: Hevy files their exercises under “Other” or “Full body”.',
  'insight.mostlyEstimated': 'Mostly estimated: match your custom exercises to be sure.',
  'versus.title': 'Hevy’s number for each group, and the muscles behind it',
  'versus.legendHevy': 'Hevy’s number for the group',
  'versus.legendYou': 'Your muscles',
  'versus.hevyNumber': 'Hevy {n}',
  'versus.youNumber': 'you {n}',
  'versus.youRange': 'you {from} to {to}',
  'versus.all': 'See all {n} groups',
  'versus.fewer': 'See fewer',
  'versus.source': 'How Hevy counts',
  'map3d.curtain': 'Share of the figure showing: {side}',
  'map3d.compareHint':
    'Left, Hevy: one number per group. Right, muscle by muscle. Slide the handle to see only one, tap a muscle for its numbers.',
  'hero.recent': 'Averages start at your first workout: {n} {n|week|weeks}, not the whole period.',
  'hero.emptyWeeks': '{n} {n|week|weeks} without a workout {n|counts|count} in the averages.',
  'import.title': 'Reading your Hevy workouts',
  'import.text': 'Only this first time. A long history can take up to a minute.',
  'import.starting': 'Looking at your history…',
  'import.progress': 'About {read} workouts out of {total}',
  'import.kept': 'What was already read is kept.',
  'import.resume': 'Carry on',
  'problem.notConnected': 'Connect your Hevy account.',
  'problem.notSynced': 'Your workouts are not all here yet.',
  'problem.offline': 'Muscle Map cannot be reached. Check your connection.',
  'problem.hevyBusy': 'Hevy is limiting requests. Try again in a minute.',
  'problem.hevyDown': 'Hevy cannot be reached right now.',
  'problem.ours': 'Something went wrong on our side. Your Hevy data is safe.',
  'settings.forgetFailed': 'Nothing was deleted. Try again.',
  'exercises.undoFailed': 'Could not undo. Try again.',
  'app.short': 'Muscle Map',
  'verdict.solid':
    '10 to 20 sets a week: more growth than at a lower volume, each added set bringing a little less.',
  'verdict.high': 'Over 20 sets a week: more volume still helps some, with smaller returns.',
  'reco.title': 'To reach {target} sets a week',
  'reco.note': 'Any one of these is enough on its own. Exercises you already do come first.',
  'reco.known': 'You already do it',
  'reco.more': '+{n} {n|set|sets}/week',
  'reco.sets': '{n} {n|set|sets}/week',
  'exercises.bulkTitle': '{n} {n|exercise has|exercises have} a safe match',
  'exercises.bulkText':
    'Equivalent or close match, {sets} sets over the last year. Check them, untick any that is wrong, and match them in one go.',
  'exercises.bulkReview': 'Review them',
  'exercises.bulkApply': 'Match {n} {n|exercise|exercises}',
  'exercises.bulkClose': 'Close',
  'match.progress': 'Your map is {pct}% confirmed',
  'match.progressDetail':
    '{matched} matched · {left} to match. Sets of custom exercises that count with muscles you confirmed.',
  'match.tab.toMatch': 'To match ({n})',
  'match.tab.matched': 'Matched ({n})',
  'match.sets': '{n} {n|set|sets} a year',
  'match.todayGuess': 'Counts for now as {title}:',
  'match.todayGroups': 'Counts for now from Hevy’s groups:',
  'match.todayNone':
    'Not counted for now: Hevy files it under a group that says nothing about muscles, such as “Other”.',
  'match.noMuscle':
    'no muscle: snatches, cleans and jerks train technique and power more than size',
  'match.pick': 'Which Hevy exercise is it?',
  'match.search': 'Search another Hevy exercise…',
  'match.noResult': 'No exercise found.',
  'match.preview': 'With this choice, one set counts for:',
  'match.confirm': 'Confirm',
  'match.own': 'None of these: choose the muscles',
  'match.more': '+{n} light',
  'match.allDone': 'Every custom exercise is matched: your map counts only what you confirmed.',
  'match.noneMatched': 'No exercise matched yet.',
  'editor.scale': 'One dot: the muscle helps a little. Four: it does most of the work.',
  'panel.close': 'Close',
  'panel.open': 'Exercises and advice',
  'view.label': 'Colour by',
  'view.muscles': 'Muscle Map',
  'view.hevy': 'As in Hevy',
  'zones.hint': 'Tap a zone to show only its muscles.',
  'panel.details': 'Details',
  'panel.hevyKicker': 'In Hevy, a single group',
  'panel.hevySplit': 'Muscle Map splits it into {n} muscles:',
  'panel.hevyHow':
    'The line is Hevy’s number: 1 set for an exercise’s primary group, 0.5 for each secondary one, warm-ups included.',
  'panel.seeMuscle': 'See {name} on its own',
  'zones.useful': '4 to 20 sets, where muscles grow',
  'weeks.title': 'Week after week',
  'weeks.note': 'One square per week, coloured like the figure.',
  'weeks.trendNote': 'On the right, the last {n} weeks against the {n} before.',
  'weeks.hint': 'Touch a square to read its week.',
  'weeks.label': 'Sets by muscle and by week. Use the arrow keys to read them.',
  'weeks.total': '{dates}: {sets} {sets|set|sets} in all, {n} {n|workout|workouts}.',
  'weeks.cell': '{name}: {sets} sets.',
  'weeks.allSets': 'All sets',
  'weeks.up': 'up',
  'weeks.down': 'down',
  'weeks.steady': 'steady',
  'weeks.all': 'See all {n} muscles',
  'weeks.fewer': 'See fewer',
  'nav.routines': 'Routines',
  'problem.routinesNotAllowed':
    'To read your saved routines, Muscle Map needs one more permission from Hevy. Connect again to give it: your matches are kept.',
  'routines.title': 'Does my program cover what I need?',
  'routines.intro':
    'Pick a folder of saved routines and how long your cycle is: see what each muscle gets, before doing a single session.',
  'routines.none': 'No saved routine with sets in it. Create one in Hevy, then come back here.',
  'routines.program': 'Your program',
  'routines.folder': 'Folder',
  'routines.noFolder': 'My routines',
  'routines.cycle': 'Length of the cycle',
  'routines.less': 'One day less',
  'routines.more': 'One day more',
  'routines.average':
    'At your pace over the last {weeks} weeks ({n} sessions a week), it takes about {days} {days|day|days}.',
  'routines.turns':
    'A cycle is each ticked routine once: {n} {n|session|sessions} in {days} {days|day|days}, or {perWeek} a week.',
  'routines.days': '{n} {n|day|days}',
  'routines.perWeek':
    'Sets are then counted per 7 days, as the studies do, to compare them with what is enough.',
  'routines.sets': '{n} {n|set|sets}',
  'routines.pickOne': 'Tick at least one routine.',
  'routines.covered': '{covered} {covered|muscle|muscles} out of {total} {covered|gets|get} enough',
  'routines.allCovered': 'Every muscle gets enough',
  'routines.estimated':
    '{pct}% of these sets are estimated: they come from custom exercises you have not matched yet.',
  'routines.today': 'Today',
  'routines.planned': 'This program',
  'routines.hint':
    'Left, today. Right, this program. Slide the handle to see only one, tap a muscle for its numbers.',
  'routines.panel': '{today} today, {planned} with this program',
  'routines.shortTitle': 'What to add',
  'routines.shortNote':
    'One change per muscle, the priorities first. Try one: the figure and the numbers follow, your routines in Hevy stay as they are.',
  'routines.fixMore': '+{n} {n|set|sets} of {exercise} in “{routine}”',
  'routines.fixAdd': 'Add {n} {n|set|sets} of {exercise} to “{routine}”',
  'routines.missing': '{sets} of {target} sets',
  'routines.allShort': 'See all {n} muscles',
  'routines.high': 'Over {n} sets a week, where more brings the least: {list}.',
  'routines.try': 'Try',
  'routines.triedTitle': 'Changes to make in Hevy',
  'routines.undo': 'Undo',
  'routines.nothingToAdd': 'Nothing to add: every muscle gets enough.',
  'routines.noFix': 'No exercise to suggest for it.',
  'routines.uncounted': 'These exercises count for no muscle: {list}.',
  'routines.estimatedLink': 'Match my exercises',
  'routines.listTitle': 'Muscle by muscle',
  'routines.listNote':
    'The bar is this program, the line is your average over the last {weeks} weeks.',
  'nav.goals': 'Goals',
  'category.priority': 'Priority',
  'category.maintain': 'Maintain',
  'category.low': 'Low priority',
  'category.ignore': 'Ignored',
  'goals.title': 'What do you want for each muscle?',
  'goals.intro':
    'Drag a muscle to another section, or tap it. From then on, “enough” means enough for your goals, everywhere in the app.',
  'goals.section.priority': 'Priorities',
  'goals.section.maintain': 'To maintain',
  'goals.section.low': 'Low priority',
  'goals.section.ignore': 'Ignored',
  'goals.about.priority': 'The ones you want to bring up.',
  'goals.about.maintain': 'Enough not to lose anything, and to grow a little more.',
  'goals.about.low': 'Enough to keep the muscle you built, no more.',
  'goals.about.ignore': 'Never pointed out, and left out of your goals.',
  'goals.sets': 'Sets a week for this section',
  'goals.less': 'One set less',
  'goals.more': 'One set more',
  'goals.reached': 'goal reached',
  'goals.empty': 'Drag a muscle here.',
  'goals.many':
    '{n} priorities is a lot: the sets add up, and it gets hard to bring them all up at once.',
  'goals.covered':
    '{covered} {covered|muscle|muscles} out of {total} {covered|meets|meet} your goals',
  'goals.figureHint': 'Each muscle in the colour of its section. Tap one to move it.',
  'goals.source':
    'Defaults: 10 and 4 sets after Pelland et al. (67 studies), 4 being the least with a measurable gain. 2 is our choice: in young adults, a third of the usual sets, and even a ninth, kept the muscle (Bickel et al. 2011).',
  'goals.saving': 'Saving…',
  'goals.saved': 'Saved with your account.',
  'goals.failed': 'Your goals could not be saved.',
  'goals.reset': 'Back to the defaults',
  'goals.resetConfirm': 'Put every muscle and every number of sets back to the defaults?',
  'goals.moveTo': 'Put this muscle in',
  'goals.moved': '{name}: {section}',
  'goals.change': 'Change my goals',
  'goals.all': 'All my goals',
  'goals.forMuscle': 'What you want for this muscle',
  'goals.missing': 'About {n} more {n|set|sets} a week to reach {target}',
  'goals.reachedTarget': 'Goal of {target} {target|set|sets} a week reached',
  'goals.noPriority':
    'No priority yet: say which muscles you want to bring up, and which matter less.',
  'goals.others': 'Short of their goal too, in sets a week:',
  'verdict.none': 'No sets for this muscle over the period. You aim for {target} a week.',
  'verdict.short': 'About {n} more {n|set|sets} a week to reach your goal of {target}.',
  'verdict.kept':
    'Goal reached. Under 4 sets a week, expect to keep this muscle rather than to grow it.',
  'verdict.growth': 'Goal reached: enough to grow, and where each set brings the most.',
  'verdict.ignored': 'You ignore this muscle: it is never pointed out as lacking.',
  'routines.need':
    'Enough, for you, is {priority} {priority|set|sets} a week for your priorities, {maintain} for the muscles to maintain and {low} for the low priority ones.',
  'zones.ignored': '{n} {n|muscle|muscles} you ignore, left untrained, {n|stays|stay} grey.',
  'muscles.note':
    'Sets per week for each muscle. The line is your goal; the shaded part of each bar is 4 to 20 sets, where muscles grow.',
};

export type TranslationKey = keyof typeof EN;

const FR: Record<TranslationKey, string> = {
  'app.name': 'Muscle Map pour Hevy',
  'app.independent':
    'Application compagnon indépendante, ni affiliée à Hevy ni approuvée par Hevy.',
  'nav.exercises': 'Mes exercices',
  'nav.demo': 'Données de démo',
  'nav.mine': 'Utiliser mes séances Hevy',
  'nav.language': 'English',

  'connect.title': 'Voyez quels muscles vos séances travaillent vraiment',
  'connect.pitch':
    'Hevy compte vos séries par grand groupe musculaire : « Épaules » mélange l’avant, le côté et l’arrière de l’épaule, « Biceps » cache le brachial… Muscle Map répartit vos séances Hevy sur 31 muscles, avec pour chaque exercice des coefficients tirés de la recherche.',
  'connect.button': 'Se connecter avec Hevy',
  'connect.demo': 'Voir la démo d’abord',
  'connect.privacy.title': 'Ce que deviennent vos données',
  'connect.privacy.read':
    'Accès en lecture seule à vos séances, routines et exercices. Rien n’est écrit dans votre compte Hevy.',
  'connect.privacy.keep':
    'Seul ce dont le rapport a besoin est conservé : exercices, séries, répétitions et charges. Pas d’IA, pas de partage, pas de publicité.',
  'connect.privacy.delete':
    'Supprimez tout depuis l’application quand vous voulez ; retirez l’accès dans Hevy sous Profil › Réglages › Apps et plugins IA.',

  'period.label': 'Période',
  'hero.sets': 'séries de travail par semaine',
  'hero.workouts': '{n} {n|séance|séances} sur {weeks} {weeks|semaine|semaines}',
  'map.front': 'Face',
  'map.back': 'Dos',
  'map.estimated': '{pct} % estimé',
  'map.hevyGroup': 'Dans Hevy : {group}',
  'unit.setsPerWeek': 'séries/sem.',
  'muscles.title': 'Tous les muscles',
  'muscles.lifting':
    '{n} {n|série|séries} d’arraché, d’épaulé ou de jeté ne {n|compte|comptent} pour aucun muscle : {n|elle travaille|elles travaillent} la technique et la puissance plus que le volume.',
  'region.chest': 'Pectoraux',
  'region.shoulders': 'Épaules',
  'region.arms': 'Bras',
  'region.back': 'Dos',
  'region.core': 'Tronc',
  'region.legs': 'Jambes',
  'region.neck': 'Cou',

  'exercises.title': 'Mes exercices perso',
  'exercises.intro':
    'Hevy ne range un exercice perso que dans un grand groupe. Dites à quel exercice Hevy chacun correspond, et ses séries compteront pour les bons muscles.',
  'exercises.ownMuscles': 'Compté avec vos propres muscles',
  'exercises.undo': 'Annuler',
  'exercises.empty':
    'Aucun exercice personnalisé sur la dernière année : tout est compté précisément.',
  'exercises.demoReadOnly': 'Données de démo : les choix ne sont pas enregistrés.',
  'confidence.exact': 'équivalent',
  'confidence.high': 'très proche',
  'confidence.medium': 'possible',
  'confidence.low': 'peu probable',

  'settings.forget': 'Se déconnecter et supprimer mes données',
  'settings.forgetConfirm':
    'Supprimer tout ce que l’application conserve sur vous ? Retirez aussi l’accès dans Hevy, sous Apps et plugins IA.',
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
  'muscle.estimated':
    '{pct} % de ces séries sont estimées : elles viennent d’exercices perso pas encore associés.',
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
  'exercises.editMuscles': 'Modifier les muscles',
  'map3d.label': 'Vos muscles en 3D, colorés selon les séries par semaine',
  'map3d.views': 'Tourner la figure',
  'map3d.hint': 'Glissez pour tourner · touchez un muscle',
  'zone.none': 'Pas travaillé',
  'zone.low': 'Peu travaillé',
  'zone.growth': 'Zone de progression',
  'zone.solid': 'Volume soutenu',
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
    'Séries par semaine, chaque série comptée selon la part du muscle dans l’exercice. Repères d’après Pelland et al. (67 études) : dès 4 séries le gain se mesure, de 5 à 10 chaque série rapporte le plus, puis un peu moins.',
  'zoneRange.none': '0',
  'zoneRange.low': 'moins de 4',
  'zoneRange.growth': '4 à 10',
  'zoneRange.solid': '10 à 20',
  'zoneRange.high': 'plus de 20',
  'insight.ratio': '{ratio} plus de séries d’un côté que de l’autre.',
  'pair.delts': 'Épaule : avant et arrière',
  'pair.thighs': 'Cuisse : avant et arrière',
  'pair.torso': 'Pectoraux et haut du dos',
  'pair.arms': 'Biceps et triceps',
  'insight.estimated': '{pct} % de vos séries sont estimées',
  'insight.estimatedText':
    'Elles viennent d’exercices perso pas encore associés, comptés comme l’exercice de base dont le nom ressemble, ou d’après les grands groupes de Hevy. Confirmez à quoi ils correspondent et la carte devient plus précise.',
  'insight.estimatedLink': 'Associer vos exercices perso',
  'versus.kicker': 'Hevy et Muscle Map',
  'versus.headline':
    'Un seul chiffre pour «\u00a0{group}\u00a0» dans Hevy, un écart de\u00a0{ratio} chez vous',
  'versus.note':
    'Séries par semaine. Hevy compte 1 série pour le groupe principal de l’exercice et 0,5 pour chaque groupe secondaire, échauffements compris. Muscle Map laisse les échauffements de côté et compte chaque série de 0,25 à 1 pour chaque muscle travaillé.',
  'versus.explore': 'Comparer sur la figure',
  'insight.notCounted':
    '{pct} % de vos séries ne sont pas comptées du tout : Hevy range leurs exercices dans « Autre » ou « Corps entier ».',
  'insight.mostlyEstimated': 'Surtout estimé : associez vos exercices perso pour en être sûr.',
  'versus.title': 'Le chiffre de Hevy pour chaque groupe, et les muscles derrière',
  'versus.legendHevy': 'Chiffre de Hevy pour le groupe',
  'versus.legendYou': 'Vos muscles',
  'versus.hevyNumber': 'Hevy {n}',
  'versus.youNumber': 'vous {n}',
  'versus.youRange': 'vous {from} à {to}',
  'versus.all': 'Voir les {n} groupes',
  'versus.fewer': 'Réduire',
  'versus.source': 'Comment Hevy compte',
  'map3d.curtain': 'Part de la figure qui montre : {side}',
  'map3d.compareHint':
    'À gauche, Hevy : un chiffre par groupe. À droite, muscle par muscle. Glissez le curseur pour n’en voir qu’un, touchez un muscle pour ses chiffres.',
  'hero.recent':
    'Les moyennes partent de votre première séance : {n} {n|semaine|semaines}, pas toute la période.',
  'hero.emptyWeeks':
    '{n} {n|semaine sans séance compte|semaines sans séance comptent} dans les moyennes.',
  'import.title': 'Lecture de vos séances Hevy',
  'import.text':
    'Seulement cette première fois. Un long historique peut prendre jusqu’à une minute.',
  'import.starting': 'Consultation de votre historique…',
  'import.progress': 'Environ {read} séances sur {total}',
  'import.kept': 'Ce qui a déjà été lu est conservé.',
  'import.resume': 'Reprendre',
  'problem.notConnected': 'Connectez votre compte Hevy.',
  'problem.notSynced': 'Vos séances ne sont pas encore toutes là.',
  'problem.offline': 'Muscle Map est injoignable. Vérifiez votre connexion.',
  'problem.hevyBusy': 'Hevy limite les demandes. Réessayez dans une minute.',
  'problem.hevyDown': 'Hevy est injoignable pour le moment.',
  'problem.ours': 'Un problème est survenu de notre côté. Vos données Hevy ne risquent rien.',
  'settings.forgetFailed': 'Rien n’a été supprimé. Réessayez.',
  'exercises.undoFailed': 'Impossible d’annuler. Réessayez.',
  'app.short': 'Muscle Map',
  'verdict.solid':
    'De 10 à 20 séries par semaine : plus de progrès qu’à faible volume, chaque série ajoutée rapportant un peu moins.',
  'verdict.high':
    'Plus de 20 séries par semaine : le volume en plus aide encore, avec des gains plus faibles.',
  'reco.title': 'Pour atteindre {target} séries par semaine',
  'reco.note':
    'Une seule de ces options suffit. Les exercices que vous faites déjà passent en premier.',
  'reco.known': 'Vous le faites déjà',
  'reco.more': '+{n} {n|série|séries}/sem.',
  'reco.sets': '{n} {n|série|séries}/sem.',
  'exercises.bulkTitle': '{n} {n|exercice a|exercices ont} une correspondance sûre',
  'exercises.bulkText':
    'Équivalent ou très proche, {sets} séries sur la dernière année. Relisez, décochez ceux qui ne vont pas, et associez-les en une fois.',
  'exercises.bulkReview': 'Les relire',
  'exercises.bulkApply': 'Associer {n} {n|exercice|exercices}',
  'exercises.bulkClose': 'Fermer',
  'match.progress': 'Votre carte est confirmée à {pct} %',
  'match.progressDetail':
    '{matched} associés · {left} à associer. Part des séries d’exercices perso qui comptent avec des muscles que vous avez confirmés.',
  'match.tab.toMatch': 'À associer ({n})',
  'match.tab.matched': 'Associés ({n})',
  'match.sets': '{n} {n|série|séries} par an',
  'match.todayGuess': 'Compte pour l’instant comme {title} :',
  'match.todayGroups': 'Compte pour l’instant d’après les groupes Hevy :',
  'match.todayNone':
    'Pas compté pour l’instant : Hevy le range dans un groupe qui ne dit rien des muscles, comme « Autre ».',
  'match.noMuscle':
    'aucun muscle : arrachés, épaulés et jetés travaillent la technique et la puissance plus que le volume',
  'match.pick': 'À quel exercice Hevy correspond-il ?',
  'match.search': 'Chercher un autre exercice Hevy…',
  'match.noResult': 'Aucun exercice trouvé.',
  'match.preview': 'Avec ce choix, une série compte pour :',
  'match.confirm': 'Confirmer',
  'match.own': 'Aucun : choisir les muscles',
  'match.more': '+{n} {n|léger|légers}',
  'match.allDone':
    'Tous vos exercices perso sont associés : la carte ne compte que ce que vous avez confirmé.',
  'match.noneMatched': 'Aucun exercice associé pour l’instant.',
  'editor.scale': 'Un point : le muscle aide un peu. Quatre : il fait l’essentiel du travail.',
  'panel.close': 'Fermer',
  'panel.open': 'Exercices et conseils',
  'view.label': 'Colorer selon',
  'view.muscles': 'Muscle Map',
  'view.hevy': 'Comme Hevy',
  'zones.hint': 'Touchez une zone pour n’afficher que ses muscles.',
  'panel.details': 'Détails',
  'panel.hevyKicker': 'Dans Hevy, un seul groupe',
  'panel.hevySplit': 'Muscle Map le découpe en {n} muscles :',
  'panel.hevyHow':
    'Le trait est le chiffre de Hevy : 1 série pour le groupe principal de l’exercice, 0,5 pour chaque groupe secondaire, échauffements compris.',
  'panel.seeMuscle': 'Voir seulement : {name}',
  'zones.useful': '4 à 20 séries, là où un muscle progresse',
  'weeks.title': 'Semaine après semaine',
  'weeks.note': 'Un carré par semaine, coloré comme la figure.',
  'weeks.trendNote': 'À droite, les {n} dernières semaines comparées aux {n} précédentes.',
  'weeks.hint': 'Touchez un carré pour lire sa semaine.',
  'weeks.label': 'Séries par muscle et par semaine. Utilisez les flèches du clavier pour les lire.',
  'weeks.total': '{dates} : {sets} {sets|série|séries} en tout, {n} {n|séance|séances}.',
  'weeks.cell': '{name} : {sets} séries.',
  'weeks.allSets': 'Toutes séries',
  'weeks.up': 'en hausse',
  'weeks.down': 'en baisse',
  'weeks.steady': 'stable',
  'weeks.all': 'Voir les {n} muscles',
  'weeks.fewer': 'Réduire',
  'nav.routines': 'Routines',
  'problem.routinesNotAllowed':
    'Pour lire vos routines enregistrées, Muscle Map a besoin d’une autorisation de plus dans Hevy. Reconnectez-vous pour la donner : vos associations sont conservées.',
  'routines.title': 'Mon programme répond-il à mes besoins ?',
  'routines.intro':
    'Choisissez un dossier de routines enregistrées et la durée de votre cycle : voyez ce que chaque muscle reçoit, avant même de faire les séances.',
  'routines.none':
    'Aucune routine enregistrée avec des séries. Créez-en une dans Hevy, puis revenez ici.',
  'routines.program': 'Votre programme',
  'routines.folder': 'Dossier',
  'routines.noFolder': 'Mes routines',
  'routines.cycle': 'Durée du cycle',
  'routines.less': 'Un jour de moins',
  'routines.more': 'Un jour de plus',
  'routines.average':
    'À votre rythme des {weeks} dernières semaines ({n} séances par semaine), il dure environ {days} {days|jour|jours}.',
  'routines.turns':
    'Un cycle, c’est chaque routine cochée une fois : {n} {n|séance|séances} en {days} {days|jour|jours}, soit {perWeek} par semaine.',
  'routines.days': '{n} {n|jour|jours}',
  'routines.perWeek':
    'Les séries sont ensuite ramenées à 7 jours, l’unité des études, pour les comparer au volume suffisant.',
  'routines.sets': '{n} {n|série|séries}',
  'routines.pickOne': 'Cochez au moins une routine.',
  'routines.covered':
    '{covered} {covered|muscle|muscles} sur {total} en {covered|reçoit|reçoivent} assez',
  'routines.allCovered': 'Tous les muscles en reçoivent assez',
  'routines.estimated':
    '{pct} % de ces séries sont estimées : elles viennent d’exercices perso pas encore associés.',
  'routines.today': 'Aujourd’hui',
  'routines.planned': 'Ce programme',
  'routines.hint':
    'À gauche, aujourd’hui. À droite, ce programme. Glissez le curseur pour n’en voir qu’un, touchez un muscle pour ses chiffres.',
  'routines.panel': '{today} aujourd’hui, {planned} avec ce programme',
  'routines.shortTitle': 'Ce qu’il faut ajouter',
  'routines.shortNote':
    'Un changement par muscle, les priorités d’abord. Essayez-en un : la figure et les chiffres suivent, vos routines dans Hevy ne changent pas.',
  'routines.fixMore': '+{n} {n|série|séries} de {exercise} dans « {routine} »',
  'routines.fixAdd': 'Ajoutez {n} {n|série|séries} de {exercise} dans « {routine} »',
  'routines.missing': '{sets} séries sur {target}',
  'routines.allShort': 'Voir les {n} muscles',
  'routines.high':
    'Au-dessus de {n} séries par semaine, là où en ajouter rapporte le moins : {list}.',
  'routines.try': 'Essayer',
  'routines.triedTitle': 'Changements à faire dans Hevy',
  'routines.undo': 'Annuler',
  'routines.nothingToAdd': 'Rien à ajouter : tous les muscles en reçoivent assez.',
  'routines.noFix': 'Pas d’exercice à proposer.',
  'routines.uncounted': 'Ces exercices ne comptent pour aucun muscle : {list}.',
  'routines.estimatedLink': 'Associer mes exercices',
  'routines.listTitle': 'Muscle par muscle',
  'routines.listNote':
    'La barre est ce programme, le trait votre moyenne des {weeks} dernières semaines.',
  'nav.goals': 'Objectifs',
  'category.priority': 'Prioritaire',
  'category.maintain': 'À maintenir',
  'category.low': 'Moins prioritaire',
  'category.ignore': 'Ignoré',
  'goals.title': 'Que voulez-vous pour chaque muscle ?',
  'goals.intro':
    'Glissez un muscle vers une autre section, ou touchez-le. Ensuite, « assez » veut dire assez pour vos objectifs, partout dans l’application.',
  'goals.section.priority': 'Prioritaires',
  'goals.section.maintain': 'À maintenir',
  'goals.section.low': 'Moins prioritaires',
  'goals.section.ignore': 'Ignorés',
  'goals.about.priority': 'Ceux que vous voulez faire progresser.',
  'goals.about.maintain': 'Assez pour ne rien perdre, et progresser encore un peu.',
  'goals.about.low': 'De quoi garder le muscle construit, sans plus.',
  'goals.about.ignore': 'Jamais signalés, et absents de vos objectifs.',
  'goals.sets': 'Séries par semaine pour cette section',
  'goals.less': 'Une série de moins',
  'goals.more': 'Une série de plus',
  'goals.reached': 'objectif atteint',
  'goals.empty': 'Glissez un muscle ici.',
  'goals.many':
    '{n} priorités, c’est beaucoup : les séries s’additionnent, et il devient difficile de tout faire progresser à la fois.',
  'goals.covered':
    '{covered} {covered|muscle|muscles} sur {total} {covered|atteint|atteignent} vos objectifs',
  'goals.figureHint': 'Chaque muscle a la couleur de sa section. Touchez-en un pour le déplacer.',
  'goals.source':
    'Par défaut : 10 et 4 séries d’après Pelland et al. (67 études), 4 étant le minimum pour un gain mesurable. 2 est notre choix : chez de jeunes adultes, un tiers des séries habituelles, et même un neuvième, suffisait à garder le muscle (Bickel et al. 2011).',
  'goals.saving': 'Enregistrement…',
  'goals.saved': 'Enregistré avec votre compte.',
  'goals.failed': 'Vos objectifs n’ont pas pu être enregistrés.',
  'goals.reset': 'Revenir aux réglages de départ',
  'goals.resetConfirm':
    'Remettre tous les muscles et tous les nombres de séries aux réglages de départ ?',
  'goals.moveTo': 'Placer ce muscle dans',
  'goals.moved': '{name} : {section}',
  'goals.change': 'Modifier mes objectifs',
  'goals.all': 'Tous mes objectifs',
  'goals.forMuscle': 'Ce que vous voulez pour ce muscle',
  'goals.missing': 'Environ {n} {n|série|séries} de plus par semaine pour atteindre {target}',
  'goals.reachedTarget': 'Objectif de {target} {target|série|séries} par semaine atteint',
  'goals.noPriority':
    'Pas encore de priorité : dites quels muscles vous voulez faire progresser, et lesquels comptent moins.',
  'goals.others': 'Sous leur objectif aussi, en séries par semaine :',
  'verdict.none':
    'Aucune série pour ce muscle sur la période. Votre objectif est de {target} par semaine.',
  'verdict.short':
    'Environ {n} {n|série|séries} de plus par semaine pour atteindre votre objectif de {target}.',
  'verdict.kept':
    'Objectif atteint. Sous 4 séries par semaine, attendez-vous à garder ce muscle plutôt qu’à le développer.',
  'verdict.growth':
    'Objectif atteint : assez pour progresser, et là où chaque série rapporte le plus.',
  'verdict.ignored': 'Vous ignorez ce muscle : il n’est jamais signalé comme en retard.',
  'routines.need':
    'Pour vous, « assez » veut dire {priority} {priority|série|séries} par semaine pour vos priorités, {maintain} pour les muscles à maintenir et {low} pour les moins prioritaires.',
  'zones.ignored':
    '{n} {n|muscle ignoré|muscles ignorés}, non {n|travaillé|travaillés}, {n|reste|restent} en gris.',
  'muscles.note':
    'Séries par semaine pour chaque muscle. Le trait est votre objectif ; la partie grisée de chaque barre va de 4 à 20 séries, là où un muscle progresse.',
};

const DICTIONARIES: Record<Lang, Record<TranslationKey, string>> = { en: EN, fr: FR };

@Injectable({ providedIn: 'root' })
export class I18n {
  readonly lang = signal<Lang>(navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en');

  /**
   * The text of `key` with its `{name}` placeholders filled in. `{name|one|other}` picks
   * a word by the number `name`: `one` for 1 in English, under 2 in French.
   */
  t(key: TranslationKey, params: Record<string, string | number> = {}): string {
    return DICTIONARIES[this.lang()][key]
      .replace(/\{(\w+)\|([^|}]*)\|([^}]*)\}/g, (_, name: string, one: string, other: string) =>
        this.isOne(params[name]) ? one : other,
      )
      .replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''));
  }

  private isOne(value: string | number | undefined): boolean {
    const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
    return this.lang() === 'fr' ? Math.abs(n) < 2 : n === 1;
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
