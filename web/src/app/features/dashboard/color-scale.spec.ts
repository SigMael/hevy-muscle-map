import { classColor, sequentialScale } from './color-scale';

describe('sequentialScale', () => {
  it('splits a round maximum into six equal classes', () => {
    expect(sequentialScale(10.8).bounds).toEqual([2, 4, 6, 8, 10, 12]);
    expect(sequentialScale(17).bounds).toEqual([3, 6, 9, 12, 15, 18]);
  });

  it('keeps zero out of the ramp and puts the maximum in the last class', () => {
    const scale = sequentialScale(10.8);

    expect(scale.classOf(0)).toBeNull();
    expect(scale.classOf(0.1)).toBe(0);
    expect(scale.classOf(2)).toBe(0);
    expect(scale.classOf(2.1)).toBe(1);
    expect(scale.classOf(12)).toBe(5);
  });

  it('reverses the ramp on a dark surface so low values recede', () => {
    expect(classColor(0, false)).toBe(classColor(5, true));
    expect(classColor(null, true)).toBe('var(--untrained)');
  });
});
