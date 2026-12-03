import { expect, it } from "vitest";
import {
  areaToSqft,
  conversionLine,
  formatLand,
  formatParcelArea,
  kanalMarla,
  sqftTo,
} from "./area";

it("converts with the marla size each plot was saved with", () => {
  expect(areaToSqft({ value: 1, unit: "Kanal" })).toBe(5445);
  expect(areaToSqft({ value: 5, unit: "Marla", marlaSqft: 225 })).toBe(1125);
  expect(areaToSqft({ value: 500, unit: "Sq yard" })).toBe(4500);
  expect(sqftTo(43560, "Acre")).toBe(1);
});

it("writes land the way it is spoken about", () => {
  expect(kanalMarla(5625, 225)).toBe("1 Kanal 5 Marla");
  expect(kanalMarla(1125, 225)).toBe("5 Marla");
  expect(kanalMarla(9000, 225)).toBe("2 Kanal");
  expect(formatLand(10890, { landUnit: "Sq yard", marlaSqft: 272.25 })).toBe(
    "1,210 sq yd (10,890 sq ft)",
  );
  expect(formatLand(10890, { landUnit: "Sq ft", marlaSqft: 272.25 })).toBe("10,890 sq ft");
  expect(conversionLine(5625, 225)).toBe("625 sq yd = 1 Kanal 5 Marla = 5,625 sq ft");
});

it("shows a plot as typed beside the company land unit", () => {
  const yards = { landUnit: "Sq yard", marlaSqft: 225 } as const;
  expect(formatParcelArea({ value: 1, unit: "Kanal" }, yards)).toBe("1 Kanal = 605 sq yd");
  expect(formatParcelArea({ value: 500, unit: "Sq yard" }, yards)).toBe("500 sq yd (4,500 sq ft)");
  const marla = { landUnit: "Marla", marlaSqft: 225 } as const;
  expect(formatParcelArea({ value: 25, unit: "Marla", marlaSqft: 225 }, marla)).toBe(
    "1 Kanal 5 Marla (5,625 sq ft)",
  );
  expect(formatParcelArea({ value: 1, unit: "Kanal" }, marla)).toBe("1 Kanal (5,445 sq ft)");
});
