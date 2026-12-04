/** Pakistani number words. Short forms (Ar, C, L, K) are still accepted when typing. */
export const pkrUnits = [
  { size: 1_000_000_000, suffix: "arab", short: "ar" },
  { size: 10_000_000, suffix: "crore", short: "c" },
  { size: 100_000, suffix: "lakh", short: "l" },
  { size: 1_000, suffix: "thousand", short: "k" },
] as const;
export function formatPKR(value: number) {
  const unit = pkrUnits.find((unit) => Math.abs(value) >= unit.size);
  const rounded = Math.round(Math.abs(value) / ((unit?.size ?? 1) / 100)) / 100;
  return (value < 0 ? "-" : "") + rounded + (unit ? " " + unit.suffix : "");
}
export function formatPercent(value: number | null) {
  return value === null
    ? "—"
    : value.toLocaleString("en-PK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
        useGrouping: false,
      }) + "%";
}
export function parsePKR(text: string) {
  const match = /^(\d+(?:\.\d+)?|\.\d+)\s*(ar|arab|c|cr|crore|l|lac|lakh|k|thousand)?$/i.exec(
    text.trim().replace(/,/g, ""),
  );
  if (!match) return NaN;
  return (
    Number(match[1]) *
    (pkrUnits.find((unit) =>
      [
        unit.short,
        unit.suffix,
        unit.short === "c" ? "cr" : unit.short === "l" ? "lac" : "",
      ].includes(match[2]?.toLowerCase() ?? "-"),
    )?.size ?? 1)
  );
}

export function formatSummaryPKR(value: number) {
  const size =
    Math.abs(value) >= 10_000_000 ? 10_000_000 : Math.abs(value) >= 100_000 ? 100_000 : 1;
  return (
    new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(value / size) +
    (size === 10_000_000 ? " crore" : size === 100_000 ? " lakh" : "")
  );
}
