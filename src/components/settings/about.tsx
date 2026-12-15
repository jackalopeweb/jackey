import { openUrl } from "@tauri-apps/plugin-opener"
import { invoke } from "@tauri-apps/api/core"
import { Keyboard, MousePointerClick } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useTranslation } from "react-i18next"
import { version } from "../../../package.json"

const BASE_VERSION = "2.1.2"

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
    const [checking, setChecking] = useState(false);
    const [updateAvailable, setUpdateAvailable] = useState(false);

    const visitReleasePage = () => {
        openUrl('https://github.com/mulaRahul/keyviz/releases');
    }

    const checkForUpdates = async () => {
        setChecking(true);
        try {
            const response = await fetch('https://api.github.com/repos/mulaRahul/keyviz/releases/latest')
            const data = await response.json()
            const latestVersion = data.tag_name.substring(1, 6);
            if (latestVersion !== BASE_VERSION) {
                setUpdateAvailable(true);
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
                    {updateAvailable ? t("updateAvailable", "Update available") : t("baseUpdates", "Check for base project updates")}
                </button>
                <button className="hover:underline" onClick={() => openUrl("https://discord.gg/er9pddccyS")}>Discord</button>
            </div>
        </footer>
    </div>
}
