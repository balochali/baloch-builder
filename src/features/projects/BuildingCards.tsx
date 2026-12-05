import { type ReactNode } from "react";
import {
  Bath,
  BedDouble,
  Briefcase,
  Building2,
  CookingPot,
  Home,
  Layers,
  LayoutGrid,
  Package,
  Plus,
  Ruler,
  Sofa,
  Store,
  Table2,
  Trash2,
  Wind,
} from "lucide-react";
import { floorUses, type SiteBuilding } from "@baloch/shared";
import { Input } from "@/components/ui/input";
import { toneStyle, type Tone } from "@/lib/tone";
import { formatPercent } from "./feasibilityFormat";
import { areaNumber } from "./projectSite";
import "./building-look.css";

type Floor = SiteBuilding["floors"][number];
type Unit = SiteBuilding["units"][number];
type Category = Unit["category"];

export const categoryLook: Record<Category, { tone: Tone; icon: typeof Home; plural: string }> = {
  Flat: { tone: "violet", icon: Home, plural: "flats" },
  Shop: { tone: "amber", icon: Store, plural: "shops" },
  Office: { tone: "sky", icon: Briefcase, plural: "offices" },
  Other: { tone: "slate", icon: Package, plural: "other units" },
};
const useTone: Record<Floor["use"], Tone> = {
  Parking: "slate",
  Shops: "amber",
  Flats: "violet",
  Mixed: "teal",
  Services: "sky",
};
const rooms = [
  { key: "bedrooms", label: "Bedrooms", icon: BedDouble },
  { key: "bathrooms", label: "Bathrooms", icon: Bath },
  { key: "kitchens", label: "Kitchens", icon: CookingPot },
  { key: "lounges", label: "Lounge", icon: Sofa },
  { key: "balconies", label: "Balconies", icon: Wind },
] as const;

/** Reads a whole number typed in a box, kept between 0 and max. */
export const wholeNumber = (raw: string, max: number) =>
  Math.max(0, Math.min(max, Math.floor(Number(raw) || 0)));
const areaValue = (raw: string) => Math.max(0, Math.min(1e12, Number(raw) || 0));

export function BuildingIcon({ children, tone }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className="bd-icon" style={tone ? toneStyle(tone) : undefined}>
      {children}
    </span>
  );
}

/** Panel with a coloured top edge, an icon, a title and a one-line explanation. */
export function BuildingPanel({
  tone,
  icon,
  title,
  hint,
  action,
  children,
  className = "",
}: {
  tone: Tone;
  icon: ReactNode;
  title: string;
  hint: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"bd-panel " + className} style={toneStyle(tone)}>
      <header className="bd-panel-head">
        <BuildingIcon>{icon}</BuildingIcon>
        <div>
          <h3>{title}</h3>
          <p>{hint}</p>
        </div>
        {action && <div className="bd-panel-action">{action}</div>}
      </header>
      {children}
    </section>
  );
}

/** Two-button switch between friendly cards and the spreadsheet (for pasting). */
export function ViewSwitch({
  table,
  onChange,
  label,
}: {
  table: boolean;
  onChange: (table: boolean) => void;
  label: string;
}) {
  return (
    <div className="bd-switch" role="group" aria-label={label}>
      <button type="button" aria-pressed={!table} onClick={() => onChange(false)}>
        <LayoutGrid size={14} /> Cards
      </button>
      <button type="button" aria-pressed={table} onClick={() => onChange(true)}>
        <Table2 size={14} /> Table
      </button>
    </div>
  );
}

function Tile({
  tone,
  icon,
  label,
  value,
  hint,
  children,
}: {
  tone: Tone;
  icon: ReactNode;
  label: string;
  value: string;
  hint: string;
  children?: ReactNode;
}) {
  return (
    <div className="bd-tile" style={toneStyle(tone)}>
      <div className="bd-tile-head">
        <BuildingIcon>{icon}</BuildingIcon>
        <span>{label}</span>
      </div>
      <strong>{value}</strong>
      <small>{hint}</small>
      {children}
    </div>
  );
}

/** Four boxes: units to sell, floors, built-up area and the share of it you can sell. */
export function BuildingSummary({
  building,
  covered,
  saleable,
}: {
  building: SiteBuilding;
  covered: number;
  saleable: number;
}) {
  const by = (category: Category) =>
    building.units.filter((u) => u.category === category).reduce((sum, u) => sum + u.count, 0);
  const total = building.units.reduce((sum, u) => sum + u.count, 0);
  const floors = building.floorsAboveGround + building.basements + Number(building.hasMezzanine);
  const share = covered ? (saleable / covered) * 100 : null;
  const mix = (Object.keys(categoryLook) as Category[])
    .map((category) => ({ category, count: by(category) }))
    .filter((m) => m.count > 0);
  const floorParts = [
    building.floorsAboveGround
      ? building.floorsAboveGround === 1
        ? "Ground only"
        : `Ground + ${building.floorsAboveGround - 1}`
      : "",
    building.basements
      ? `${building.basements} basement${building.basements === 1 ? "" : "s"}`
      : "",
    building.hasMezzanine ? "mezzanine" : "",
  ].filter(Boolean);
  return (
    <div className="bd-summary">
      <Tile
        tone="orange"
        icon={<Building2 size={17} />}
        label="Units to sell"
        value={areaNumber(total)}
        hint={
          mix.length
            ? mix.map((m) => `${m.count} ${categoryLook[m.category].plural}`).join(" · ")
            : "Add unit types below"
        }
      />
      <Tile
        tone="indigo"
        icon={<Layers size={17} />}
        label="Floors"
        value={areaNumber(floors)}
        hint={floorParts.join(" · ") || "Set floors in Building details"}
      />
      <Tile
        tone="sky"
        icon={<Ruler size={17} />}
        label="Built-up area"
        value={areaNumber(covered) + " sq ft"}
        hint="Covered area of all floors together"
      />
      <Tile
        tone="teal"
        icon={<Store size={17} />}
        label="Area you can sell"
        value={areaNumber(saleable) + " sq ft"}
        hint={
          share === null ? "Units × size of each" : `${formatPercent(share)} of the built-up area`
        }
      >
        <span className="bd-meter" aria-hidden>
          <span style={{ width: `${Math.min(100, share ?? 0)}%` }} />
        </span>
      </Tile>
    </div>
  );
}

function NumberBox({
  label,
  value,
  onChange,
  disabled,
  suffix,
  max = 1e6,
  whole = true,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled: boolean;
  suffix?: string;
  max?: number;
  whole?: boolean;
}) {
  return (
    <label className="bd-number">
      <span>{label}</span>
      <div>
        <Input
          type="number"
          min={0}
          step={whole ? 1 : "any"}
          value={value}
          disabled={disabled}
          onChange={(e) =>
            onChange(whole ? wholeNumber(e.target.value, max) : areaValue(e.target.value))
          }
        />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  );
}

/** One card per unit type: what it is, how many, how big, and its rooms. */
export function UnitTypeCards({
  units,
  categories,
  locked,
  onChange,
  onDelete,
  onAdd,
}: {
  units: Unit[];
  categories: readonly Category[];
  locked: boolean;
  onChange: (index: number, unit: Unit) => void;
  onDelete: (index: number) => void;
  onAdd: () => void;
}) {
  if (!units.length)
    return (
      <div className="bd-empty">
        <BuildingIcon tone="orange">
          <Home size={20} />
        </BuildingIcon>
        <div>
          <strong>No unit types yet</strong>
          <p>
            Add one card for each kind of flat, shop or office you will sell, for example
            &ldquo;2-bed flat, 900 sq ft, 10 of them&rdquo;.
          </p>
        </div>
        {!locked && (
          <button type="button" className="projects-primary bd-small" onClick={onAdd}>
            <Plus size={15} /> Add a unit type
          </button>
        )}
      </div>
    );
  return (
    <div className="bd-units">
      {units.map((unit, index) => {
        const look = categoryLook[unit.category];
        const Icon = look.icon;
        const set = (patch: Partial<Unit>) => onChange(index, { ...unit, ...patch });
        const options = categories.includes(unit.category)
          ? categories
          : [...categories, unit.category];
        return (
          <article key={unit.id} className="bd-unit" style={toneStyle(look.tone)}>
            <header className="bd-unit-head">
              <BuildingIcon>
                <Icon size={18} />
              </BuildingIcon>
              <div className="bd-unit-title">
                <Input
                  aria-label={`Unit type name, card ${index + 1}`}
                  value={unit.name}
                  placeholder={`Name, e.g. ${unit.category === "Flat" ? "2-bed flat" : unit.category}`}
                  maxLength={500}
                  disabled={locked}
                  onChange={(e) => set({ name: e.target.value })}
                />
                <select
                  aria-label={`Kind, card ${index + 1}`}
                  value={unit.category}
                  disabled={locked}
                  onChange={(e) => set({ category: e.target.value as Category })}
                >
                  {options.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              {!locked && (
                <button
                  type="button"
                  className="bd-delete"
                  aria-label={`Remove ${unit.name || "unit type"}`}
                  onClick={() => onDelete(index)}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </header>
            <div className="bd-unit-size">
              <NumberBox
                label="How many"
                value={unit.count}
                disabled={locked}
                onChange={(count) => set({ count })}
              />
              <NumberBox
                label="Size of each"
                suffix="sq ft"
                value={unit.sizeSqft}
                whole={false}
                disabled={locked}
                onChange={(sizeSqft) => set({ sizeSqft })}
              />
              <div className="bd-unit-total">
                <span>Total</span>
                <strong>{areaNumber(unit.count * unit.sizeSqft)} sq ft</strong>
              </div>
            </div>
            {unit.category === "Flat" ? (
              <div className="bd-rooms">
                {rooms.map(({ key, label, icon: RoomIcon }) => (
                  <label key={key} className="bd-room" title={label}>
                    <RoomIcon size={16} aria-hidden />
                    <Input
                      type="number"
                      min={0}
                      aria-label={`${label}, card ${index + 1}`}
                      value={unit[key]}
                      disabled={locked}
                      onChange={(e) => set({ [key]: wholeNumber(e.target.value, 1e6) })}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="bd-rooms-none">Rooms are only counted for flats.</p>
            )}
            <div className="bd-unit-more">
              <label>
                <span>On floors</span>
                <Input
                  value={unit.floorsText}
                  placeholder="e.g. 1st–4th"
                  maxLength={500}
                  disabled={locked}
                  onChange={(e) => set({ floorsText: e.target.value })}
                />
              </label>
              <label>
                <span>Notes</span>
                <Input
                  value={unit.notes}
                  placeholder="Corner, park facing…"
                  maxLength={500}
                  disabled={locked}
                  onChange={(e) => set({ notes: e.target.value })}
                />
              </label>
            </div>
          </article>
        );
      })}
      {!locked && (
        <button type="button" className="bd-add-card" onClick={onAdd}>
          <Plus size={18} />
          <strong>Add a unit type</strong>
          <span>Another flat size, shop or office</span>
        </button>
      )}
    </div>
  );
}

/** The floors drawn as a building: top floor first, basements under the ground line. */
export function FloorStack({
  floors,
  hasRoof,
  locked,
  onChange,
  onDelete,
  onAdd,
}: {
  floors: Floor[];
  hasRoof: boolean;
  locked: boolean;
  onChange: (index: number, floor: Floor) => void;
  onDelete: (index: number) => void;
  onAdd: () => void;
}) {
  const rows = floors.map((floor, index) => ({ floor, index }));
  const below = rows.filter((r) => r.floor.generatedKey?.startsWith("basement"));
  const above = rows.filter((r) => !r.floor.generatedKey?.startsWith("basement")).reverse();
  const most = Math.max(1, ...floors.map((f) => f.unitCount));
  const row = ({ floor, index }: { floor: Floor; index: number }) => {
    const set = (patch: Partial<Floor>) => onChange(index, { ...floor, ...patch });
    const n = index + 1;
    return (
      <li key={floor.id} className="bd-floor" style={toneStyle(useTone[floor.use])}>
        <Input
          className="bd-floor-label"
          aria-label={`Floor label, row ${n}`}
          value={floor.label}
          placeholder="Floor name"
          maxLength={500}
          disabled={locked}
          onChange={(e) => set({ label: e.target.value })}
        />
        <select
          className="bd-floor-use"
          aria-label={`Use, row ${n}`}
          value={floor.use}
          disabled={locked}
          onChange={(e) => set({ use: e.target.value as Floor["use"] })}
        >
          {floorUses.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
        <div className="bd-floor-units">
          <span className="bd-windows" aria-hidden>
            {Array.from({ length: Math.min(floor.unitCount, 16) }, (_, i) => (
              <i key={i} style={{ flexBasis: `${100 / Math.min(most, 16)}%` }} />
            ))}
          </span>
          <label>
            <Input
              type="number"
              min={0}
              aria-label={`Number of units, row ${n}`}
              value={floor.unitCount}
              disabled={locked}
              onChange={(e) => set({ unitCount: wholeNumber(e.target.value, 1e6) })}
            />
            <span>units</span>
          </label>
        </div>
        <label className="bd-floor-area">
          <Input
            type="number"
            min={0}
            step="any"
            aria-label={`Floor area, row ${n}`}
            value={floor.floorAreaSqft}
            disabled={locked}
            onChange={(e) => set({ floorAreaSqft: areaValue(e.target.value) })}
          />
          <span>sq ft</span>
        </label>
        <Input
          className="bd-floor-notes"
          aria-label={`Notes, row ${n}`}
          value={floor.notes}
          placeholder="Notes"
          maxLength={500}
          disabled={locked}
          onChange={(e) => set({ notes: e.target.value })}
        />
        {!locked ? (
          <button
            type="button"
            className="bd-delete"
            aria-label={`Remove floor ${floor.label || n}`}
            onClick={() => onDelete(index)}
          >
            <Trash2 size={15} />
          </button>
        ) : (
          <span />
        )}
      </li>
    );
  };
  return (
    <div className="bd-stack">
      {floors.length ? (
        <>
          <div className={"bd-roof" + (hasRoof ? " has-terrace" : "")}>
            {hasRoof ? "Roof / terrace" : "Roof"}
          </div>
          <ol className="bd-floors">{above.map(row)}</ol>
          {below.length > 0 && (
            <>
              <div className="bd-ground">Ground level</div>
              <ol className="bd-floors is-below">{below.map(row)}</ol>
            </>
          )}
        </>
      ) : (
        <div className="bd-empty">
          <BuildingIcon tone="indigo">
            <Layers size={20} />
          </BuildingIcon>
          <div>
            <strong>No floors yet</strong>
            <p>
              Type how many floors the building has in Building details and they will appear here,
              or add a floor yourself.
            </p>
          </div>
        </div>
      )}
      <div className="bd-stack-foot">
        {!locked && (
          <button type="button" className="projects-secondary bd-small" onClick={onAdd}>
            <Plus size={15} /> Add a floor
          </button>
        )}
        <ul className="bd-legend">
          {floorUses.map((use) => (
            <li key={use} style={toneStyle(useTone[use])}>
              <i /> {use}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
