/** The values in our example files. Anyone can read those, so anyone could sign in with them. */
const EXAMPLE = /^your-|^dev[-_]|change[-_ ]?(me|in)/i;

/** A secret from the environment. Production does not start without a real one. */
export function secretFromEnv(name: string, developmentValue: string): string {
  const value = process.env[name];
  if (process.env.NODE_ENV === 'production' && (!value || EXAMPLE.test(value))) {
    throw new Error(`${name} is missing or still the example value. Run ./setup.sh to create a real one.`);
  }
  return value || developmentValue;
}
