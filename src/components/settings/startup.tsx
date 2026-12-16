import { Rule } from "./rule";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "sonner";

export function Startup(){
    const { t } = useTranslation();
    const [launch, setLaunch] = useState<boolean>();
    const [busy, setBusy] = useState(false);
    const launchError = () => toast.error(t("startupError", "Unable to access startup settings"));

    useEffect(() => {
        invoke<boolean>("plugin:autostart|is_enabled").then(setLaunch).catch(launchError);
    }, []);

    async function setStartup(enabled: boolean) {
        setBusy(true);
        try {
            await invoke(enabled ? "plugin:autostart|enable" : "plugin:autostart|disable");
            setLaunch(await invoke<boolean>("plugin:autostart|is_enabled"));
        } catch {
            launchError();
        } finally {
            setBusy(false);
        }
    }

    return <>
        <h2>{t("startup", "Startup")}</h2>
        <Rule label={t("launchAtLogin", "Launch automatically at login")}
            checked={!!launch} onChange={setStartup} disabled={busy || launch === undefined} />
    </>;
}
