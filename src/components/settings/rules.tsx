import { AppPicker } from "./app-picker";
import { Button } from "../ui/button";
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
    const {appMode,presentation,inkDelay,applyPreferences}=useKeyEvent();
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
        <Rule label="Презентация · дважды нажми левый Alt и удерживай" checked={presentation} onChange={presentation=>applyPreferences({presentation})}/>
        {presentation && <>
            <p className="text-sm text-muted-foreground">Левая кнопка рисует, правая очищает. После отпускания Alt рисунок исчезает по ходу пера.</p>
            <div className="linger">
                <span>Задержка исчезновения, с</span>
                <I18nProvider locale={i18n.language}>
                    <NumberInput className="duration-field" aria-label="Задержка исчезновения" value={inkDelay}
                        minValue={0} maxValue={30} step={0.5}
                        onChange={value=>Number.isFinite(value) && applyPreferences({inkDelay:value})}/>
                </I18nProvider>
            </div>
        </>}
        <div className="linger">
            <span>{t("linger", "Overlay duration")}</span>
            <I18nProvider locale={i18n.language}>
                <NumberInput className="duration-field" aria-label={t("theDurationKeysStayOnScreenInSeconds")}
                    value={lingerDurationMs / 1000} minValue={0} step={0.1}
                    onChange={seconds => setLingerDurationMs(seconds * 1000)} />
            </I18nProvider>
        </div>
        <InputFilters />
        <h2>Показ в приложениях</h2>
        <div className="flex flex-wrap gap-2">
        {(["off","except","only"] as const).map((mode,i)=><Button key={mode} variant={appMode===mode?"default":"outline"} aria-pressed={mode===appMode} onClick={()=>applyPreferences({appMode:mode})}>{["Везде","Кроме выбранных","Только в выбранных"][i]}</Button>)}
        </div>
        {appMode!=="off" && <AppPicker />}
        {platform() === "windows" && <LayoutCorrection />}
    </div>;
}
