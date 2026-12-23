import { CdkDrag, CdkDragMove, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  CATEGORIES,
  Category,
  DEFAULT_GOALS,
  MANY_PRIORITIES,
  TargetedCategory,
  belowColor,
  categoryColor,
  categoryOf,
  coverageOf,
  goalShare,
  inCategory,
  missingSets,
  targetOf,
  targetRange,
  withCategory,
  withTarget,
} from '../../core/goals';
import { GoalsStore } from '../../core/goals-store';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { shortName } from '../../core/muscles';
import { ProgramStore } from '../../core/program-store';
import { onPhone, prefersDark } from '../../core/theme';
import { CategoryPicker } from '../../shared/category-picker';
import { LoadProblem } from '../connect/load-problem';
import { Body3d } from '../dashboard/body-3d';
import { BodyMap } from '../dashboard/body-map';
import { CategorySign } from '../../shared/category-sign';
import { GoalsScore } from '../../shared/goals-score';
import { Icon } from '../../shared/icon';

/** A finger may be about to scroll: it drags a muscle only once held for a moment. */
const DRAG_DELAY = { touch: 180, mouse: 0 };

/**
 * The user sorts their muscles by how much they matter, and says how many sets a week each
 * category aims for. Muscles are dragged from section to section; tapped, on the figure or
 * in a section, one opens a bar with the four categories. On a phone that bar also shows
 * during a drag: the sections do not fit on the screen together.
 */
@Component({
  selector: 'app-goals-page',
  imports: [
    CategorySign,
    Icon,
    TranslatePipe,
    RouterLink,
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    CategoryPicker,
    GoalsScore,
    LoadProblem,
    Body3d,
    BodyMap,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './goals-page.html',
  styleUrl: './goals-page.css',
  host: { '(document:keydown.escape)': 'close()' },
})
export class GoalsPage implements OnInit {
  /** Set by the `/demo/goals` route: synthetic data, nothing saved. */
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  private readonly store = inject(GoalsStore);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dark = prefersDark();
  protected readonly phone = onPhone();
  protected readonly dragDelay = DRAG_DELAY;

  /** The sets next to each muscle are those of the program, as everywhere. */
  protected readonly program = inject(ProgramStore);
  protected readonly muscles = this.program.muscles;
  protected readonly goals = this.program.goals;
  protected readonly saving = this.store.state;
  protected readonly coverage = computed(() => coverageOf(this.muscles(), this.goals()));

  protected readonly sections = computed(() => {
    const goals = this.goals();
    const { short } = this.coverage();
    return CATEGORIES.map((category) => {
      const below = inCategory(goals, short, category);
      const reached = inCategory(goals, this.muscles(), category).filter((m) => !this.isBelow(m));
      return {
        category,
        color: categoryColor(category, this.dark()),
        setting:
          category === 'ignore'
            ? undefined
            : { category, sets: goals.targets[category], ...targetRange(goals, category) },
        below: below.length,
        // Those below their goal first, the furthest from it leading.
        muscles: [
          ...below.map((muscle) => ({ muscle, share: goalShare(goals, muscle) })),
          ...reached.map((muscle) => ({ muscle, share: undefined })),
        ],
      };
    });
  });
  /** Too many priorities for one of them to mean much; 0 when it is fine. */
  protected readonly tooMany = computed(() => {
    const count = inCategory(this.goals(), this.muscles(), 'priority').length;
    return count >= MANY_PRIORITIES ? count : 0;
  });

  /** The muscle tapped, by id. */
  protected readonly picked = signal<string | null>(null);
  protected readonly dragged = signal<string | null>(null);
  /** The category of the bar a dragged muscle is over. */
  protected readonly over = signal<Category | null>(null);
  /** The muscle the bar is about. */
  protected readonly inBar = computed(() => {
    const id = this.picked() ?? (this.phone() ? this.dragged() : null);
    return this.muscles().find((m) => m.id === id);
  });
  /** Kept while the bar fades away. */
  protected readonly lastInBar = linkedSignal<MuscleLine | undefined, MuscleLine | undefined>({
    source: this.inBar,
    computation: (muscle, previous) => muscle ?? previous?.value,
  });
  /** The last move, read out. */
  protected readonly moved = signal('');

  protected readonly flat = signal(false);
  protected readonly fills = computed(
    () =>
      new Map(
        this.muscles().map((m) => [
          m.id,
          this.isBelow(m) ? belowColor(this.dark()) : categoryColor(this.category(m), this.dark()),
        ]),
      ),
  );
  protected readonly describe = computed(() => (muscle: MuscleLine) => ({
    name: `${this.name(muscle)} · ${this.i18n.t(this.categoryKey(this.category(muscle)))}`,
    value: muscle.sets_per_week,
  }));
  protected readonly musclesPath = computed(() => (this.demo() ? '/demo/muscles' : '/muscles'));

  ngOnInit(): void {
    this.program.open(this.demo());
  }

  protected category(muscle: MuscleLine): Category {
    return categoryOf(this.goals(), muscle.id);
  }

  protected isBelow(muscle: MuscleLine): boolean {
    return missingSets(this.goals(), muscle) > 0;
  }

  protected target(muscle: MuscleLine): number {
    return targetOf(this.goals(), muscle.id);
  }

  protected pick(muscle: MuscleLine): void {
    if (this.picked() === muscle.id) {
      this.close();
      return;
    }
    this.picked.set(muscle.id);
    this.focusAfterRender('.bar [aria-pressed="true"]');
  }

  protected close(): void {
    const id = this.picked();
    if (!id) return;
    this.picked.set(null);
    this.focusAfterRender(`[data-muscle="${id}"]`);
  }

  protected startDrag(muscle: MuscleLine): void {
    this.picked.set(null);
    this.dragged.set(muscle.id);
  }

  /** The bar is not a drop list: it stays in place while the page scrolls under it. */
  protected drag({ pointerPosition: { x, y } }: CdkDragMove): void {
    if (!this.phone()) return;
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('.bar [data-category]');
    this.over.set((target?.dataset['category'] as Category | undefined) ?? null);
  }

  protected drop(muscleId: string, section: Category): void {
    const category = this.over() ?? section;
    this.dragged.set(null);
    this.over.set(null);
    this.move(muscleId, category);
  }

  protected choose(category: Category): void {
    const muscle = this.inBar();
    if (!muscle) return;
    this.move(muscle.id, category);
    this.close();
  }

  protected aim(category: TargetedCategory, sets: number): void {
    this.store.set(withTarget(this.goals(), category, sets), this.demo());
  }

  protected reset(): void {
    if (confirm(this.i18n.t('goals.resetConfirm'))) this.store.set(DEFAULT_GOALS, this.demo());
  }

  protected retry(): void {
    this.store.set(this.goals(), this.demo());
  }

  protected name(muscle: MuscleLine): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected categoryKey(category: Category): TranslationKey {
    return `category.${category}`;
  }

  protected titleKey(category: Category): TranslationKey {
    return `goals.section.${category}`;
  }

  protected aboutKey(category: Category): TranslationKey {
    return `goals.about.${category}`;
  }

  private move(muscleId: string, category: Category): void {
    const muscle = this.muscles().find((m) => m.id === muscleId);
    if (!muscle || this.category(muscle) === category) return;
    this.store.set(withCategory(this.goals(), muscleId, category), this.demo());
    const section = this.i18n.t(this.titleKey(category));
    this.moved.set(this.i18n.t('goals.moved', { name: this.name(muscle), section }));
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>(selector)
          ?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }
}
