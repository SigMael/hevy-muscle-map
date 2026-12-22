import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { AdvancedMode } from '../../core/advanced';
import { Api } from '../../core/api';
import { FOCUS_LIMIT, Focus } from '../../core/focus';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { Verdict, missingSets, recommendations, targetOf, verdictOf } from '../../core/insights';
import { Library, LibraryExercise, MuscleInfo, MuscleLine, Region } from '../../core/models';
import {
  LEVELS,
  Level,
  REGIONS,
  byWeight,
  isCompetitionLift,
  levelOf,
  muscleName,
  shortName,
} from '../../core/muscles';
import { MyMusclesStore } from '../../core/my-muscles';
import { Period } from '../../core/period';
import { isAccountProblem } from '../../core/problem';
import { prefersDark } from '../../core/theme';
import { Zone, muscleColor, zoneOf } from '../../core/zones';
import { ExerciseWeights } from '../../shared/exercise-weights';
import { LevelDots } from '../../shared/level-dots';
import { MuscleEditor } from '../../shared/muscle-editor';
import { PeriodPicker } from '../../shared/period-picker';
import { VolumeBar } from '../../shared/volume-bar';
import { LoadProblem } from '../connect/load-problem';

/** An exercise as seen from the selected muscle. */
interface Row {
  exercise: LibraryExercise;
  weight: number;
  level: Level;
  /** The other muscles it trains, heaviest first. */
  others: string;
  /** Sets per week it brings to this muscle: 0 for competition lifts, kept apart. */
  perWeek: number;
}

const OTHERS_SHOWN = 3;

/**
 * One muscle: where it stands against its target, what to add to get there, the
 * exercises that feed it now, and every exercise that trains it, folded away.
 */
@Component({
  selector: 'app-muscle-page',
  imports: [
    TranslatePipe,
    RouterLink,
    LoadProblem,
    PeriodPicker,
    MuscleEditor,
    VolumeBar,
    LevelDots,
    ExerciseWeights,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './muscle-page.html',
  styleUrl: './muscle-page.css',
})
export class MusclePage {
  /** Set by the `/demo/...` routes: synthetic data, no account needed. */
  readonly demo = input(false);
  /** The `:muscle` route parameter; the first muscle when absent. */
  readonly muscle = input<string>();

  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly period = inject(Period);
  private readonly dark = prefersDark();

  protected readonly myMuscles = inject(MyMusclesStore);
  protected readonly advanced = inject(AdvancedMode);
  private readonly focus = inject(Focus);
  private readonly useDemo = effect(() => this.myMuscles.use(this.demo()));
  protected readonly library = httpResource<Library>(() =>
    this.api.libraryUrl(this.period.weeks(), this.demo(), this.myMuscles.version()),
  );
  /** The last library received, kept on screen while the next one loads. */
  protected readonly shown = linkedSignal<Library | undefined, Library | undefined>({
    source: () => (this.library.hasValue() ? this.library.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  /** The page cannot show anything: nothing loaded yet, or no account to load from. */
  protected readonly blocked = computed(() => {
    const error = this.library.error();
    return !!error && (!this.shown() || isAccountProblem(error));
  });
  /** The weights set by hand could not be saved. */
  protected readonly weightsFailed = signal(false);

  protected readonly query = signal('');
  /** The custom exercise whose muscles are being edited. */
  protected readonly editing = signal<string | null>(null);

  protected readonly selected = computed<MuscleLine | undefined>(() => {
    const muscles = this.shown()?.muscles ?? [];
    return muscles.find((m) => m.id === this.muscle()) ?? muscles[0];
  });
  protected readonly regions = computed(() =>
    REGIONS.map((region) => ({
      region,
      muscles: (this.shown()?.muscles ?? []).filter((m) => m.region === region),
    })).filter((group) => group.muscles.length > 0),
  );

  protected readonly zone = computed<Zone>(() => zoneOf(this.selected()?.sets_per_week ?? 0));
  protected readonly zoneColor = computed(() => {
    const muscle = this.selected();
    return muscle ? muscleColor(muscle.id, muscle.sets_per_week, this.dark()) : '';
  });
  /** Whether the user wants to bring this muscle up: it then aims for more sets. */
  protected readonly focused = computed(() =>
    this.focus.of(this.demo()).includes(this.selected()?.id ?? ''),
  );
  protected readonly focusFull = computed(() => {
    const listed = this.shown()?.muscles ?? [];
    const chosen = this.focus.of(this.demo()).filter((id) => listed.some((m) => m.id === id));
    return chosen.length >= FOCUS_LIMIT;
  });
  protected readonly focusLimit = FOCUS_LIMIT;
  protected readonly target = computed(() => targetOf(this.focused()));
  protected readonly missing = computed(() =>
    missingSets(this.selected()?.sets_per_week ?? 0, this.focused()),
  );
  protected readonly verdict = computed(() =>
    verdictOf(this.selected()?.sets_per_week ?? 0, this.focused()),
  );
  protected readonly estimatedPercent = computed(() =>
    Math.round((this.selected()?.estimated_share ?? 0) * 100),
  );

  /** Every exercise that trains the selected muscle. */
  private readonly rows = computed<Row[]>(() => {
    const library = this.shown();
    const muscle = this.selected();
    if (!library || !muscle) return [];
    return library.exercises
      .filter((exercise) => exercise.muscles[muscle.id] !== undefined)
      .map((exercise) => {
        const weight = exercise.muscles[muscle.id];
        const others = byWeight(exercise.muscles, library.muscles).filter(
          (m) => m.id !== muscle.id,
        );
        const names = others.slice(0, OTHERS_SHOWN).map((m) => this.short(m));
        if (others.length > OTHERS_SHOWN) names.push(`+${others.length - OTHERS_SHOWN}`);
        return {
          exercise,
          weight,
          level: levelOf(weight),
          others: names.join(', '),
          perWeek: isCompetitionLift(exercise)
            ? 0
            : (exercise.working_sets * weight) / library.averaged_weeks,
        };
      });
  });

  /** What to add to reach the target. */
  protected readonly recommended = computed(() => {
    const library = this.shown();
    const muscle = this.selected();
    return library && muscle ? recommendations(library, muscle.id, this.target()) : [];
  });

  /** The exercises that brought sets to this muscle over the period, biggest first. */
  protected readonly sources = computed(() => {
    const sources = this.rows()
      .filter((row) => row.perWeek > 0)
      .sort((a, b) => b.perWeek - a.perWeek);
    const max = sources[0]?.perWeek ?? 0;
    return sources.map((row) => ({ row, width: max > 0 ? (row.perWeek / max) * 100 : 0 }));
  });

  protected readonly total = computed(() => this.rows().length);

  /** Every exercise by level, those done first; a search narrows it down. */
  protected readonly sections = computed(() => {
    const query = fold(this.query().trim());
    const matching = this.rows().filter(
      (row) => query === '' || fold(row.exercise.title).includes(query),
    );
    return LEVELS.map(({ level, weight }) => ({
      level,
      weight,
      rows: matching
        .filter((row) => row.level === level)
        .sort(
          (a, b) =>
            b.exercise.working_sets - a.exercise.working_sets ||
            Number(!!b.exercise.common) - Number(!!a.exercise.common) ||
            a.exercise.title.localeCompare(b.exercise.title),
        ),
    })).filter((section) => section.rows.length > 0);
  });

  protected name(muscle: MuscleInfo): string {
    return muscleName(muscle, this.i18n.lang());
  }

  protected short(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected open(muscleId: string): void {
    this.editing.set(null);
    this.weightsFailed.set(false);
    this.query.set('');
    this.router.navigate([this.demo() ? '/demo/muscles' : '/muscles', muscleId]);
  }

  protected setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected regionKey(region: Region): TranslationKey {
    return `region.${region}`;
  }

  protected levelKey(level: Level): TranslationKey {
    return `level.${level}`;
  }

  protected zoneKey(zone: Zone): TranslationKey {
    return `zone.${zone}`;
  }

  protected verdictKey(verdict: Verdict): TranslationKey {
    return `verdict.${verdict}`;
  }

  protected toggleFocus(muscle: MuscleLine): void {
    this.focus.toggle(muscle.id, this.shown()?.muscles ?? [], this.demo());
  }

  /**
   * A muscle of the user's: which exercises work it and how much, as they set it. For an
   * added muscle, those they picked; for a part of a split muscle, what it inherits from the
   * original muscle unless they changed it (removing an exercise sets it to 0).
   */
  /** An added muscle or a part: the user can say which exercises work it, and how much. */
  protected readonly ownMuscle = computed(() => {
    const muscle = this.selected();
    if (!muscle || (muscle.origin !== 'added' && muscle.origin !== 'part')) return null;
    const weights: Record<string, number> = {};
    for (const exercise of this.shown()?.exercises ?? []) {
      const weight = exercise.muscles[muscle.id];
      if (weight) weights[exercise.template_id] = weight;
    }
    return { kind: muscle.origin, weights };
  });

  /** Keeps what the user changed: a new weight, or 0 for an exercise taken off. */
  protected saveOwnWeights(weights: Record<string, number>): void {
    const muscle = this.selected();
    const own = this.ownMuscle();
    if (!muscle || !own) return;
    const changes: Record<string, number> = {};
    for (const id of Object.keys(own.weights)) {
      if (!(id in weights)) changes[id] = 0;
    }
    for (const [id, weight] of Object.entries(weights)) {
      if (own.weights[id] !== weight) changes[id] = weight;
    }
    const setup = this.myMuscles.setup();
    this.weightsFailed.set(false);
    this.myMuscles
      .save({
        ...setup,
        weights: { ...setup.weights, [muscle.id]: { ...setup.weights[muscle.id], ...changes } },
      })
      .subscribe({ error: () => this.weightsFailed.set(true) });
  }

  protected edited(): void {
    this.editing.set(null);
    this.library.reload();
  }
}

/** Lower case without accents, to filter titles the way people type. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}
