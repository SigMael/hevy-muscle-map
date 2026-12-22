import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { Updates } from './updates';

describe('Updates', () => {
  let script: HTMLScriptElement;

  beforeEach(() => {
    script = document.createElement('script');
    script.type = 'module';
    script.setAttribute('src', 'main-OLD.js');
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }])],
    });
  });
  afterEach(() => vi.restoreAllMocks());

  /** Comes back to the tab, then follows a link; returns what was loaded anew. */
  async function comeBack(site: () => Promise<Response>): Promise<string[]> {
    const updates = TestBed.inject(Updates);
    vi.spyOn(document, 'querySelector').mockReturnValue(script);
    vi.spyOn(globalThis, 'fetch').mockImplementation(site);
    const loaded: string[] = [];
    vi.spyOn(updates, 'load').mockImplementation((url) => void loaded.push(url));
    updates.watch();
    await updates.check();
    await TestBed.inject(Router).navigateByUrl('/demo');
    return loaded;
  }

  const page = (code: string) => async () => new Response(`<script src="${code}"></script>`);

  it('loads the next page anew once the site has changed', async () => {
    expect(await comeBack(page('main-NEW.js'))).toEqual(['/demo']);
  });

  it('changes nothing when it has not', async () => {
    expect(await comeBack(page('main-OLD.js'))).toEqual([]);
  });

  it('changes nothing offline', async () => {
    expect(await comeBack(() => Promise.reject(new TypeError('offline')))).toEqual([]);
  });
});
