/**
 * Input passthrough — returns the raw input unchanged.
 *
 * Syntax highlighting has been removed per design spec: the terminal must be
 * uniform white (dark mode) or black (light mode) — only the prompt and init
 * message retain green, and only errors/emergencies use red. All other text
 * inherits the terminal's foreground color automatically.
 *
 * The function signature is kept so callers (AI injection, keypress handler)
 * don't need changes — they still erase + rewrite the correct character count.
 */
export function syntaxHighlight(input: string): string {
  return input;
}
