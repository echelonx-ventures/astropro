import { ValidateBy } from 'class-validator';
import { isCountry } from '../countries';

/** Two letters, such as IN. */
export const IsCountry = () =>
  ValidateBy({
    name: 'isCountry',
    validator: { validate: (value) => typeof value === 'string' && isCountry(value), defaultMessage: () => 'country must be a two-letter country code' },
  });
