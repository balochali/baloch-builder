import { useState } from "react";
import {
  areaToSqft,
  conversionLine,
  landUnits,
  legacyMarlaSqft,
  type AreaValue,
  type LandUnit,
} from "@baloch/shared";
import { Input } from "@/components/ui/input";
import { useAreaSettings } from "@/stores/areaStore";

const usesMarla = (unit: LandUnit) => unit === "Marla" || unit === "Kanal";

/**
 * The one way to type an area: a number, a unit that starts on the company's land
 * unit, and the same area in sq yd, Kanal/Marla and sq ft underneath as you type.
 * Inside a form it submits `area`, `unit` and, for Marla or Kanal, `marlaSqft`.
 */
export function AreaInput({
  initial,
  label = "Area",
  required,
  onChange,
}: {
  initial?: AreaValue | null;
  label?: string;
  required?: boolean;
  onChange?: (area: AreaValue | null) => void;
}) {
  const settings = useAreaSettings();
  const [value, setValue] = useState(initial ? String(initial.value) : "");
  const [unit, setUnit] = useState<LandUnit>(initial?.unit ?? settings.landUnit);
  // A saved plot keeps the marla size it was measured with; new entries use today's setting.
  const savedMarla =
    initial && usesMarla(initial.unit) ? (initial.marlaSqft ?? legacyMarlaSqft) : undefined;
  const marlaSqft = savedMarla ?? settings.marlaSqft;
  const number = Number(value);
  const area: AreaValue | null =
    value.trim() && number > 0
      ? { value: number, unit, ...(usesMarla(unit) ? { marlaSqft } : {}) }
      : null;
  const update = (next: string, nextUnit: LandUnit) => {
    setValue(next);
    setUnit(nextUnit);
    const n = Number(next);
    onChange?.(
      next.trim() && n > 0
        ? { value: n, unit: nextUnit, ...(usesMarla(nextUnit) ? { marlaSqft } : {}) }
        : null,
    );
  };
  return (
    <>
      <label>
        {label}
        <Input
          name="area"
          type="number"
          min="0.000001"
          step="any"
          value={value}
          onChange={(e) => update(e.target.value, unit)}
          required={required}
        />
      </label>
      <label>
        Unit
        <select
          name="unit"
          value={unit}
          onChange={(e) => update(value, e.target.value as LandUnit)}
        >
          {landUnits.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
      </label>
      {usesMarla(unit) && <input type="hidden" name="marlaSqft" value={marlaSqft} />}
      <p className="area-conversion" aria-live="polite">
        {area ? (
          <>
            = {conversionLine(areaToSqft(area), marlaSqft)}
            {usesMarla(unit) && <small> · 1 Marla = {marlaSqft} sq ft</small>}
          </>
        ) : (
          "Type the area to see it in sq yd, Kanal/Marla and sq ft."
        )}
      </p>
    </>
  );
}
