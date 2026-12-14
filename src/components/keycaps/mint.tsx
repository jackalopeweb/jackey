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
            background: color.useGradient
                ? `linear-gradient(${color.angle ?? 180}deg, ${scheme.color}, ${scheme.secondaryColor})`
                : scheme.color,
            borderRadius: `${border.radius * 1.03}em`,
            boxShadow: border.enabled ? `0 0 0 ${border.width}px ${outline}` : undefined,
        }}>
            {lastest && layout.showPressCount && event.pressedCount > 1 && <PressCount count={event.pressedCount} />}
            <KeycapBase event={event} />
        </div>
    );
}
