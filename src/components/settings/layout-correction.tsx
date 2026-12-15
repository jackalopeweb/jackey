import { Rule } from "./rule";
import { Switch } from "../ui/switch";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useKeyEvent } from "@/stores/key_event";

type Options = {
    enabled: boolean;
    mode: "manual" | "auto";
    shortcut: string[];
    exceptions: string;
};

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
    return <section className="layout-correction">
        <div className="correction-row">
            <h2>{t("fixLayout","Convert selected text")}</h2>
            <Switch aria-label={t("fixLayout","Convert selected text")} checked={options.enabled}
                onCheckedChange={enabled => save({enabled})}/>
        </div>
        {options.enabled && <>
            <small>{t("layoutDirection","Detected from the text and installed Windows keyboard layouts.")}</small>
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
        </>}
    </section>;
}
