import { Routes } from '@angular/router';

import { DashboardPage } from './features/dashboard/dashboard';
import { CustomizePage } from './features/customize/customize-page';
import { ExercisesPage } from './features/exercises/exercises';
import { MusclePage } from './features/muscle/muscle-page';

export const routes: Routes = [
  { path: '', component: DashboardPage },
  { path: 'muscles', component: MusclePage },
  { path: 'muscles/:muscle', component: MusclePage },
  { path: 'exercises', component: ExercisesPage },
  { path: 'customize', component: CustomizePage },
  { path: 'demo/customize', component: CustomizePage, data: { demo: true } },
  { path: 'demo', component: DashboardPage, data: { demo: true } },
  { path: 'demo/muscles', component: MusclePage, data: { demo: true } },
  { path: 'demo/muscles/:muscle', component: MusclePage, data: { demo: true } },
  { path: 'demo/exercises', component: ExercisesPage, data: { demo: true } },
  { path: '**', redirectTo: '' },
];
