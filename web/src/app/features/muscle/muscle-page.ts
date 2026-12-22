import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Api } from '../../core/api';
import {
  Category,
  categoryOf,
  isIgnored,
  missingSets,
  targetOf,
  withCategory,
} from '../../core/goals';
import { GoalsStore } from '../../core/goals-store';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { Verdict, recommendations, verdictOf } from '../../core/insights';
import { Library, LibraryExercise, MuscleInfo, MuscleLine, Region } from '../../core/models';
import {
  LEVELS,
  Level,
  REGIONS,
  byWeight,
  levelOf,
  muscleName,
  shortName,
} from '../../core/muscles';
import { Period } from '../../core/period';
import { isAccountProblem } from '../../core/problem';
import { prefersDark } from '../../core/theme';
import { Zone, muscleColor, zoneOf } from '../../core/zones';
import { CategoryPicker } from '../../shared/category-picker';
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
  /** Sets per week it brings to this muscle. */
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
    CategoryPicker,
    VolumeBar,
    LevelDots,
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

  private readonly goalsStore = inject(GoalsStore);
  protected readonly library = httpResource<Library>(() =>
    this.api.libraryUrl(this.period.weeks(), this.demo()),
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
    if (!muscle) return '';
    return muscleColor(muscle.sets_per_week, isIgnored(this.goals(), muscle.id), this.dark());
  });
  private readonly goals = computed(() => this.goalsStore.of(this.demo(), this.shown()?.goals));
  /** How much the muscle matters to the user, and so what it aims for. */
  protected readonly category = computed(() => categoryOf(this.goals(), this.selected()?.id ?? ''));
  protected readonly target = computed(() => targetOf(this.goals(), this.selected()?.id ?? ''));
  protected readonly missing = computed(() => {
    const muscle = this.selected();
    return muscle ? missingSets(this.goals(), muscle) : 0;
  });
  protected readonly verdict = computed<Verdict>(() => {
    const muscle = this.selected();
    return muscle ? verdictOf(this.goals(), muscle) : 'none';
  });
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
          perWeek: (exercise.working_sets * weight) / library.averaged_weeks,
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

  protected sortInto(category: Category, muscle: MuscleLine): void {
    this.goalsStore.set(withCategory(this.goals(), muscle.id, category), this.demo());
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
