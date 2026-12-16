import { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { availableMonitors } from "@tauri-apps/api/window";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { parse } from "valibot";
import { useTheme } from "../theme-provider";
import { Button } from "../ui/button";
import { useKeyEvent } from "@/stores/key_event";
import { useKeyStyle } from "@/stores/key_style";
import { Backup, Preferences, parseBackup, preferences } from "@/stores/preferences";

const filters = [{name:"JSON", extensions:["json"]}];

export function Transfer({refresh}:{refresh:()=>void}) {
    const {t,i18n} = useTranslation();
    const {theme,setTheme} = useTheme();
    const dialog = useRef<HTMLDialogElement>(null);
    const [pending,setPending] = useState<Backup>();
    const [busy,setBusy] = useState(false);

    async function snapshot():Promise<Preferences> {
        return parse(preferences,{
            format:"jackey/1",language:i18n.language,theme,
            startup:await invoke("plugin:autostart|is_enabled"),
            correction:await invoke("layout_options"),
            style:useKeyStyle.getState(), events:useKeyEvent.getState()
        });
    }

    async function exportFile() {
        try {
            const path = await save({defaultPath:"jackey-settings.json",filters});
            if (!path) return;
            await writeTextFile(path, JSON.stringify(await snapshot(),null,2));
            toast.success(t("exportDone","Exported successfully"));
        } catch {toast.error(t("errorExportingFile","Export failed"));}
    }

    async function importFile() {
        try {
            const path=await open({multiple:false,filters});
            if (typeof path !== "string") return;
            setPending(parseBackup(await readTextFile(path)));
            dialog.current?.showModal();
        } catch {toast.error(t("invalidFileFormat","Invalid settings file"));}
    }

    async function configure(p:Preferences) {
        await invoke("set_toggle_shortcut",{shortcut:p.events.toggleShortcut});
        await invoke("configure_layout",{options:p.correction});
        await invoke("set_locale",{locale:p.language});
        await i18n.changeLanguage(p.language);
        if (p.startup !== await invoke("plugin:autostart|is_enabled")) {
            await invoke(p.startup ? "plugin:autostart|enable" : "plugin:autostart|disable");
        }
        setTheme(p.theme);
        useKeyEvent.getState().applyPreferences(p.events);
    }

    async function apply() {
        if (!pending || busy) return;
        setBusy(true);
        try {
            const {appearance} = pending.style;
            if (appearance.monitor && !(await availableMonitors()).some(m=>m.name===appearance.monitor)) {
                appearance.monitor=useKeyStyle.getState().appearance.monitor;
                toast.info(t("monitorMissing","Monitor unavailable. Current display retained."));
            }
            if (pending.format === "jackey/1") {
                const prior=await snapshot();
                try {await configure(pending);}
                catch (error) {await configure(prior); throw error;}
                refresh();
            }
            useKeyStyle.getState().applyStyle({customPalette:undefined,...pending.style});
            toast.success(t("importDone","Imported successfully"));
        } catch {toast.error(t("errorImportingFile","Import failed"));}
        finally {setBusy(false);dialog.current?.close();}
    }

    return <section className="transfer">
        <h2>{t("transfer","Transfer settings")}</h2>
        <div>
            <Button variant="outline" onClick={importFile}><Download/>{t("import","Import")}</Button>
            <Button variant="outline" onClick={exportFile}><Upload/>{t("export","Export")}</Button>
        </div>
        <dialog ref={dialog} onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>setPending(undefined)}>
            <h2>{t("confirmTransfer","Apply settings?")}</h2>
            {pending?.format === "jackey/1" ? <>
                <p>{t("replacePreferences","This replaces appearance, shortcuts, filters, exceptions, language and theme.")}</p>
                <p>{t("startup","Startup")} — {pending.startup?t("on","On"):t("off","Off")}</p>
                <p>{t("fixLayout","Layout correction")} — {pending.correction.enabled ?
                    pending.correction.mode==="auto" ? t("fixAuto","Auto") : pending.correction.shortcut.join(" + ") : t("off","Off")}</p>
                <p>{t("filter","Filter")} — {pending.events.filter==="none" ? t("allKeysNotice","All keys, including typed text") :
                    pending.events.filter==="custom" ? t("custom","Custom") : t("hotkeys","Shortcuts")}</p>
            </> : <p>{t("legacyFile","Only the visual style will change.")}</p>}
            <div>
                <Button variant="outline" disabled={busy} onClick={()=>dialog.current?.close()}>{t("cancel","Cancel")}</Button>
                <Button disabled={busy} onClick={apply}>{t("apply","Apply")}</Button>
            </div>
        </dialog>
    </section>;
}
