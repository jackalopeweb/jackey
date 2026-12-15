import { Rule } from "./rule";
import { Switch } from "../ui/switch";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useTranslation } from "react-i18next";
import { ArrowLeftRight, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useKeyEvent } from "@/stores/key_event";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

type Options = {
    enabled: boolean;
    mode: "manual" | "auto";
    first: string;
    second: string;
    shortcut: string[];
    exceptions: string;
};

const languages = { "en-US":"English", "ru-RU":"Русский", "zh-TW":"繁體中文", "zh-CN":"中文", "fr-FR":"Français", "es-ES":"Español" };
const defaults = ["ControlLeft", "Alt"];
const names: Record<string,string> = {ControlLeft:"Ctrl",ShiftLeft:"Shift",MetaLeft:"Win",BackQuote:"`",LeftBracket:"[",RightBracket:"]",SemiColon:";",Dot:".",Return:"Enter"};
const physical: Record<string,string> = {Backquote:"BackQuote",BracketLeft:"LeftBracket",BracketRight:"RightBracket",Semicolon:"SemiColon",Period:"Dot",Enter:"Return",Backslash:"BackSlash"};
function capture(e: React.KeyboardEvent) {
    const keys = [];
    if (e.ctrlKey) keys.push("ControlLeft");
    if (e.shiftKey) keys.push("ShiftLeft");
    if (e.altKey) keys.push("Alt");
    if (e.metaKey) keys.push("MetaLeft");
    if (!/^(Control|Shift|Alt|Meta)(Left|Right)$/.test(e.code))
        keys.push(physical[e.code] ?? e.code.replace(/^Digit/,"Num").replace(/^Arrow(.+)$/, "$1Arrow"));
    return keys;
}

export function LayoutCorrection() {
    const { t } = useTranslation();
    const [options, set] = useState<Options>();
    const [recording, record] = useState(false);
    const pending = useRef<string[]>([]);
    const toggle = useKeyEvent(s => s.toggleShortcut);
    const error = () => toast.error(t("layoutError","Unable to save. Check the shortcut."));
    useEffect(() => { invoke<Options>("layout_options").then(set).catch(error); }, []);
    if (!options) return null;
    const save = (patch: Partial<Options>) => {
        const next = { ...options, ...patch };
        set(next);
        invoke("configure_layout", { options:next }).catch(() => { set(options); error(); });
    };
    const dropdown = (key: "first"|"second", other:"first"|"second") =>
        <Select value={options[key]} onValueChange={v => save(v === options[other] ?
            {first:options.second, second:options.first} : {[key]:v})}>
            <SelectTrigger aria-label={key === "first" ? t("firstLayout","First layout") : t("secondLayout","Second layout")}><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(languages).map(([v,name]) =>
                <SelectItem key={v} value={v}>{name}</SelectItem>)}</SelectContent>
        </Select>;
    return <section className="layout-correction">
        <div className="correction-row">
            <h2>{t("fixLayout","Convert selected text")}</h2>
            <Switch aria-label={t("fixLayout","Convert selected text")} checked={options.enabled}
                onCheckedChange={enabled => save({enabled})}/>
        </div>
        {options.enabled && <>
            <div className="correction-row">
                <span>{t("layoutPair","Layouts")}</span>
                <div>{dropdown("first","second")}<ArrowLeftRight size={17}/>{dropdown("second","first")}</div>
            </div>
            {options.mode === "manual" && <div className="correction-row">
                <span>{t("fixSelection","Keyboard shortcut")}</span>
                <div>
                    <button className="record-layout" aria-pressed={recording}
                        onClick={() => {pending.current=[];record(true);}}
                        onBlur={() => record(false)}
                        onKeyDown={e => {
                            if(!recording) return;
                            e.preventDefault();
                            if(e.key === "Escape"){record(false);return;}
                            if(!e.repeat) pending.current=capture(e);
                        }}
                        onKeyUp={e => {
                            if(!recording || !pending.current.length) return;
                            e.preventDefault();
                            const shortcut=pending.current;
                            record(false);
                            if(shortcut.length < 2 || [...shortcut].sort().join() === [...toggle].sort().join()) return error();
                            save({shortcut});
                        }}>
                        {recording ? t("fixPress","Press keys…") : options.shortcut.map(k=>names[k] ?? k.replace(/^(Key|Num)/,"")).join(" + ")}
                    </button>
                    <button title={t("resetCombo","Reset to Ctrl + Alt")} onClick={()=>save({shortcut:defaults})}><RotateCcw size={17}/></button>
                </div>
            </div>}
            <Rule label={t("fixAuto","Auto")} checked={options.mode === "auto"}
                onChange={on => save({mode:on ? "auto" : "manual"})}/>
            {options.mode === "auto" && <label>
                {t("fixExceptions","Exceptions")}
                <textarea rows={2} maxLength={1500} value={options.exceptions}
                    onChange={e=>save({exceptions:e.target.value})}/>
                <small>{t("fixHint","Separate words with commas. Only recognized words are corrected during typing.")}</small>
            </label>}
            {[options.first,options.second].some(l=>l.startsWith("zh")) &&
                <small>{t("fixIME","Phonetic input only. Chinese characters are left unchanged.")}</small>}
        </>}
    </section>;
}
