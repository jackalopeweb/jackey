import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { easeOutQuint } from "@/lib/utils";
import { useKeyEvent } from "@/stores/key_event";
import { useKeyStyle } from "@/stores/key_style";
import { alignmentForColumn, alignmentForRow } from "@/types/style";
import { AnimatePresence, motion, Variants } from "motion/react";
import type { AppearanceSettings } from "@/stores/key_style";
import { Keycap } from "./keycaps";


const fadeVariants: Variants = {
    visible: { opacity: 1 },
    hidden: { opacity: 0 },
}

function keyVariants(animation: AppearanceSettings["animation"], size: number): Variants {
    switch (animation) {
        case "none":
            return {
                visible: {},
                hidden: {}
            };
        case "fade":
            return fadeVariants;
        case "zoom":
            return {
                visible: { scale: 1, opacity: 1 },
                hidden: { scale: 0, opacity: 0 }
            };
        case "float":
            return {
                visible: { opacity: 1, y: 0 },
                hidden: { opacity: 0, y: size }
            };
        case "slide":
            return {
                visible: { opacity: 1, x: 0 },
                hidden: { opacity: 0, x: size }
            };
    }
}

export type AnimationPreview = Pick<AppearanceSettings, "animation" | "animationDuration"> &
    Pick<ReturnType<typeof useKeyEvent.getState>, "groups">;

export const KeyOverlay = ({ preview }: { preview?: AnimationPreview }) => {
    const pressedKeys = useKeyEvent(state => state.pressedKeys);
    const history = useKeyEvent(state => preview?.groups ?? state.groups);
    const showHistory = useKeyEvent(state => state.showEventHistory);
    const staticHold = useKeyEvent(state => state.staticHold);

    const current = useKeyStyle(state => state.appearance);
    const appearance = preview ? { ...current, ...preview } : current;
    const text = useKeyStyle(state => state.text);
    const border = useKeyStyle(state => state.border);
    const background = useKeyStyle(state => state.background);

    // Drag follows the history direction while ordinary shortcuts stay together.
    const groups = history.flatMap<(typeof history)[number] & { separate?: boolean }>(group => {
        if (appearance.flexDirection !== "column" || group.keys.length < 2 ||
            !group.keys.some(key => key.name === "Drag")) return [group];
        return [
            { ...group, keys: group.keys.filter(key => key.name !== "Drag") },
            { ...group, keys: group.keys.filter(key => key.name === "Drag"), separate: true },
        ];
    });

    const alignment = appearance.flexDirection === "row"
        ? alignmentForRow[appearance.alignment]
        : alignmentForColumn[appearance.alignment];

    const containerStyle = {
        flexDirection: appearance.flexDirection,
        paddingBlock: appearance.marginY,
        paddingInline: appearance.marginX,
        alignItems: alignment.alignItems,
        justifyContent: alignment.justifyContent,
        gap: text.size * 0.5,
    };

    const groupStyle = {
        display: "flex",
        columnGap: text.size * (appearance.style === "minimal" ? 0.75 : appearance.style === "mint" ? 0.3125 : 0.3),
        ...(background.enabled && {
            paddingInline: text.size * 0.4,
            paddingBlock: appearance.style === "minimal" ? text.size * 0.25 : text.size * 0.4,
            background: background.color,
            borderRadius: border.radius * (text.size * 1.75),
        }),
    }

    const surface = useRef<HTMLDivElement>(null);
    // A soft hole reveals the desktop under the real pointer without receiving clicks.
    useEffect(() => {
        if (!history.length) return;
        let frame = 0;
        const draw = () => {
            frame = 0;
            const root = surface.current;
            if (!root) return;
            const { x, y } = useKeyEvent.getState().mouse;
            const scale = window.devicePixelRatio || 1;
            const px = x / scale, py = y / scale;
            const radius = Math.max(34, text.size * 1.65);
            for (const row of root.children) {
                if (!(row instanceof HTMLElement)) continue;
                const b = row.getBoundingClientRect();
                const near = px >= b.left-radius && px <= b.right+radius &&
                    py >= b.top-radius && py <= b.bottom+radius;
                row.style.maskImage = near
                    ? `radial-gradient(circle ${radius}px at ${px-b.left}px ${py-b.top}px, transparent 30%, #000 100%)`
                    : "";
            }
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
        schedule();
        const off = useKeyEvent.subscribe((state, prev) => {
            if (state.mouse !== prev.mouse) schedule();
        });
        return () => { off(); cancelAnimationFrame(frame); };
    }, [history, text.size, appearance]);
    const visibleLabels = appearance.style === "minimal" ? groups.map(g => g.keys.map(k => k.name).join("+")).join("|") : "";
    useEffect(() => {
        if (!visibleLabels) return;
        let alive = true;
        let timer: number;
        const sample = async () => {
            const nodes = Array.from(surface.current?.querySelectorAll<HTMLElement>(".plain-key") ?? []);
            const points = nodes.map(node => {
                const b = node.getBoundingClientRect();
                return [Math.round(b.left + b.width / 2), Math.round(b.top + 1)];
            });
            try {
                const light = await invoke<boolean[]>("light_backgrounds", { points });
                if (alive) nodes.forEach((node, i) => {
                    if (light?.[i] !== undefined) node.dataset.light = String(light[i]);
                });
            } finally {
                if (alive) timer = window.setTimeout(sample, 280);
            }
        };
        void sample();
        return () => { alive = false; clearTimeout(timer); };
    }, [visibleLabels, appearance.animation, appearance.alignment, text.size]);
    const variants = keyVariants(appearance.animation, text.size);

    if (appearance.animation === "none") {
        return (
            <div ref={surface} className="w-full h-full flex" style={containerStyle}>
                {groups.map((group) => (
                    <div
                        key={group.separate ? group.createdAt + ":drag" : group.createdAt}
                        style={groupStyle}
                        className={background.enabled ? "overflow-hidden" : ""}
                    >
                        {group.keys.map((event, keyIndex) => (
                            <Keycap
                                key={event.name}
                                event={event}
                                lastest={group.keys.length - 1 === keyIndex}
                                isPressed={!preview && group.archivedAt == null && event.in(pressedKeys)}
                            />
                        ))}
                    </div>
                ))}
            </div>
        );
    }

    return (
        <div ref={surface} className="w-full h-full flex" style={containerStyle}>
            <AnimatePresence>
                {groups.map((group) => (
                    <motion.div
                        key={group.separate ? group.createdAt + ":drag" : group.createdAt}
                        layout={showHistory && !staticHold ? "position" : false}
                        variants={fadeVariants}
                        initial="hidden"
                        animate="visible"
                        exit="hidden"
                        style={groupStyle}
                        className={background.enabled ? "overflow-hidden" : ""}
                        transition={{
                            ease: easeOutQuint,
                            duration: showHistory || preview ? appearance.animationDuration : 0
                        }}
                    >
                        <AnimatePresence>
                            {group.keys.map((event, keyIndex) => (
                                <motion.div
                                    key={event.name}
                                    layout={staticHold ? false : "position"}
                                    variants={variants}
                                    initial="hidden"
                                    animate="visible"
                                    exit="hidden"
                                    transition={{
                                        ease: easeOutQuint,
                                        duration: appearance.animationDuration,
                                        layout: { duration: appearance.animationDuration / 3, ease: easeOutQuint },
                                    }}
                                >
                                    <motion.div key={staticHold ? 0 : event.pressedCount}
                                        variants={variants}
                                        initial={!staticHold && event.pressedCount > 1 ? "hidden" : false}
                                        animate="visible"
                                        transition={{ duration: Math.min(.14, appearance.animationDuration), ease: easeOutQuint }}>
                                    <Keycap
                                        event={event}
                                        lastest={group.keys.length - 1 === keyIndex}
                                        isPressed={!preview && group.archivedAt == null && event.in(pressedKeys)}
                                    />
                                    </motion.div>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    );
};
