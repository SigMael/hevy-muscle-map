import { HttpClient, httpResource } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { Observable, of, tap } from 'rxjs';

import { layoutOf } from './figure-layout';
import { EMPTY_SETUP, MuscleInfo, MuscleSetup, MyMuscles } from './models';

/**
 * The user's own muscle list: loaded once, changed by the customise page, saved whole.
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
  /** The referential's muscles, as they come. */
  readonly base = computed<MuscleInfo[]>(() =>
    this.resource.hasValue() ? this.resource.value().base : [],
  );
  /** The list as last saved, or as being tried on demo data. */
  readonly setup = linkedSignal<MuscleSetup>(() =>
    this.resource.hasValue() ? this.resource.value().setup : EMPTY_SETUP,
  );
  readonly layout = computed(() => layoutOf(this.setup()));
  /** Changes made on demo data, which are not saved anywhere. */
  readonly tried = signal(false);

  /** Called by each page with its route's demo flag. */
  use(demo: boolean): void {
    this.source.set(demo);
  }

  save(setup: MuscleSetup): Observable<void> {
    this.setup.set(setup);
    if (this.demo()) {
      this.tried.set(true);
      return of(undefined);
    }
    return this.http
      .put<void>('api/my-muscles', setup)
      .pipe(tap(() => this.version.update((v) => v + 1)));
  }
}

/**
 * The user's list as the engine builds it (see its `MuscleSetup::listed`), worked out here
 * too so a change shows at once: parts in place of their muscle, a merge at its first
 * muscle's place, added muscles after the last of their region, hidden ones left out.
 */
export function listMuscles(base: MuscleInfo[], setup: MuscleSetup): MuscleInfo[] {
  const splits = new Map(setup.splits.map((s) => [s.muscle, s]));
  const mergeOf = new Map(setup.merges.flatMap((m) => m.muscles.map((id) => [id, m] as const)));
  const own = (
    id: string,
    name: string,
    like: Pick<MuscleInfo, 'region' | 'hevy_group'>,
    origin: MuscleInfo['origin'],
  ): MuscleInfo => ({
    id,
    name,
    name_fr: name,
    short: name,
    short_fr: name,
    region: like.region,
    hevy_group: like.hevy_group,
    origin,
  });
  const list: MuscleInfo[] = [];
  const placed = new Set<string>();
  for (const muscle of base) {
    const split = splits.get(muscle.id);
    const merge = mergeOf.get(muscle.id);
    if (split) {
      list.push(...split.parts.map((p) => own(p.id, p.name, muscle, 'part')));
    } else if (merge) {
      if (!placed.has(merge.id)) {
        placed.add(merge.id);
        list.push(own(merge.id, merge.name, muscle, 'merged'));
      }
    } else {
      const renamed = setup.names[muscle.id];
      list.push(
        renamed
          ? {
              ...muscle,
              name: renamed,
              name_fr: renamed,
              short: renamed,
              short_fr: renamed,
              origin: 'referential',
              renamed: true,
            }
          : { ...muscle, origin: 'referential' },
      );
    }
  }
  for (const added of setup.added) {
    const after = list.map((m) => m.region).lastIndexOf(added.region);
    list.splice(after + 1 || list.length, 0, own(added.id, added.name, added, 'added'));
  }
  const hidden = new Set(setup.hidden);
  return list.filter((m) => !hidden.has(m.id));
}

/** An id for a muscle of the user's: readable, unique enough, as the API wants it. */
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
