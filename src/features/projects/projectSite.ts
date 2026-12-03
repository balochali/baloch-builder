import {
  areaToSqft,
  sqftTo,
  type LandParcel,
  type LandUnit,
  type SiteBuilding,
  type SiteParty,
  type SitePartner,
} from "@baloch/shared";
export type SiteData = {
  parcels: LandParcel[];
  sellers: SiteParty[];
  partners: SitePartner[];
  building: SiteBuilding;
};
/** All plots added together, in square feet, each with the marla size it was saved with. */
export function totalLandSqft(parcels: LandParcel[]) {
  return parcels.reduce((sum, p) => sum + areaToSqft(p.area), 0);
}
export function totalLandArea(parcels: LandParcel[], unit: LandUnit, marlaSqft?: number) {
  return sqftTo(totalLandSqft(parcels), unit, marlaSqft);
}
export const areaNumber = (n: number) => n.toLocaleString("en-PK", { maximumFractionDigits: 2 });
export async function encodeAttachments(files: File[]) {
  if (
    files.length > 5 ||
    files.some((file) => !file.size) ||
    files.reduce((sum, file) => sum + file.size, 0) > 5 * 1024 * 1024
  )
    throw new Error("Choose up to five non-empty files totaling 5 MB or less.");
  return Promise.all(
    files.map(
      (file) =>
        new Promise<{ name: string; content: string }>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve({ name: file.name, content: String(reader.result).split(",")[1] });
          reader.onerror = () => reject(new Error("Could not read " + file.name));
          reader.readAsDataURL(file);
        }),
    ),
  );
}
