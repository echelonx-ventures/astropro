import { siteCss } from './site-css';

const design = { font: 'Lora', headingFont: 'Inter', corners: 'round', mode: 'light', homeLayout: 'left', picture: null };

it('sets fonts and corners', () => {
  expect(siteCss({ color: null, design })).toBe(':root{--font-text:var(--font-lora);--font-heading:var(--font-inter);--radius:1rem}');
});

it('lets nothing else into the page', () => {
  const css = siteCss({ color: '</style>', design: { ...design, font: '}</style>', corners: 'x;}' } });
  expect(css).toBe(':root{--font-text:var(--font-inter);--font-heading:var(--font-inter);--radius:0.5rem}');
});
