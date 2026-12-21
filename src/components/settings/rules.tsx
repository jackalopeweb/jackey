import { InputFilters } from "./general";
import { Rule } from "./rule";
import { LayoutCorrection } from "./layout-correction";
import { useTranslation } from "react-i18next";
import { I18nProvider } from "react-aria-components";
import { platform } from "@tauri-apps/plugin-os";
import { NumberInput } from "@/components/ui/number-input";
import { useKeyEvent } from "@/stores/key_event";

export function Rules() {
    const { t, i18n } = useTranslation();
    const { lensEnabled, setLensEnabled, findCursor, setFindCursor, englishLabels, setEnglishLabels, staticHold, setStaticHold, allShortcuts, setAllShortcuts,
        lingerDurationMs, setLingerDurationMs } = useKeyEvent();
    return <div className="rules">
        <h2>{t("rules", "Rules")}</h2>
        {platform() === "windows" && <Rule label={t("englishLabels", "Always use English key labels")}
            checked={englishLabels} onChange={setEnglishLabels} />}
        <Rule label={t("staticHold", "Keep held keys still")}
            description={t("staticHoldHint", "Keep a held key visible without replaying its animation")}
            checked={staticHold} onChange={setStaticHold} />
        <Rule label={t("allShortcuts", "Show all shortcuts with modifiers (Shift + A, Ctrl + /…)")}
            checked={allShortcuts} onChange={setAllShortcuts} />
        <Rule label={t("findCursor", "Shake the mouse to find the pointer")}
            checked={findCursor} onChange={setFindCursor} />
        <Rule label={t("doubleCtrlLens","Magnifier · double-tap Ctrl and hold the second press")}
            checked={lensEnabled} onChange={setLensEnabled} />
        <div className="linger">
            <span>{t("linger", "Overlay duration")}</span>
            <I18nProvider locale={i18n.language}>
                <NumberInput className="duration-field" aria-label={t("theDurationKeysStayOnScreenInSeconds")}
                    value={lingerDurationMs / 1000} minValue={0} step={0.1}
                    onChange={seconds => setLingerDurationMs(seconds * 1000)} />
            </I18nProvider>
        </div>
        <InputFilters />
        {platform() === "windows" && <LayoutCorrection />}
    </div>;
}
