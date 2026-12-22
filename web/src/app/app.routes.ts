import { Routes } from '@angular/router';

import { DashboardPage } from './features/dashboard/dashboard';
import { ExercisesPage } from './features/exercises/exercises';
import { MusclePage } from './features/muscle/muscle-page';
import { RoutinesPage } from './features/routines/routines-page';

export const routes: Routes = [
  { path: '', component: DashboardPage },
  { path: 'muscles', component: MusclePage },
  { path: 'muscles/:muscle', component: MusclePage },
  { path: 'routines', component: RoutinesPage },
  { path: 'exercises', component: ExercisesPage },
  { path: 'demo', component: DashboardPage, data: { demo: true } },
  { path: 'demo/muscles', component: MusclePage, data: { demo: true } },
  { path: 'demo/muscles/:muscle', component: MusclePage, data: { demo: true } },
  { path: 'demo/routines', component: RoutinesPage, data: { demo: true } },
  { path: 'demo/exercises', component: ExercisesPage, data: { demo: true } },
  { path: '**', redirectTo: '' },
];
