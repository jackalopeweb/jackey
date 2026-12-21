import { openUrl } from "@tauri-apps/plugin-opener"
import { invoke } from "@tauri-apps/api/core"
import { Keyboard, MousePointerClick } from "lucide-react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { version } from "../../../package.json"


export async function latestUpdate() {
    const response = await fetch("https://api.github.com/repos/jackalopeweb/jackey/releases/latest", {
        signal: AbortSignal.timeout(10000), cache: "no-cache"
    });
    if (!response.ok) throw new Error("Release check failed");
    const release = await response.json();
    const tag = String(release.tag_name).replace(/^v/, "");
    if (release.draft || release.prerelease || !/^\d+\.\d+\.\d+$/.test(tag)) return "";
    const current = version.split(".").map(Number);
    const delta = tag.split(".").map((n,i) => Number(n) - current[i]).find(n => n !== 0);
    return delta && delta > 0 ? tag : "";
}

function InputTotals() {
    const { t, i18n } = useTranslation();
    const [stats, setStats] = useState<{ shortcuts: number; clicks: number }>();
    useEffect(() => {
        let alive = true;
        const refresh = async () => {
            const totals = await invoke<{ shortcuts: number; clicks: number }>("input_totals");
            if (alive) setStats(totals);
        };
        void refresh();
        const timer = window.setInterval(refresh, 1000);
        return () => { alive = false; clearInterval(timer); };
    }, []);
    const format = new Intl.NumberFormat(i18n.language);
    return <div className="input-totals">
        <span><Keyboard /><b>{stats ? format.format(stats.shortcuts) : "–"}</b> {t("hotkeyTotal", "Shortcuts")}</span>
        <span><MousePointerClick /><b>{stats ? format.format(stats.clicks) : "–"}</b> {t("clickTotal", "Clicks")}</span>
    </div>;
}

export const AboutPage = () => {
    const { t } = useTranslation()
    return <div className="flex flex-col items-center min-h-full text-center">
        <div className="my-auto py-6">
            <img className="w-24 mx-auto" src="./logo.svg" alt="" />
            <h2 className="mt-4 text-4xl font-semibold">jackey</h2>
            <p className="mt-2 text-base">Вайбкодер <button className="text-[var(--mint)] font-medium hover:underline" onClick={() => openUrl("https://jackalope-design.ru/")}>jackalope-design</button></p>
            <p className="mt-2 text-sm text-muted-foreground">v{version}</p>
            <p className="mt-6">{t("appPurpose", "Display key presses and mouse clicks on screen")}</p>
            <InputTotals />
        </div>
        <footer className="w-full border-t border-[var(--line)] pt-4 text-sm text-muted-foreground">
            <p>{t("builtOn", "Based on")} <button className="underline underline-offset-4" onClick={() => openUrl("https://github.com/mulaRahul/keyviz")}>Keyviz</button> · Rahul Mula</p>
        </footer>
    </div>
}
