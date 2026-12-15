import { Alignment } from "@/types/style";
import { createJSONStorage, persist } from "zustand/middleware";
import { tauriStorage } from "./storage";
import { createSyncedStore } from "./sync";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { open, save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import i18next from 'i18next'

export const KEY_STYLE_STORE = "key_style_store";

export interface AppearanceSettings {
    monitor: string | null;
    flexDirection: "row" | "column";
    alignment: Alignment;
    marginX: number;
    marginY: number;
    animation: "none" | "fade" | "zoom" | "float" | "slide";
    animationDuration: number;
    style: "mint" | "minimal" | "laptop" | "lowprofile" | "pbt";
}

export interface LayoutSettings {
    showIcon: boolean;
    showSymbol: boolean;
    showPressCount: boolean;
    iconAlignment: "flex-start" | "center" | "flex-end";
}

export interface ColorSettings {
    color: string;
    secondaryColor: string;
    useGradient: boolean;
    angle?: number;
}

export interface ModifierSettings {
    highlight: boolean;
    color: string;
    secondaryColor: string;
    textColor: string;
    borderColor: string;
}

export interface TextSettings {
    size: number;
    color: string;
    caps: "uppercase" | "capitalize" | "lowercase";
    variant: "icon" | "text" | "text-short";
    beforeIcons?: { variant: "text" | "text-short"; showIcon: boolean };
    alignment: Alignment;
}

export interface BorderSettings {
    enabled: boolean;
    color: string;
    width: number;
    radius: number;
}

export interface BackgroundSettings {
    enabled: boolean;
    color: string;
}

export interface MouseSettings {
    showClicks: boolean;
    size: number;
    color: string;
    keepHighlight: boolean;
    showIndicator: boolean;
    keepIndicator: boolean;
    indicatorSize: number;
    indicatorOffsetX: number;
    indicatorOffsetY: number;
}

export interface KeyStyleState {
    appearance: AppearanceSettings;
    layout: LayoutSettings;
    color: ColorSettings;
    modifier: ModifierSettings;
    text: TextSettings;
    border: BorderSettings;
    background: BackgroundSettings;
    mouse: MouseSettings;
}

interface KeyStyleActions {
    customPalette?: { color: ColorSettings; text: string; border: string };
    applyStyle: (changes: Partial<KeyStyleState> & Pick<KeyStyleActions, "customPalette">) => void;
    setAppearance: (appearance: Partial<AppearanceSettings>) => void;
    setLayout: (layout: Partial<LayoutSettings>) => void;
    setColor: (color: Partial<ColorSettings>) => void;
    setModifier: (modifier: Partial<ModifierSettings>) => void;
    setText: (text: Partial<TextSettings>) => void;
    setBorder: (border: Partial<BorderSettings>) => void;
    setBackground: (background: Partial<BackgroundSettings>) => void;
    setMouse: (mouse: Partial<MouseSettings>) => void;
    import: () => Promise<void>;
    export: () => Promise<void>;
}

export type KeyStyleStore = KeyStyleState & KeyStyleActions;

const createKeyStyleStore = createSyncedStore<KeyStyleStore>(
    KEY_STYLE_STORE,
    (set, get) => ({
        appearance: {
            monitor: null,
            flexDirection: "column",
            alignment: "bottom-right",
            marginX: 60,
            marginY: 60,
            animation: "fade",
            animationDuration: 0.25,
            style: "mint",
        },
        layout: {
            showIcon: false,
            showSymbol: false,
            showPressCount: true,
            iconAlignment: "flex-end",
        },
        color: {
            color: "#01bc8f",
            secondaryColor: "#009c78",
            useGradient: false,
        },
        modifier: {
            highlight: false,
            color: "#3a86ff",
            secondaryColor: "#000000",
            textColor: "#000000",
            borderColor: "#000000",
        },
        text: {
            size: 32,
            color: "#ffffff",
            caps: "lowercase",
            variant: "text-short",
            alignment: "center",
        },
        border: {
            enabled: false,
            width: 2,
            color: "#1a1a1a",
            radius: 0.48,
        },
        background: {
            enabled: false,
            color: "#ffffff99",
        },
        mouse: {
            showClicks: false,
            size: 150,
            color: "#01bc8f",
            keepHighlight: false,
            showIndicator: false,
            keepIndicator: false,
            indicatorSize: 50,
            indicatorOffsetX: 50,
            indicatorOffsetY: 50,
        },

        applyStyle: (changes) => set(changes),
        setAppearance: (appearance) => set((state) => ({ appearance: { ...state.appearance, ...appearance } })),
        setLayout: (layout) => set((state) => ({ layout: { ...state.layout, ...layout } })),
        setColor: (color) => set((state) => ({ color: { ...state.color, ...color } })),
        setModifier: (modifier) => set((state) => ({ modifier: { ...state.modifier, ...modifier } })),
        setText: (text) => set((state) => ({ text: { ...state.text, ...text } })),
        setBorder: (border) => set((state) => ({ border: { ...state.border, ...border } })),
        setBackground: (background) => set((state) => ({ background: { ...state.background, ...background } })),
        setMouse: (mouse) => set((state) => ({ mouse: { ...state.mouse, ...mouse } })),

        import: async () => {
            try {
                const filePath = await open({
                    multiple: false,
                    filters: [{
                        name: i18next.t('jsonFiles', 'JSON Files'),
                        extensions: ['json']
                    }]
                });
                if (!filePath || typeof filePath !== 'string') return;

                const content = await readTextFile(filePath);
                const parsedData: KeyStyleState = JSON.parse(content);

                if (
                    !parsedData.appearance || !parsedData.layout || !parsedData.color ||
                    !parsedData.modifier || !parsedData.text || !parsedData.border ||
                    !parsedData.background || !parsedData.mouse
                ) {
                    toast.warning(i18next.t('invalidFileFormat', 'Invalid file format'), { description: filePath });
                    return;
                }
                set(() => ({
                    appearance: parsedData.appearance,
                    layout: parsedData.layout,
                    color: parsedData.color,
                    modifier: parsedData.modifier,
                    text: parsedData.text,
                    border: parsedData.border,
                    background: parsedData.background,
                    mouse: parsedData.mouse,
                }));
                toast.success(i18next.t('importDone', 'Imported successfully'), { description: filePath });
            } catch (err) {
                toast.error(i18next.t('errorImportingFile', 'Error importing file'), {
                    description: err instanceof Error ? err.message : String(err),
                })
            }
        },
        export: async () => {
            const state = get();
            const exportData: KeyStyleState = {
                appearance: state.appearance,
                layout: state.layout,
                color: state.color,
                modifier: state.modifier,
                text: state.text,
                border: state.border,
                background: state.background,
                mouse: state.mouse,
            };
            try {
                const filePath = await save({
                    defaultPath: "key_style.json",
                    filters: [{ name: i18next.t('jsonFiles', 'JSON Files'), extensions: ["json"] }],
                });
                if (!filePath) return;
                await writeTextFile(filePath, JSON.stringify(exportData, null, 2));
                toast.success(i18next.t('exportDone', 'Exported successfully'), { description: filePath });
            } catch (err) {
                toast.error(i18next.t('errorExportingFile', 'Error exporting file'), {
                    description: err instanceof Error ? err.message : String(err),
                })
            }
        }
    }),
    (config) => persist(config, {
        name: KEY_STYLE_STORE,
        version: 2,
        migrate: (stored) => {
            const previous = stored as KeyStyleStore;
            if (previous.mouse?.color?.toLowerCase() === "#009dff") previous.mouse.color = "#01bc8f";
            // Preserve a previously selected pink gradient as its own swatch.
            if (previous.color?.color?.toLowerCase() === "#f06292") {
                previous.customPalette = { color: previous.color, text: previous.text.color, border: previous.border.color };
                previous.color = { color: "#01bc8f", secondaryColor: "#009c78", useGradient: false };
                previous.text.color = "#ffffff";
                previous.border.color = "#1a1a1a";
                previous.modifier.highlight = false;
            }
            return previous;
        },
        storage: createJSONStorage(() => tauriStorage),
    }),
);

export const useKeyStyle = createKeyStyleStore(getCurrentWindow().label === "settings");
