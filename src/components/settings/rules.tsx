import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { I18nProvider } from "react-aria-components";
import { invoke } from "@tauri-apps/api/core";
import { platform } from "@tauri-apps/plugin-os";
import { toast } from "sonner";
import { NumberInput } from "@/components/ui/number-input";
import { useKeyEvent } from "@/stores/key_event";
import { useKeyStyle } from "@/stores/key_style";

interface RuleProps {
    label: string;
    description?: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (enabled: boolean) => void;
}

function Rule({ label, description, checked, disabled, onChange }: RuleProps) {
    return <label className="rule" title={description}>
        <input type="checkbox" checked={checked} disabled={disabled}
            onChange={event => onChange(event.target.checked)} />
        <span className="tick-box" aria-hidden="true">
            <svg viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="3">
                <path d="M6 13.5L13 21l11-13" />
            </svg>
        </span>
        {label}
    </label>;
}

export function Rules() {
    const { t, i18n } = useTranslation();
    const { englishLabels, setEnglishLabels, staticHold, setStaticHold, findCursor, setFindCursor,
        lingerDurationMs, setLingerDurationMs } = useKeyEvent();
    const { text, layout, setText, setLayout } = useKeyStyle();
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

    return <div className="rules">
        <h2>{t("startup", "Startup")}</h2>
        <Rule label={t("launchAtLogin", "Launch automatically at login")}
            checked={!!launch} onChange={setStartup} disabled={busy || launch === undefined} />
        <h2>{t("rules", "Rules")}</h2>
        {platform() === "windows" && <Rule label={t("englishLabels", "Always use English key labels")}
            checked={englishLabels} onChange={setEnglishLabels} />}
        <Rule label={t("staticHold", "Keep held keys still")}
            description={t("staticHoldHint", "Keep a held key visible without replaying its animation")}
            checked={staticHold} onChange={setStaticHold} />
        <Rule label={t("iconsInstead", "Use icons instead of words (Shift, Enter…)")}
            checked={text.variant === "icon"} onChange={enabled => {
                if (enabled && text.variant !== "icon") {
                    setText({ variant: "icon", beforeIcons: { variant: text.variant, showIcon: layout.showIcon } });
                    setLayout({ showIcon: true });
                } else {
                    setText({ variant: text.beforeIcons?.variant ?? "text-short", beforeIcons: undefined });
                    setLayout({ showIcon: text.beforeIcons?.showIcon ?? false });
                }
            }} />
        <Rule label={t("findCursor", "Shake the mouse to find the pointer")}
            checked={findCursor} onChange={setFindCursor} />
        <div className="linger">
            <span>{t("linger", "Overlay duration")}</span>
            <I18nProvider locale={i18n.language}>
                <NumberInput className="duration-field" aria-label={t("theDurationKeysStayOnScreenInSeconds")}
                    value={lingerDurationMs / 1000} minValue={0} step={0.1}
                    onChange={seconds => setLingerDurationMs(seconds * 1000)} />
            </I18nProvider>
        </div>
    </div>;
}
