import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ChevronLeft, Minus, Monitor, PenTool, Settings as Gear, X, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { AboutPage, AppearanceSettings, GeneralSettings, KeycapSettings, MouseSettings } from "@/components/settings";
import { Rules } from "@/components/settings/rules";
import "./settings.css";

function PositionIcon() {
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.75">
        <path d="M2 18V9h9M2 9l9 9m11-12v9h-9m9 0-9-9" />
    </svg>;
}

function AboutIcon() {
    return <svg viewBox="0 0 24 24" fill="currentColor">
        <circle cx="12" cy="4.5" r="2.3" /><rect x="10.35" y="9" width="3.3" height="13" rx="1.65" />
    </svg>;
}

const sections = [
    { id: "system", icon: Monitor, label: "System" },
    { id: "settings", icon: Gear, label: "Settings" },
    { id: "customize", icon: PenTool, label: "Customization" },
    { id: "placement", icon: PositionIcon, label: "Position" },
    { id: "about", icon: AboutIcon, label: "About" },
] as const;

const appWindow = getCurrentWindow();

function ListeningButton() {
    const { t } = useTranslation();
    const [active, setActive] = useState<boolean>();
    const [busy, setBusy] = useState(false);
    const failed = () => toast.error(t("toggleError", "Could not change visualization status"));

    useEffect(() => {
        let cancelled = false;
        const subscription = listen<boolean>("listening-toggle", event => setActive(event.payload));
        subscription.then(() => invoke<boolean>("listening"))
            .then(value => { if (!cancelled) setActive(value); })
            .catch(failed);
        return () => {
            cancelled = true;
            subscription.then(unlisten => unlisten());
        };
    }, []);

    const label = active ? t("hideKeys", "Hide") : t("showKeys", "Show");
    const Icon = active ? EyeOff : Eye;
    return <button className="visibility-button" aria-label={label} title={label}
        disabled={busy || active === undefined} onClick={async () => {
            setBusy(true);
            try {
                setActive(await invoke<boolean>("toggle_listening"));
            } catch {
                failed();
            } finally {
                setBusy(false);
            }
        }}>
        <span>{label}</span><Icon />
    </button>;
}

function Customization() {
    const { t } = useTranslation();
    const [mouse, setMouse] = useState(false);
    return <>
        <div className="customize-switch">
            {[t("keycap", "Keys"), t("mouse", "Mouse")].map((label, index) => {
                const active = mouse === Boolean(index);
                return <button key={index} aria-pressed={active} onClick={() => setMouse(Boolean(index))}>
                    {label}
                    {active && <motion.span layoutId="active-tab" className="active-tab"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
                </button>;
            })}
        </div>
        <motion.div key={String(mouse)} initial={{ opacity: 0, x: mouse ? 14 : -14 }}
            animate={{ opacity: 1, x: 0 }} transition={{ duration: .22, ease: "easeOut" }}>
            {mouse ? <MouseSettings /> : <KeycapSettings />}
        </motion.div>
    </>;
}

export default function Settings() {
    const { t } = useTranslation();
    const [section, setSection] = useState<(typeof sections)[number]>(sections[1]);
    const [compact, setCompact] = useState(false);
    const shell = useRef<HTMLDivElement>(null);
    const minimizing = useRef(false);
    const minimize = async () => {
        if (minimizing.current) return;
        minimizing.current = true;
        const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
        const animation = motion && shell.current ? shell.current.animate([
            { opacity: 1, transform: "none" },
            { opacity: 0, transform: "translateY(12%) scale(.82)" }
        ], { duration: 210, easing: "cubic-bezier(.44,0,.8,.42)", fill: "forwards" }) : null;
        try {
            await animation?.finished;
            await appWindow.minimize();
        } finally {
            animation?.cancel();
            minimizing.current = false;
        }
    };
    useEffect(() => {
        const restore = () => {
            if (!document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
                shell.current?.animate([
                    { opacity: 0, transform: "translateY(7%) scale(.9)" },
                    { opacity: 1, transform: "none" }
                ], { duration: 260, easing: "cubic-bezier(.18,.84,.24,1)" });
            }
        };
        document.addEventListener("visibilitychange", restore);
        return () => document.removeEventListener("visibilitychange", restore);
    }, []);
    const tab = section.id;
    const sidebarAction = compact ? t("expand", "Expand menu") : t("collapse", "Collapse menu");

    // Retain the last combination for live styling only while editing its appearance.
    useEffect(() => {
        const update = () => emitTo("main", "settings-window",
            !document.hidden && (tab === "customize" || tab === "placement"));
        update();
        document.addEventListener("visibilitychange", update);
        return () => document.removeEventListener("visibilitychange", update);
    }, [tab]);

    return <div ref={shell} className="settings-shell" data-compact={compact}>
        <aside data-tauri-drag-region="">
            <ListeningButton />
            <nav aria-label={t("settings", "Settings")}>
                {sections.map(item => (
                    <button key={item.id} aria-current={tab === item.id ? "page" : undefined}
                        aria-label={t(item.id, item.label)} title={compact ? t(item.id, item.label) : undefined}
                        onClick={() => setSection(item)}>
                        <span className={"nav-icon nav-" + item.id}><item.icon /></span>
                        <span className="nav-label">{t(item.id, item.label)}</span>
                    </button>
                ))}
            </nav>
            <button className="collapse-menu" title={sidebarAction} aria-label={sidebarAction}
                aria-expanded={!compact} onClick={() => setCompact(value => !value)}>
                <ChevronLeft />
            </button>
        </aside>
        <main className="settings-panel">
            <header data-tauri-drag-region="">
                <h1 data-tauri-drag-region="">{t(section.id, section.label)}</h1>
                <div className="window-actions">
                    <button onClick={minimize} aria-label={t("minimize", "Minimize")}><Minus /></button>
                    <button onClick={() => appWindow.close()} aria-label={t("close", "Close")}><X /></button>
                </div>
            </header>
            <div key={tab} className="settings-scroll" data-section={tab}>
                {tab === "system" && <GeneralSettings />}
                {tab === "settings" && <Rules />}
                {tab === "customize" && <Customization />}
                {tab === "placement" && <AppearanceSettings />}
                {tab === "about" && <AboutPage />}
            </div>
        </main>
    </div>;
}
