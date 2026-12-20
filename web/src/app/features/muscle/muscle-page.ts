import { HttpErrorResponse, httpResource } from '@angular/common/http';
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

import { Api } from '../../core/api';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { recommendations } from '../../core/insights';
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
import { prefersDark } from '../../core/theme';
import { GROWTH_FROM, Zone, muscleColor, zoneOf } from '../../core/zones';
import { ExerciseWeights } from '../../shared/exercise-weights';
import { LevelDots } from '../../shared/level-dots';
import { MuscleEditor } from '../../shared/muscle-editor';
import { PeriodPicker } from '../../shared/period-picker';
import { VolumeBar } from '../../shared/volume-bar';
import { ConnectPanel } from '../connect/connect';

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
 * One muscle: where it stands against the growth zone, what to add to get there, the
 * exercises that feed it now, and every exercise that trains it, folded away.
 */
@Component({
  selector: 'app-muscle-page',
  imports: [
    TranslatePipe,
    RouterLink,
    ConnectPanel,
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
  private readonly useDemo = effect(() => this.myMuscles.use(this.demo()));
  protected readonly library = httpResource<Library>(() =>
    this.api.libraryUrl(this.period.weeks(), this.demo(), this.myMuscles.version()),
  );
  /** The last library received, kept on screen while the next one loads. */
  protected readonly shown = linkedSignal<Library | undefined, Library | undefined>({
    source: () => (this.library.hasValue() ? this.library.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  protected readonly notConnected = computed(() => {
    const error = this.library.error();
    return error instanceof HttpErrorResponse && error.status === 401;
  });
  protected readonly failed = computed(
    () => this.library.error() !== undefined && !this.notConnected(),
  );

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
  protected readonly missing = computed(() =>
    Math.max(0, Math.ceil(GROWTH_FROM - (this.selected()?.sets_per_week ?? 0))),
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
            : (exercise.working_sets * weight) / library.weeks,
        };
      });
  });

  /** What to add to reach the growth zone. */
  protected readonly recommended = computed(() => {
    const library = this.shown();
    const muscle = this.selected();
    return library && muscle ? recommendations(library, muscle.id) : [];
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

  protected verdictKey(zone: Zone): TranslationKey {
    return `verdict.${zone}`;
  }

  /**
   * A muscle of the user's: which exercises work it and how much, as they set it. For an
   * added muscle, those they picked; for a part of a split muscle, what it inherits from the
   * original muscle unless they changed it (removing an exercise sets it to 0).
   */
  protected readonly ownMuscle = computed(() => {
    const muscle = this.selected();
    const setup = this.myMuscles.setup();
    if (!muscle) return null;
    const added = setup.added.find((a) => a.id === muscle.id);
    if (added) return { kind: 'added' as const, weights: added.exercises };
    const part = setup.splits.flatMap((s) => s.parts).find((p) => p.id === muscle.id);
    if (!part) return null;
    const weights: Record<string, number> = {};
    for (const exercise of this.shown()?.exercises ?? []) {
      const weight = exercise.muscles[muscle.id];
      if (weight) weights[exercise.template_id] = weight;
    }
    return { kind: 'part' as const, weights };
  });

  protected saveOwnWeights(weights: Record<string, number>): void {
    const muscle = this.selected();
    const own = this.ownMuscle();
    if (!muscle || !own) return;
    const setup = this.myMuscles.setup();
    if (own.kind === 'added') {
      this.myMuscles
        .save({
          ...setup,
          added: setup.added.map((a) => (a.id === muscle.id ? { ...a, exercises: weights } : a)),
        })
        .subscribe();
      return;
    }
    // A part keeps only what differs from what it inherits; a removed exercise counts 0.
    const exercises: Record<string, number> = {};
    for (const [id, weight] of Object.entries(own.weights)) {
      if (!(id in weights)) exercises[id] = 0;
    }
    for (const [id, weight] of Object.entries(weights)) {
      if (own.weights[id] !== weight) exercises[id] = weight;
    }
    this.myMuscles
      .save({
        ...setup,
        splits: setup.splits.map((s) => ({
          ...s,
          parts: s.parts.map((p) =>
            p.id === muscle.id ? { ...p, exercises: { ...p.exercises, ...exercises } } : p,
          ),
        })),
      })
      .subscribe();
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
