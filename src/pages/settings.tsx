import { useKeyEvent } from "@/stores/key_event";
import { motion, useAnimationControls, AnimatePresence, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { latestUpdate } from "@/components/settings/about";
import { Download, ChevronLeft, Minus, Monitor, PenTool, Settings as Gear, X } from "lucide-react";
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
        <span>{label}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" data-crossed={!!active}>
            <defs>
                <mask id="eye-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                    <rect width="24" height="24" fill="white" stroke="none"/>
                    <path className="eye-slash" pathLength="1" d="M4 0L24 20" stroke="black" strokeWidth="5.6"/>
                </mask>
            </defs>
            <g mask="url(#eye-cut)">
                <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/>
                <circle cx="12" cy="12" r="3"/>
            </g>
            <path className="eye-slash" pathLength="1" d="M2 2L22 22"/>
        </svg>
    </button>;
}

function Customization() {
    const reduced = useReducedMotion();
    const { t } = useTranslation();
    const scroll = useRef<HTMLDivElement>(null);
    const [mouse, setMouse] = useState(false);
    return <>
        <div className="customize-switch">
            {[t("keycap", "Keys"), t("mouse", "Mouse")].map((label, index) => {
                const active = mouse === Boolean(index);
                return <button key={index} aria-pressed={active} onClick={() => { if (!active) scroll.current?.scrollTo(0, 0); setMouse(Boolean(index)); }}>
                    {label}
                    {active && <motion.span layoutId="active-tab" className="active-tab"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
                </button>;
            })}
        </div>
        <div className="settings-scroll" data-section="customize" ref={scroll}>
        <AnimatePresence initial={false}>
            <motion.div key={String(mouse)} initial={reduced ? false : { opacity: 0, x: mouse ? 14 : -14 }}
                animate={{ opacity: 1, x: 0 }} transition={{ duration: .22, ease: "easeOut" }}>
                {mouse ? <MouseSettings /> : <KeycapSettings />}
            </motion.div>
        </AnimatePresence>
        </div>
    </>;
}

export default function Settings() {
    const { t } = useTranslation();
    const [section, setSection] = useState<(typeof sections)[number]>(sections[1]);
    const [compact, setCompact] = useState(false);

    const [update, setUpdate] = useState("");
    useEffect(() => {
        let alive = true;
        const check = () => latestUpdate().then(tag => { if (alive) setUpdate(tag); }).catch(() => {});
        void check();
        const timer = window.setInterval(check, 3600000);
        return () => { alive = false; clearInterval(timer); };
    }, []);
    const [updating, setUpdating] = useState(false);
    const [received, setReceived] = useState(0);
    const install = async () => {
        if (!update || updating) return;
        setReceived(0);
        setUpdating(true);
        try {
            const progress = new Channel<number>();
            progress.onmessage = setReceived;
            await invoke("install_update", { tag: update, progress });
        } catch {
            toast.error(t("installFailed","Could not update. Check your connection and folder permissions."));
            setUpdating(false);
        }
    };
    const controls = useAnimationControls();
    const reduced = useReducedMotion();
    const phase = useRef<"open" | "closing" | "hidden">("open");
    const [minimized, setMinimized] = useState(false);
    const minimize = async () => {
        if (phase.current !== "open") return;
        phase.current = "closing";
        setMinimized(true);
        try {
            await controls.start({ opacity: 0, scale: .91, y: 12,
                transition: { duration: reduced ? 0 : .18, ease: [.4, 0, .8, .4] } });
            phase.current = "hidden";
            await appWindow.minimize();
        } catch {
            phase.current = "open";
            controls.set({opacity:1,scale:1,y:0});
            setMinimized(false);
        }
    };
    useEffect(() => {
        const restore = () => {
            if (document.hidden || phase.current !== "hidden") return;
            phase.current = "open";
            setMinimized(false);
            void controls.start({ opacity: 1, scale: 1, y: 0,
                transition: { duration: reduced ? 0 : .23, ease: [.16, 1, .3, 1] } });
        };
        window.addEventListener("focus", restore);
        document.addEventListener("visibilitychange", restore);
        return () => {
            window.removeEventListener("focus", restore);
            document.removeEventListener("visibilitychange", restore);
        };
    }, [controls, reduced]);
    const blocked=useKeyEvent(s=>s.appMode==="only" && s.apps.length===0);
    const [dismissed,dismiss]=useState(false);
    useEffect(()=>{ if(!blocked)dismiss(false); },[blocked]);
    const tab = section.id;
    const sidebarAction = compact ? t("expand", "Expand menu") : t("collapse", "Collapse menu");

    return <motion.div animate={controls} initial={false} className={minimized ? "settings-shell minimizing" : "settings-shell"} data-compact={compact}>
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
            <div className="sidebar-bottom">
            <button className="collapse-menu" title={sidebarAction} aria-label={sidebarAction}
                aria-expanded={!compact} onClick={() => setCompact(value => !value)}>
                <ChevronLeft />
            </button>
            {update && <button className="release-link" disabled={updating} aria-busy={updating} onClick={install}
                aria-label={t("upgrade","Update") + " " + update} title={t("upgrade","Update") + " " + update}>
                {updating && <span aria-hidden="true" className="update-fill"
                    data-pending={received === 0 || received === 1}
                    style={{ transform: "scaleX(" + (received || 0) + ")" }} />}
                <Download aria-hidden="true" />
                <span className="release-caption">{updating ? t("installing","Updating…") : t("upgrade","Update")}</span>
            </button>}
            </div>
        </aside>
        <main className="settings-panel">
            <header data-tauri-drag-region="">
                <h1 key={tab} data-tauri-drag-region="">{t(section.id, section.label)}</h1>
                <div className="window-actions">
                    <button onClick={minimize} aria-label={t("minimize", "Minimize")}><Minus /></button>
                    <button onClick={() => appWindow.close()} aria-label={t("close", "Close")}><X /></button>
                </div>
            </header>
            {tab === "settings" && <AnimatePresence>
                {blocked && !dismissed && <motion.div key="filter-warning" className="warning-wrap"
                    initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}}
                    exit={{height:0,opacity:0,transition:{duration:reduced?0:.34,ease:[.42,0,.2,1]}}}
                    transition={{duration:reduced?0:.38,ease:[.22,.75,.22,1]}}>
                <div role="status" className="filter-warning">
                <button className="warning-close" aria-label="Закрыть уведомление" onClick={()=>dismiss(true)}><X size={18}/></button>
                <span>Список «Только в выбранных» пуст. Клавиши и кисть скрыты во всех приложениях.</span>
                <button onClick={()=>useKeyEvent.getState().applyPreferences({appMode:"off"})}>Выбрать «Везде»</button>
                </div>
                </motion.div>}
            </AnimatePresence>}
            {tab === "customize" ? <Customization /> : <div key={tab} className="settings-scroll" data-section={tab}>
                {tab === "system" && <GeneralSettings />}
                {tab === "settings" && <Rules />}
                {tab === "placement" && <AppearanceSettings />}
                {tab === "about" && <AboutPage />}
            </div>}
        </main>
    </motion.div>;
}
