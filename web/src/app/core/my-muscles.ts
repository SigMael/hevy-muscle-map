import { HttpClient, httpResource } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { Observable, of, tap } from 'rxjs';

import { layoutOf } from './figure-layout';
import { EMPTY_SETUP, MuscleInfo, MuscleSetup, MyMuscles } from './models';

/**
 * The user's own muscle list, chosen from the referential's anatomy: loaded once, changed
 * by the customise page, saved whole.
 * Every change bumps `version`, which the pages put in their data URLs so they reload in
 * the new list. On demo data the list changes on screen only.
 */
@Injectable({ providedIn: 'root' })
export class MyMusclesStore {
  private readonly http = inject(HttpClient);

  /** Whether the pages show demo data: null until a page says, so nothing loads before. */
  private readonly source = signal<boolean | null>(null);
  readonly demo = computed(() => this.source() === true);
  readonly version = signal(0);
  readonly resource = httpResource<MyMuscles>(() => {
    const demo = this.source();
    if (demo === null) return undefined;
    return demo ? 'demo/my-muscles.json' : 'api/my-muscles';
  });
  /** The default list. */
  readonly base = computed<MuscleInfo[]>(() =>
    this.resource.hasValue() ? this.resource.value().base : [],
  );
  /** Optional muscles and anatomical parts, to choose from. */
  readonly catalog = computed<MuscleInfo[]>(() =>
    this.resource.hasValue() ? this.resource.value().catalog : [],
  );
  /** The list as last saved, or as being tried on demo data. */
  readonly setup = linkedSignal<MuscleSetup>(() =>
    this.resource.hasValue() ? this.resource.value().setup : EMPTY_SETUP,
  );
  readonly layout = computed(() => layoutOf(this.setup(), this.catalog()));
  /** Changes made on demo data, which are not saved anywhere. */
  readonly tried = signal(false);

  /** Called by each page with its route's demo flag. */
  use(demo: boolean): void {
    this.source.set(demo);
  }

  /** Shows the new list at once, and the former one again if it cannot be saved. */
  save(setup: MuscleSetup): Observable<void> {
    const before = this.setup();
    this.setup.set(setup);
    if (this.demo()) {
      this.tried.set(true);
      return of(undefined);
    }
    return this.http.put<void>('api/my-muscles', setup).pipe(
      tap({
        next: () => this.version.update((v) => v + 1),
        error: () => this.setup.set(before),
      }),
    );
  }
}

/**
 * The user's list as the engine builds it (see its `MuscleSetup::listed`), worked out here
 * too so a change shows at once: parts in place of their muscle, a merge at its first
 * muscle's place, added muscles after the last of their region, hidden ones left out.
 */
export function listMuscles(
  base: MuscleInfo[],
  catalog: MuscleInfo[],
  setup: MuscleSetup,
): MuscleInfo[] {
  const splits = new Set(setup.splits);
  const mergeOf = new Map(setup.merges.flatMap((m) => m.muscles.map((id) => [id, m] as const)));
  const named = (muscle: MuscleInfo, origin: MuscleInfo['origin']): MuscleInfo => {
    const name = setup.names[muscle.id]?.trim();
    return name
      ? {
          ...muscle,
          origin,
          name,
          name_fr: name,
          short: undefined,
          short_fr: undefined,
          renamed: true,
        }
      : { ...muscle, origin };
  };
  const list: MuscleInfo[] = [];
  const placed = new Set<string>();
  for (const muscle of base) {
    const merge = mergeOf.get(muscle.id);
    if (splits.has(muscle.id)) {
      list.push(...partsOf(catalog, muscle.id).map((p) => named(p, 'part')));
    } else if (merge) {
      if (!placed.has(merge.id)) {
        placed.add(merge.id);
        list.push({
          id: merge.id,
          name: merge.name,
          name_fr: merge.name,
          region: muscle.region,
          hevy_group: muscle.hevy_group,
          origin: 'merged',
        });
      }
    } else {
      list.push(named(muscle, 'referential'));
    }
  }
  const added = new Set(setup.added);
  for (const muscle of optionalMuscles(catalog).filter((m) => added.has(m.id))) {
    const after = list.map((m) => m.region).lastIndexOf(muscle.region);
    list.splice(after + 1 || list.length, 0, named(muscle, 'added'));
  }
  const hidden = new Set(setup.hidden);
  return list.filter((m) => !hidden.has(m.id));
}

/** The muscles a user can add to their list. */
export function optionalMuscles(catalog: MuscleInfo[]): MuscleInfo[] {
  return catalog.filter((m) => !m.part_of);
}

/** The anatomical parts a muscle of the default list can be detailed into. */
export function partsOf(catalog: MuscleInfo[], muscle: string): MuscleInfo[] {
  return catalog.filter((m) => m.part_of === muscle);
}

/** An id for a merge of the user's: readable, unique enough, as the API wants it. */
export function newMuscleId(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `my-${slug || 'muscle'}-${suffix}`;
}
