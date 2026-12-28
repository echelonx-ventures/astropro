import { render } from '@testing-library/react';
import { useFields } from './use-fields';

let site: object | undefined;
jest.mock('./use-site-settings', () => ({ useSiteSettings: () => site }));

function Names({ ids }: { ids: string[] }) {
  const { nameOf } = useFields();
  return <>{ids.map(nameOf).join(', ')}</>;
}

it('names fields that are offered, that were removed, and that nobody knows', () => {
  const names = () => render(<Names ids={['TAX', 'F1', 'OLD_THING']} />).container.textContent;
  site = { fields: [{ id: 'TAX', name: 'Tax help' }], fieldNames: { F1: 'Home and Vastu' } };
  expect(names()).toMatch(/^Tax help, Home and Vastu, old thing$/i);
  site = { fields: [] };
  expect(names()).toMatch(/^tax, f1, old thing$/i);
});
