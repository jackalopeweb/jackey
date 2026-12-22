import { Presentation } from "@/components/presentation";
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
  const [presenting,setPresenting]=useState(false);
  const [ink,setInk]=useState(false);
  const [allowed,setAllowed]=useState(true);
  const mode=useKeyEvent(s=>s.appMode);
  const apps=useKeyEvent(s=>s.apps);
  const presentation=useKeyEvent(s=>s.presentation);
  useEffect(()=>{
    let live=true;
    void invoke<boolean>("configure_smart",{mode,apps,presentation}).then(ok=>{
      if(live)setAllowed(mode==="off" || !!ok);
    }).catch(()=>{if(live)setAllowed(mode==="off")});
    return ()=>{live=false};
  },[mode,apps,presentation]);
  const [epoch, reset] = useState(0);
  const enabled = useKeyEvent(s => s.lensEnabled);
  useEffect(() => { void invoke("set_lens_enabled", { enabled }); }, [enabled]);
  const monitor = useKeyStyle((state) => state.appearance.monitor);
  const onEvent = useKeyEvent((state) => state.onEvent);
  const tick = useKeyEvent((state) => state.tick);

  // listening for input events
  const [isListening, setIsListening] = useState(true);

  const [preview, setPreview] = useState<AnimationPreview>();
  useEffect(() => {
    let timeout: number | undefined;
    let held = false;
    const stopPreview = () => {
      held = false;
      clearTimeout(timeout);
      timeout = undefined;
      setPreview(undefined);
    };
    const clear=()=>{
      reset(n=>n+1);stopPreview();
      useKeyEvent.setState({pressedKeys:[],heldLabels:{},groups:[],pressedMouseButton:null,shakeCount:0,
        mouse:{...useKeyEvent.getState().mouse,dragging:false,dragStart:undefined,wheel:0,lastScrollAt:undefined}});
    };
    const unlistenPromises = [
      listen("input-reset",clear),
      listen<boolean>("app-visibility",({payload})=>{if(!payload){clear();setInk(false)}setAllowed(payload)}),
      listen<boolean>("presenting",({payload})=>{clear();if(payload)setInk(true);setPresenting(payload)}),
      listen("privacy-clear", () => {
        reset(n => n + 1);
        stopPreview();
        useKeyEvent.setState({ pressedKeys: [], heldLabels: {}, groups: [] });
      }),
      // ───────────── input event listener ─────────────
      listen<EventPayload>("input-event", ({ payload }) => {
        if (payload.type === "KeyEvent" && payload.pressed && !held) stopPreview();
        if (useKeyStyle.getState().appearance.monitor == null &&
            (payload.type === "KeyEvent" || payload.type === "MouseButtonEvent") && payload.pressed) {
          void invoke("set_main_window_monitor", { monitorName: payload.type === "KeyEvent" ? "@active" : "@cursor" });
        }
        onEvent(payload);
      }),
      listen<{ name: string }>("input-repeat", ({ payload }) => {
        const state = useKeyEvent.getState();
        if (state.staticHold || !state.pressedKeys.includes(payload.name)) return;
        const group = state.groups[state.groups.length - 1];
        const key = group?.keys.find(k => k.name === payload.name);
        // Limit OS repeat to one visible step per 180 ms.
        if (!key || group.archivedAt != null || Date.now() - key.lastPressedAt < 180) return;
        if (state.showEventHistory) {
          const now = Date.now();
          const keys = group.keys.filter(k => k.in(state.pressedKeys)).map(k => new KeyEvent(k.name, k.label));
          const groups = [...state.groups.slice(0,-1), { ...group, archivedAt: now },
            { keys, createdAt: Math.max(now, group.createdAt + 1) }];
          useKeyEvent.setState({ groups: groups.slice(-state.maxHistory) });
          return;
        }
        key.press();
        useKeyEvent.setState({ groups: [...state.groups] });
      }),
      // Use the real overlay without recording simulated input or changing the listener.
      listen("end-alignment-preview", () => { if (held) stopPreview(); }),
      listen<Omit<AnimationPreview, "groups"> & {hold?:boolean}>("preview-animation", ({ payload }) => {
        clearTimeout(timeout);
        held = !!payload.hold;
        setPreview({ ...payload, groups: [{
          createdAt: performance.now(), keys: [new KeyEvent("ShiftLeft"), new KeyEvent("KeyA")]
        }] });
        if (!held) timeout = window.setTimeout(stopPreview, Math.max(1300, useKeyEvent.getState().lingerDurationMs + payload.animationDuration * 1000));
      }),
      // ───────────── store sync ─────────────
      listenForUpdates<KeyEventStore>(KEY_EVENT_STORE, useKeyEvent.setState),
      listenForUpdates<KeyStyleStore>(KEY_STYLE_STORE, useKeyStyle.setState),
      // ───────────── listener toggle ─────────────
      listen<boolean>("listening-toggle", (event) => {
        stopPreview();
        if (!event.payload) {
          useKeyEvent.setState({
            pressedKeys: [], heldLabels: {}, groups: [], pressedMouseButton: null, shakeCount: 0,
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

      try {
        await invoke("set_main_window_monitor", { monitorName: monitor ?? "@active" });
      } catch (error) {
        console.error("Failed to set monitor:", error);
      }
    }
    if(!ink)set_monitor();
  }, [monitor,ink]);


  if(!allowed && !preview)return null;

  if (!isListening && !preview && !ink) return null;

  return <div className="w-screen h-screen relative overflow-hidden">
    {isListening && !presenting && <MouseOverlay />}
    {!presenting && <KeyOverlay key={preview ? "preview" : epoch} preview={preview} />}
    {ink && <Presentation active={presenting} onDone={setInk} />}
  </div>;
}
