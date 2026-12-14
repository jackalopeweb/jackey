import { AnimationPreview, KeyOverlay } from "@/components/key-overlay";
import { MouseOverlay } from "@/components/mouse-overlay";
import { KEY_EVENT_STORE, KeyEventStore, useKeyEvent } from "@/stores/key_event";
import { KEY_STYLE_STORE, KeyStyleStore, useKeyStyle } from '@/stores/key_style';
import { listenForUpdates } from '@/stores/sync';
import { EventPayload, KeyEvent } from "@/types/event";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState, } from "react";

export function Visualization() {
  const monitor = useKeyStyle((state) => state.appearance.monitor);
  const onEvent = useKeyEvent((state) => state.onEvent);
  const tick = useKeyEvent((state) => state.tick);

  // listening for input events
  const [isListening, setIsListening] = useState(true);

  const [preview, setPreview] = useState<AnimationPreview>();
  useEffect(() => {
    let timeout: number | undefined;
    const stopPreview = () => {
      if (timeout === undefined) return;
      clearTimeout(timeout);
      timeout = undefined;
      setPreview(undefined);
    };
    const unlistenPromises = [
      // ───────────── input event listener ─────────────
      listen<EventPayload>("input-event", ({ payload }) => {
        if (payload.type === "KeyEvent" && payload.pressed) stopPreview();
        onEvent(payload);
      }),
      // Use the real overlay without recording simulated input or changing the listener.
      listen<Omit<AnimationPreview, "groups">>("preview-animation", ({ payload }) => {
        clearTimeout(timeout);
        setPreview({ ...payload, groups: [{
          createdAt: performance.now(), keys: [new KeyEvent("ShiftLeft"), new KeyEvent("KeyA")]
        }] });
        timeout = window.setTimeout(stopPreview, 1100 + payload.animationDuration * 1000);
      }),
      // ───────────── store sync ─────────────
      listenForUpdates<KeyEventStore>(KEY_EVENT_STORE, useKeyEvent.setState),
      listenForUpdates<KeyStyleStore>(KEY_STYLE_STORE, useKeyStyle.setState),
      // ───────────── settings window open/close ─────────────
      listen<boolean>("settings-window", (event) => {
        useKeyEvent.setState({ settingsOpen: event.payload });
      }),
      // ───────────── listener toggle ─────────────
      listen<boolean>("listening-toggle", (event) => {
        stopPreview();
        if (!event.payload) {
          useKeyEvent.setState({
            pressedKeys: [], groups: [], pressedMouseButton: null, shakeCount: 0,
            mouse: { ...useKeyEvent.getState().mouse, wheel: 0, lastScrollAt: undefined, dragging: false, dragStart: undefined },
          });
        }
        setIsListening(event.payload);
      }),
    ];
    const id = setInterval(tick, 50);

    return () => {
      clearTimeout(timeout);
      clearInterval(id);
      unlistenPromises.forEach((p) => p.then((f) => f()));
    };
  }, []);

  useEffect(() => {
    const set_monitor = async () => {
      if (!monitor) return;
      try {
        await invoke("set_main_window_monitor", { monitorName: monitor });
      } catch (error) {
        console.error("Failed to set monitor:", error);
      }
    }
    set_monitor();
  }, [monitor]);

  if (!isListening && !preview) return null;

  return <div className="w-screen h-screen relative overflow-hidden">
    {isListening && <MouseOverlay />}
    <KeyOverlay key={preview ? "preview" : "live"} preview={preview} />
  </div>;
}
