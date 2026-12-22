import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { App } from './app';

describe('App', () => {
  it('shows the way to one’s own workouts on every demo page, and only there', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }])],
    });
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const wayHome = async (url: string) => {
      await router.navigateByUrl(url);
      await fixture.whenStable();
      return fixture.nativeElement.querySelector('.demo a')?.getAttribute('href');
    };

    expect(await wayHome('/demo')).toBe('/');
    expect(await wayHome('/demo/muscles/lats')).toBe('/');
    expect(await wayHome('/muscles')).toBeUndefined();
  });
});
