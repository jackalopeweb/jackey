import { components } from ".";
import { AppearanceSettings, useKeyStyle } from "@/stores/key_style";
import { KeyEvent } from "@/types/event";

const sample = [new KeyEvent("ControlLeft"), new KeyEvent("KeyA")];

export function KeySample({ style }: { style: AppearanceSettings["style"] }) {
    const size = useKeyStyle(state => state.text.size);
    const Cap = components[style];
    return <span aria-hidden data-minimal={style === "minimal"} className="key-sample"
        style={{ zoom: 16 / size, gap: size * (style === "minimal" ? .75 : .3) }}>
        {sample.map((event, index) =>
            <Cap key={event.name} event={event} lastest={index === 1} isPressed={false} />)}
    </span>;
}
