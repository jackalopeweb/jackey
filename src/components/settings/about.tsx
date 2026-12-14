import { openUrl } from "@tauri-apps/plugin-opener"
import { useState } from "react"
import { toast } from "sonner"
import { useTranslation } from "react-i18next"
import { version } from "../../../package.json"

const BASE_VERSION = "2.1.2"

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
