import type { ReactNode } from "react";
import towers from "@/assets/auth/residential-towers.png";

export type HeroArt =
  | "photo"
  | "building"
  | "land"
  | "money"
  | "ledger"
  | "people"
  | "personal"
  | "reports"
  | "accounts"
  | "settings";

/**
 * The page banner used at the top of every screen: a dark navy panel with a gold
 * eyebrow, a bold title, one plain sentence and the page's main buttons. The
 * right side shows the tower photo or a gold line drawing for the section.
 */
export function PageHero({
  eyebrow,
  icon,
  title,
  description,
  actions,
  art = "building",
  headingId,
  tone = "classic",
  children,
}: {
  eyebrow: ReactNode;
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  art?: HeroArt;
  headingId?: string;
  /** "vivid" swaps the navy banner for the colourful indigo-to-teal one. */
  tone?: "classic" | "vivid";
  children?: ReactNode;
}) {
  return (
    <header
      className={
        "page-hero" +
        (art === "photo" ? " page-hero-photo" : "") +
        (tone === "vivid" ? " page-hero-vivid" : "")
      }
    >
      {art === "photo" ? (
        <img className="page-hero-img" src={towers} alt="" />
      ) : (
        <HeroDrawing art={art} />
      )}
      <div className="page-hero-copy">
        <span className="page-hero-eyebrow">
          {icon}
          {eyebrow}
        </span>
        <h1 id={headingId}>{title}</h1>
        {description && <p>{description}</p>}
        {children}
        {actions && <div className="page-hero-actions">{actions}</div>}
      </div>
    </header>
  );
}

const ground = "M10 178H350";

function HeroDrawing({ art }: { art: Exclude<HeroArt, "photo"> }) {
  return (
    <svg className="page-hero-art" viewBox="0 0 360 200" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        <path d={ground} opacity=".35" />
        {drawings[art]}
      </g>
    </svg>
  );
}

const drawings: Record<Exclude<HeroArt, "photo">, ReactNode> = {
  building: (
    <>
      <path d="M110 178V62L185 40L260 62V178M185 40V178M110 62L185 84L260 62" />
      {[0, 1, 2, 3].map((r) => (
        <path
          key={r}
          d={`M128 ${100 + r * 18}L165 ${110 + r * 18}M205 ${110 + r * 18}L242 ${100 + r * 18}`}
          opacity={0.85 - r * 0.12}
        />
      ))}
      <path d="M60 178V122H96M274 112H306V178" opacity=".7" />
      <path d="M70 46V110M58 56H150M76 46L120 56" opacity=".5" />
      <circle cx="300" cy="44" r="16" opacity=".3" />
    </>
  ),
  land: (
    <>
      <path d="M40 160L120 120L250 128L320 168" opacity=".45" />
      <path d="M95 150L150 96L270 104L300 150Z" />
      <path
        d="M150 96L170 150M210 100L232 150M120 124L285 128"
        opacity=".55"
        strokeDasharray="4 5"
      />
      <path d="M196 70C196 56 207 46 220 46C233 46 244 56 244 70C244 86 220 104 220 104C220 104 196 86 196 70Z" />
      <circle cx="220" cy="70" r="7" />
      <path d="M60 60H110M60 60V90M300 52L330 52M330 52V76" opacity=".35" />
    </>
  ),
  money: (
    <>
      <path d="M120 82L195 48L270 82Z" />
      <path d="M120 82H270M126 160H264M118 172H272" />
      {[140, 172, 204, 236].map((x) => (
        <path key={x} d={`M${x} 92V152M${x + 14} 92V152`} opacity=".85" />
      ))}
      <circle cx="195" cy="68" r="6" opacity=".7" />
      <ellipse cx="78" cy="150" rx="26" ry="8" opacity=".7" />
      <path d="M52 150V162C52 166 64 170 78 170C92 170 104 166 104 162V150" opacity=".7" />
      <ellipse cx="78" cy="132" rx="26" ry="8" opacity=".5" />
      <path d="M52 132V142M104 132V142" opacity=".5" />
      <path d="M300 60V120M290 70H310" opacity=".35" />
    </>
  ),
  ledger: (
    <>
      <path d="M180 60C150 48 112 48 86 58V160C112 150 150 150 180 162C210 150 248 150 274 160V58C248 48 210 48 180 60Z" />
      <path d="M180 60V162" />
      {[0, 1, 2, 3, 4].map((r) => (
        <path
          key={r}
          d={`M104 ${78 + r * 15}H162M198 ${78 + r * 15}H256`}
          opacity={0.75 - r * 0.08}
        />
      ))}
      <path d="M296 38L318 60L250 128L226 136L234 112Z" opacity=".55" />
    </>
  ),
  people: (
    <>
      <circle cx="140" cy="74" r="20" />
      <path d="M100 160C100 128 118 108 140 108C162 108 180 128 180 160" />
      <circle cx="222" cy="68" r="22" />
      <path d="M178 160C178 124 198 102 222 102C246 102 266 124 266 160" />
      <path d="M80 160H286" opacity=".6" />
      <path d="M60 50H90M300 40V80M286 54H314" opacity=".35" />
    </>
  ),
  personal: (
    <>
      <path d="M104 78H256C264 78 270 84 270 92V156C270 164 264 170 256 170H104C96 170 90 164 90 156V92C90 84 96 78 104 78Z" />
      <path d="M110 78L216 46L232 78" />
      <path d="M270 108H230C222 108 216 114 216 122C216 130 222 136 230 136H270" />
      <circle cx="236" cy="122" r="4" />
      <path d="M60 60L80 70M300 54L320 44M296 82H326" opacity=".35" />
    </>
  ),
  reports: (
    <>
      <path d="M86 166H286M86 166V44" />
      <path d="M110 166V128H134V166M152 166V104H176V166M194 166V84H218V166M236 166V60H260V166" />
      <path d="M110 112L164 88L206 70L262 42" opacity=".6" strokeDasharray="5 5" />
      <circle cx="262" cy="42" r="5" />
      <path d="M86 130H90M86 100H90M86 70H90" opacity=".6" />
      <path d="M306 70H330M318 58V82" opacity=".35" />
    </>
  ),
  accounts: (
    <>
      <rect x="150" y="34" width="70" height="30" rx="5" />
      <path d="M185 64V88M100 88H270M100 88V104M185 88V104M270 88V104" />
      <rect x="70" y="104" width="60" height="26" rx="5" />
      <rect x="155" y="104" width="60" height="26" rx="5" />
      <rect x="240" y="104" width="60" height="26" rx="5" />
      <path d="M100 130V150H120M185 130V150H205M270 130V150H290" opacity=".6" />
      <path d="M128 150H150M213 150H235M298 150H320" opacity=".45" />
    </>
  ),
  settings: (
    <>
      <circle cx="180" cy="104" r="26" />
      <path d="M180 48V62M180 146V160M124 104H138M222 104H236M140 64L150 74M210 134L220 144M140 144L150 134M210 74L220 64" />
      <circle cx="180" cy="104" r="48" opacity=".45" />
      <path d="M70 60H120M70 76H104M256 140H306M272 156H306" opacity=".4" />
      <rect x="54" y="44" width="80" height="48" rx="4" opacity=".3" />
      <rect x="240" y="124" width="82" height="48" rx="4" opacity=".3" />
    </>
  ),
};
