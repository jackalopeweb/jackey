import { invoke } from "@tauri-apps/api/core";
import { easeInOutExpo } from "@/lib/utils";
import { useKeyEvent } from "@/stores/key_event";
import { useKeyStyle } from "@/stores/key_style";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { MouseIndicator } from "./mouse-indicator";
import { platform } from "@tauri-apps/plugin-os";

const MIN_CLICK_DISPLAY_MS = 200;
const isMacos = platform() === "macos";

export const MouseOverlay = () => {
    const findCursor = useKeyEvent(state => state.findCursor);
    const shakeCount = useKeyEvent(state => state.shakeCount);
    useEffect(() => {
        if (!findCursor || !shakeCount || platform() !== "windows") return;
        const { x, y } = useKeyEvent.getState().mouse;
        const dpr = window.devicePixelRatio || 1;
        if (x < 0 || y < 0 || x >= innerWidth * dpr || y >= innerHeight * dpr) {
            invoke("locate_cursor").catch(console.error);
        }
    }, [shakeCount, findCursor]);
    const wheel = useKeyEvent(state => state.mouse.wheel);
    const pressedMouseButton = useKeyEvent(state => state.pressedMouseButton);
    const style = useKeyStyle(state => state.mouse);
    const animationDuration = Math.min(useKeyStyle(state => state.appearance.animationDuration), 0.25);

    const [show, setShow] = useState(false);

    const indicatorRef = useRef<HTMLDivElement>(null);
    const positionRef = useRef<HTMLDivElement>(null);
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pressTimestampRef = useRef<number | null>(null);

    // Handle minimum display duration for mouse clicks
    useEffect(() => {
        if (pressedMouseButton) {
            // Mouse button pressed - show immediately and record timestamp
            setShow(true);
            pressTimestampRef.current = Date.now();
            // Clear any pending timeout
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
                timeoutRef.current = null;
            }
        } else if (show && pressTimestampRef.current) {
            // Mouse button released - check if minimum duration has passed
            const elapsed = Date.now() - pressTimestampRef.current;

            if (elapsed >= MIN_CLICK_DISPLAY_MS) {
                // Already displayed long enough - hide immediately
                setShow(false);
                pressTimestampRef.current = null;
            } else {
                // Need to maintain visibility for remaining time
                timeoutRef.current = setTimeout(() => {
                    setShow(false);
                    pressTimestampRef.current = null;
                    timeoutRef.current = null;
                }, MIN_CLICK_DISPLAY_MS - elapsed);
            }
        }

        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, [pressedMouseButton, show]);

    // Subscribe to mouse movement without re-rendering React
    useEffect(() => {
        if (!positionRef.current) return;

        // Integrate in elapsed milliseconds. The ring tracks the pointer exactly.
        let x = 0, y = 0, tx = 0, ty = 0, last = 0, frame = 0;
        const follow = (now: number) => {
            frame = 0;
            const alpha = 1 - Math.exp(-Math.max(0, now - last) / 78);
            last = now;
            x += (tx - x) * alpha;
            y += (ty - y) * alpha;
            if (Math.hypot(tx - x, ty - y) > .25) frame = requestAnimationFrame(follow);
            else { x = tx; y = ty; }
            if (indicatorRef.current) indicatorRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        };
        const position = () => {
            const { mouse } = useKeyEvent.getState();
            const dpr = isMacos ? 1 : window.devicePixelRatio || 1;
            tx = mouse.x / dpr;
            ty = mouse.y / dpr;
            if (positionRef.current) positionRef.current.style.transform =
                `translate3d(${tx}px, ${ty}px, 0) translate(-50%, -50%)`;
            if (!indicatorRef.current) return;
            if (!last || Math.hypot(tx-x, ty-y) > 900) { x = tx; y = ty; }
            if (!frame) {
                last = performance.now();
                frame = requestAnimationFrame(follow);
            }
        };
        position();
        const unsubscribe = useKeyEvent.subscribe((state, prev) => {
            if (state.mouse.x !== prev.mouse.x || state.mouse.y !== prev.mouse.y) position();
        });
        return () => { unsubscribe(); cancelAnimationFrame(frame); };
    }, [findCursor, style.showClicks, style.keepHighlight, style.showIndicator, style.keepIndicator]);

    // Logic to determine if we should render anything at all to keep DOM light
    const shouldRender = findCursor || style.showClicks || style.keepHighlight || style.showIndicator || style.keepIndicator;
    if (!shouldRender) return null;


    return (
        <div className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-hidden">
            <div
                ref={positionRef}
                className="absolute top-0 left-0 will-change-transform"
                style={{
                    width: style.size,
                    height: style.size,
                }}
            >
                {findCursor && shakeCount > 0 && (
                    <motion.div key={shakeCount}
                        className="absolute left-1/2 top-1/2 -ml-18 -mt-18 size-36 rounded-full border-[6px] border-[#01bc8f] bg-[#01bc8f20] shadow-[0_0_0_3px_white]"
                        initial={{ opacity: 0, scale: 0.3 }}
                        animate={{ opacity: [0, 1, 1, 0], scale: [0.3, 1.15, 0.85, 1.2] }}
                        transition={{ duration: 1, times: [0, 0.15, 0.55, 1] }} />
                )}
                {style.showClicks && (
                    <motion.div
                        className="w-full h-full"
                        initial={false}
                        animate={{
                            opacity: show || style.keepHighlight ? 1 : 0,
                            scale: show ? 0.5 : 1.0,
                            borderWidth: style.size / 20,
                        }}
                        style={{
                            borderColor: style.color,
                            borderStyle: "solid",
                            borderRadius: "50%",
                        }}
                        transition={{
                            duration: animationDuration,
                            ease: easeInOutExpo,
                        }}
                    />
                )}

            </div>
            {style.showIndicator &&
                <div ref={indicatorRef} className="absolute left-0 top-0 will-change-transform">
                    <motion.div
                        animate={{ opacity: show || style.keepIndicator || wheel !== 0 ? 1 : 0 }}
                        transition={{ duration: 0.2 }}
                    >
                        <MouseIndicator />
                    </motion.div>
                </div>
            }
        </div>
    );
};
