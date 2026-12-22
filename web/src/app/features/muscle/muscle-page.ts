import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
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
import { DAYS_PER_WEEK, weeklyContributions } from '../../core/program';
import { ProgramStore } from '../../core/program-store';
import { prefersDark } from '../../core/theme';
import { Zone, muscleColor, zoneOf } from '../../core/zones';
import { CategoryPicker } from '../../shared/category-picker';
import { LevelDots } from '../../shared/level-dots';
import { MuscleEditor } from '../../shared/muscle-editor';
import { VolumeBar } from '../../shared/volume-bar';
import { LoadProblem } from '../connect/load-problem';
import { BodyMap } from '../dashboard/body-map';
import { Icon } from '../../shared/icon';

/** An exercise as seen from the selected muscle. */
interface Row {
  exercise: LibraryExercise;
  weight: number;
  level: Level;
  /** The other muscles it trains, heaviest first. */
  others: string;
}

const OTHERS_SHOWN = 3;
/** What tells an exercise the user knows from one they never did. */
const LIBRARY_WEEKS = 52;

/**
 * One muscle of the program: where it stands against its target, the planned exercises that
 * feed it, what to add to get there, and every exercise that trains it, folded away.
 */
@Component({
  selector: 'app-muscle-page',
  imports: [
    BodyMap,
    Icon,
    TranslatePipe,
    RouterLink,
    LoadProblem,
    MuscleEditor,
    CategoryPicker,
    VolumeBar,
    LevelDots,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './muscle-page.html',
  styleUrl: './muscle-page.css',
})
export class MusclePage implements OnInit {
  /** Set by the `/demo/...` routes: synthetic data, no account needed. */
  readonly demo = input(false);
  /** The `:muscle` route parameter; the first muscle when absent. */
  readonly muscle = input<string>();

  protected readonly i18n = inject(I18n);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly dark = prefersDark();

  private readonly goalsStore = inject(GoalsStore);
  protected readonly program = inject(ProgramStore);
  /** Every exercise, with what one set counts for. */
  protected readonly library = httpResource<Library>(() =>
    this.api.libraryUrl(LIBRARY_WEEKS, this.demo()),
  );
  /** The last library received, kept on screen while the next one loads. */
  protected readonly shown = linkedSignal<Library | undefined, Library | undefined>({
    source: () => (this.library.hasValue() ? this.library.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  protected readonly query = signal('');
  /** The custom exercise whose muscles are being edited. */
  protected readonly editing = signal<string | null>(null);

  protected readonly selected = computed<MuscleLine | undefined>(() => {
    const muscles = this.program.muscles();
    return muscles.find((m) => m.id === this.muscle()) ?? muscles[0];
  });
  protected readonly regions = computed(() =>
    REGIONS.map((region) => ({
      region,
      muscles: this.program.muscles().filter((m) => m.region === region),
    })).filter((group) => group.muscles.length > 0),
  );

  protected readonly zone = computed<Zone>(() => zoneOf(this.selected()?.sets_per_week ?? 0));
  protected readonly zoneColor = computed(() => {
    const muscle = this.selected();
    if (!muscle) return '';
    return muscleColor(muscle.sets_per_week, isIgnored(this.goals(), muscle.id), this.dark());
  });
  /** That muscle alone, to see where it is. */
  protected readonly where = computed(() => {
    const muscle = this.selected();
    return new Map(
      this.program
        .referential()
        .map(({ id }) => [id, id === muscle?.id ? this.zoneColor() : 'var(--untrained)']),
    );
  });
  private readonly goals = this.program.goals;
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
        };
      });
  });

  private readonly inProgram = computed(
    () => new Set(this.program.sessions().flatMap((r) => r.exercises.map((e) => e.template_id))),
  );
  /** What to add to reach the target, in sets of one cycle: what is planned in Hevy. */
  protected readonly recommended = computed(() => {
    const muscle = this.selected();
    if (!muscle) return [];
    const turns = DAYS_PER_WEEK / this.program.cycleDays();
    const missing = (this.target() - muscle.sets_per_week) / turns;
    return recommendations(this.shown()?.exercises ?? [], this.inProgram(), muscle.id, missing);
  });

  /** The planned exercises that bring this muscle its sets, biggest first. */
  protected readonly sources = computed(() => {
    const muscle = this.selected();
    if (!muscle) return [];
    const parts = weeklyContributions(this.program.sessions(), muscle.id, this.program.cycleDays());
    const max = parts[0]?.sets ?? 0;
    return parts.map((part) => ({ ...part, width: (part.sets / max) * 100 }));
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

  ngOnInit(): void {
    this.program.open(this.demo());
  }

  protected name(muscle: MuscleInfo): string {
    return muscleName(muscle, this.i18n.lang());
  }

  /** Sets a cycle, said a week when it is one. */
  protected plusKey(planned: boolean): TranslationKey {
    const aWeek = this.program.cycleDays() === DAYS_PER_WEEK;
    if (planned) return aWeek ? 'reco.more' : 'reco.moreCycle';
    return aWeek ? 'reco.sets' : 'reco.setsCycle';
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
    this.program.reload();
  }
}

/** Lower case without accents, to filter titles the way people type. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}
