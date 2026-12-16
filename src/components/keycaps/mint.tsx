import type { CSSProperties } from "react";
import { useKeyStyle } from "@/stores/key_style";
import type { KeycapProps } from ".";
import { KeycapBase } from "./base";
import { PressCount } from "./press-count";

export function MintKeycap({ event, lastest }: KeycapProps) {
    const { color, modifier, text, border, layout } = useKeyStyle();
    const scheme = event.isModifier() && modifier.highlight ? modifier : color;
    const outline = event.isModifier() && modifier.highlight ? modifier.borderColor : border.color;

    return (
        <div className="mint-key" style={{
            fontSize: text.size,
            "--cat-fill": color.useGradient
                ? `linear-gradient(${color.angle ?? 180}deg, ${scheme.color}, ${scheme.secondaryColor})`
                : scheme.color,
            "--cat-round": (0.18 + border.radius * .58) + "em",
            "--cat-stroke": (border.enabled ? border.width : 0) + "px",
            "--cat-outline": border.enabled ? outline : "transparent",
        } as CSSProperties}>
            {lastest && layout.showPressCount && event.pressedCount > 1 && <PressCount count={event.pressedCount} />}
            <KeycapBase event={event} />
        </div>
    );
}
