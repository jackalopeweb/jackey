import { open } from "@tauri-apps/plugin-dialog";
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
    const {apps,appMode,presentation,applyPreferences}=useKeyEvent();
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
        {presentation && <p className="text-sm text-muted-foreground">Левая кнопка рисует, правая очищает. Отпусти Alt, чтобы выйти.</p>}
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
        {appMode!=="off" && <div className="flex flex-wrap gap-2 items-center">
            <Button variant="outline" onClick={async()=>{
                const files=await open({multiple:true,filters:[{name:"Программы",extensions:["exe"]}]});
                if(files)applyPreferences({apps:[...new Set([...apps,...files.map(f=>f.split(/[\\/]/).pop()!.toLowerCase())])].slice(0,256)});
            }}>＋ Выбрать .exe</Button>
            {apps.map(name=><Button variant="outline" key={name} aria-label={"Убрать "+name} onClick={()=>applyPreferences({apps:apps.filter(n=>n!==name)})}>{name} ×</Button>)}
            {!apps.length && appMode==="only" && <span className="text-sm">Показ скрыт, пока список пуст</span>}
        </div>}
        {platform() === "windows" && <LayoutCorrection />}
    </div>;
}
