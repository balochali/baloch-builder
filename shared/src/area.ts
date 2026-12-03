import { z } from "zod";

/** Every unit land can be entered in, in the order the unit picker lists them. */
export const landUnits = ["Sq yard", "Marla", "Kanal", "Sq ft", "Acre"] as const;
export type LandUnit = (typeof landUnits)[number];

/** Marla sizes in use in Pakistan: society (LDA/DHA), some schemes, and the old revenue marla. */
export const marlaSizes = [225, 250, 272.25] as const;
/** Plots saved before the marla size was recorded were measured with this marla. */
export const legacyMarlaSqft = 272.25;

export const areaSettingsSchema = z.object({
  landUnit: z.enum(landUnits),
  marlaSqft: z.union([z.literal(225), z.literal(250), z.literal(272.25)]),
});
export type AreaSettings = z.infer<typeof areaSettingsSchema>;
export const defaultAreaSettings: AreaSettings = { landUnit: "Sq yard", marlaSqft: 272.25 };

export type AreaValue = { value: number; unit: LandUnit; marlaSqft?: number };

/** Square feet in one of the unit. Marla and Kanal depend on the marla size. */
export function sqftPerUnit(unit: LandUnit, marlaSqft: number = legacyMarlaSqft) {
  switch (unit) {
    case "Sq ft":
      return 1;
    case "Sq yard":
      return 9;
    case "Marla":
      return marlaSqft;
    case "Kanal":
      return 20 * marlaSqft;
    case "Acre":
      return 43560;
  }
}

/** The area in square feet, using the marla size the plot was saved with. */
export function areaToSqft(area: AreaValue) {
  return area.value * sqftPerUnit(area.unit, area.marlaSqft ?? legacyMarlaSqft);
}

export function sqftTo(sqft: number, unit: LandUnit, marlaSqft: number = legacyMarlaSqft) {
  return sqft / sqftPerUnit(unit, marlaSqft);
}

const number = (n: number, digits = 2) =>
  n.toLocaleString("en-PK", { maximumFractionDigits: digits });

export const unitLabel: Record<LandUnit, string> = {
  "Sq yard": "sq yd",
  "Sq ft": "sq ft",
  Marla: "Marla",
  Kanal: "Kanal",
  Acre: "acre",
};

/** "1 Kanal 5 Marla" style, which is how marla land is spoken about. */
export function kanalMarla(sqft: number, marlaSqft: number) {
  const marlas = Math.round((sqft / marlaSqft) * 100) / 100;
  const kanals = Math.floor(marlas / 20);
  const rest = Math.round((marlas - kanals * 20) * 100) / 100;
  if (!kanals) return `${number(rest)} Marla`;
  return rest ? `${number(kanals, 0)} Kanal ${number(rest)} Marla` : `${number(kanals, 0)} Kanal`;
}

/** An area in one unit, for example "1,210 sq yd" or "2 Kanal 5 Marla". */
export function formatIn(sqft: number, unit: LandUnit, marlaSqft: number) {
  if (unit === "Marla" || unit === "Kanal") return kanalMarla(sqft, marlaSqft);
  return `${number(sqftTo(sqft, unit, marlaSqft))} ${unitLabel[unit]}`;
}

/**
 * How land is shown everywhere: the chosen land unit first, then square feet,
 * for example "1,210 sq yd (10,890 sq ft)".
 */
export function formatLand(sqft: number, settings: AreaSettings) {
  const main = formatIn(sqft, settings.landUnit, settings.marlaSqft);
  return settings.landUnit === "Sq ft" ? main : `${main} (${number(sqft, 0)} sq ft)`;
}

/** A plot as typed, followed by the land unit when it differs: "1 Kanal = 605 sq yd". */
export function formatParcelArea(area: AreaValue, settings: AreaSettings) {
  const typed = `${number(area.value)} ${unitLabel[area.unit]}`;
  const sqft = areaToSqft(area);
  const marla = (u: LandUnit) => u === "Marla" || u === "Kanal";
  // A plot measured with another marla size keeps its own words, with square feet to compare.
  if (marla(area.unit) && marla(settings.landUnit))
    return (area.marlaSqft ?? legacyMarlaSqft) === settings.marlaSqft
      ? formatLand(sqft, settings)
      : `${typed} (${number(sqft, 0)} sq ft)`;
  if (area.unit === settings.landUnit) return formatLand(sqft, settings);
  return `${typed} = ${formatIn(sqft, settings.landUnit, settings.marlaSqft)}`;
}

/** The live conversion line under an area input. */
export function conversionLine(sqft: number, marlaSqft: number) {
  return [
    `${number(sqftTo(sqft, "Sq yard"))} sq yd`,
    kanalMarla(sqft, marlaSqft),
    `${number(sqft, 0)} sq ft`,
  ].join(" = ");
}
