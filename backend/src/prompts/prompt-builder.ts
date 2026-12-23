import { FEW_SHOT_EXAMPLES } from './few-shots';
import { detectDomain } from './domain-detection';
import { getDomainGuidance } from './domain-guidance';

/**
 * Compose the full prompt for the LLM based on the user's query.
 * No database lookups — all prompts are in-memory, hard-coded few-shot examples.
 */
export function composePrompt(query: string, context: Record<string, any> = {}): string {
  // 1. Detect the domain from the query
  const domain = detectDomain(query);

  // 2. Use the few-shot example for this domain, when there is one
  const example = FEW_SHOT_EXAMPLES.find((ex) => ex.domain === domain);
  let prompt = example ? `\nBelow is a relevant example:\n${example.response}\n\n` : '';

  // 3. Add domain-specific guidance/disclaimer
  prompt += `\n${getDomainGuidance(domain)}`;

  // 4. Add the user's actual query
  prompt += `\nUser Query: ${context.userQuery || query}\n`;

  return prompt;
}
