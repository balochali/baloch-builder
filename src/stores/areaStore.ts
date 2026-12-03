import { create } from "zustand";
import { defaultAreaSettings, type AreaSettings } from "@baloch/shared";
import { api } from "@/data/api";

type AreaState = {
  settings: AreaSettings;
  load: () => Promise<void>;
  save: (settings: AreaSettings) => Promise<void>;
};

/** The company's land unit and marla size, loaded once after sign-in. */
export const useAreaStore = create<AreaState>()((set) => ({
  settings: defaultAreaSettings,
  load: async () => {
    try {
      const settings = await api<AreaSettings>("settings/area");
      if (settings?.landUnit) set({ settings });
    } catch {
      /* keep the defaults when the setting cannot be read */
    }
  },
  save: async (settings) => {
    set({ settings: await api<AreaSettings>("settings/area", "PUT", settings) });
  },
}));

export const useAreaSettings = () => useAreaStore((s) => s.settings);
