/** Pass colours per tier. Each is a "paper" the pass is printed on, plus ink and accent. */
export const PASS_COLORS = {
  gold:  { label: "Gold",  paper: "#d9bd86", ink: "#1b1610", soft: "#6b5630", line: "#bfa06a" },
  ivory: { label: "Ivory", paper: "#f3eee6", ink: "#16130f", soft: "#857a6c", line: "#d8cfbf" },
  rose:  { label: "Rose",  paper: "#c98e7e", ink: "#1e1210", soft: "#5f3a31", line: "#b07869" },
  sage:  { label: "Sage",  paper: "#a7b9a3", ink: "#121a12", soft: "#45573f", line: "#8fa38b" },
  slate: { label: "Slate", paper: "#9fb0c6", ink: "#10151d", soft: "#3e4c60", line: "#8798b0" },
  onyx:  { label: "Onyx",  paper: "#1c1916", ink: "#f3eee6", soft: "#a08e6f", line: "#3a342d", accent: "#d4b47c" },
} as const;
export type PassColor = keyof typeof PASS_COLORS;

export function passColor(tier: { color?: string | null; name: string; sort?: number }): PassColor {
  if (tier.color && tier.color in PASS_COLORS) return tier.color as PassColor;
  const n = tier.name.toLowerCase();
  if (/vip|premium|platinum|backstage/.test(n)) return "onyx";
  if (/couple|duo|pair/.test(n)) return "rose";
  if (/early/.test(n)) return "sage";
  if (/group|squad|table/.test(n)) return "slate";
  if (/gold/.test(n)) return "gold";
  return "ivory";
}
