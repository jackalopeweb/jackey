import { openUrl } from "@tauri-apps/plugin-opener"
import { invoke } from "@tauri-apps/api/core"
import { Keyboard, MousePointerClick } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useTranslation } from "react-i18next"
import { version } from "../../../package.json"

export const visitReleasePage = () => openUrl("https://github.com/jackalopeweb/jackey/releases/latest");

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

export const AboutPage = ({updateAvailable, onUpdate}: {updateAvailable: string; onUpdate: (tag:string)=>void}) => {
    const { t } = useTranslation()
    const [checking, setChecking] = useState(false);
    const checkForUpdates = async () => {
        setChecking(true);
        try {
            const latestVersion = await latestUpdate();
            onUpdate(latestVersion);
            if (latestVersion) {
                toast.success(
                    t('newVersionAvailableVLatestVersion', 'New version available: v{{latestVersion}}', { latestVersion }),
                    {
                        action: { label: t('view', 'View'), onClick: visitReleasePage }
                    }
                );
            } else {
                toast.info(t('youAreUsingTheLatestVersion', 'You are using the latest version.'));
            }
        } catch (error) {
            toast.error(t('failedToCheckForUpdates', 'Failed to check for updates.'));
        }
        setChecking(false);
    }

    return <div className="flex flex-col items-center min-h-full text-center">
        <div className="my-auto py-6">
            <img className="w-24 mx-auto" src="./logo.svg" alt="" />
            <h2 className="mt-4 text-4xl font-semibold">jackey</h2>
            <p className="mt-2 text-base text-muted-foreground">v{version}</p>
            <p className="mt-6">{t("appPurpose", "Display key presses and mouse clicks on screen")}</p>
            <InputTotals />
        </div>
        <footer className="w-full border-t border-[var(--line)] pt-5 text-base text-muted-foreground">
            <p>{t("builtOn", "Based on")} <button className="text-[var(--mint)]" onClick={() => openUrl("https://github.com/mulaRahul/keyviz")}>Keyviz</button> · © 2026 Rahul Mula</p>
            <div className="flex flex-wrap justify-center gap-5 mt-3 text-sm">
                <button className="hover:underline" onClick={updateAvailable ? visitReleasePage : checkForUpdates} disabled={checking}>
                    {updateAvailable ? t("updateAvailable", "Update available") : t("checkJackey", "Check for updates")}
                </button>
                <button className="hover:underline" onClick={() => openUrl("https://discord.gg/er9pddccyS")}>Discord</button>
            </div>
        </footer>
    </div>
}
