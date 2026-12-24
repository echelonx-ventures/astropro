import { brandCss, contrast, readableOn } from './brand-color';

describe('the brand colour', () => {
  it('can be read in light and dark mode, whatever was chosen', () => {
    for (const color of [[255, 255, 0], [255, 255, 255], [0, 0, 0], [20, 20, 90], [29, 78, 216], [128, 128, 128]] as Array<[number, number, number]>) {
      for (const background of [[255, 255, 255], [2, 8, 23]] as Array<[number, number, number]>) {
        expect(contrast(readableOn(background, color), background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps a colour that can be read already', () => {
    expect(brandCss('#1d4ed8')).toContain(':root{--primary:224.3 76.3% 48.0%;--primary-foreground:0.0 0.0% 100.0%');
  });

  it('writes nothing that is not a colour into the page', () => {
    for (const wrong of [null, undefined, '', 'red', '#fff', '#1d4ed8}</style><script>']) expect(brandCss(wrong)).toBe('');
  });
});
