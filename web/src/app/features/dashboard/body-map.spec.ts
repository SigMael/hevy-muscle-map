import { TestBed } from '@angular/core/testing';

import { I18n } from '../../core/i18n';
import { MuscleLine } from '../../core/models';
import { BodyMap } from './body-map';
import { BACK, FRONT } from './body-map.geometry';

function muscle(id: string, sets: number): MuscleLine {
  return {
    id,
    name: id,
    name_fr: id,
    region: 'arms',
    hevy_group: 'biceps',
    sets_per_week: sets,
    estimated_share: 0,
  };
}

describe('BodyMap', () => {
  it('draws one focusable shape per muscle shape, labelled with its volume', async () => {
    TestBed.inject(I18n).lang.set('en');
    const ids = [...new Set([...FRONT.shapes, ...BACK.shapes].map((s) => s.muscle))];
    const fixture = TestBed.createComponent(BodyMap);
    fixture.componentRef.setInput('fills', new Map());
    fixture.componentRef.setInput(
      'muscles',
      ids.map((id, i) => muscle(id, i === 0 ? 0 : 6)),
    );
    await fixture.whenStable();

    const focusable = fixture.nativeElement.querySelectorAll('polygon.muscle[tabindex="0"]');
    expect(focusable.length).toBe(FRONT.shapes.length + BACK.shapes.length);
    const brachialis = fixture.nativeElement.querySelector('polygon[aria-label^="brachialis"]');
    expect(brachialis.getAttribute('aria-label')).toBe('brachialis: 6.0 sets/week');
  });

  it('opens a muscle when it is clicked', async () => {
    const fixture = TestBed.createComponent(BodyMap);
    fixture.componentRef.setInput('muscles', [muscle('neck', 0), muscle('lats', 9)]);
    fixture.componentRef.setInput('fills', new Map());
    const picked: string[] = [];
    fixture.componentInstance.picked.subscribe((id) => picked.push(id));
    await fixture.whenStable();

    fixture.nativeElement
      .querySelector('polygon[aria-label^="lats"]')
      .dispatchEvent(new Event('click'));

    expect(picked).toEqual(['lats']);
  });

  it('paints each muscle with its fill', async () => {
    const fixture = TestBed.createComponent(BodyMap);
    fixture.componentRef.setInput('muscles', [muscle('neck', 0), muscle('lats', 9)]);
    fixture.componentRef.setInput('fills', new Map([['neck', '#d9d9d9']]));
    await fixture.whenStable();

    const neck = fixture.nativeElement.querySelector('polygon[aria-label^="neck"]');
    expect(neck.getAttribute('fill')).toBe('#d9d9d9');
  });
});
