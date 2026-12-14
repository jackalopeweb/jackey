import { useKeyStyle } from "@/stores/key_style";
import { KeyEvent } from "@/types/event";
import { LowProfileKeycap } from "./lowprofile";
import { LaptopKeycap } from "./laptop";
import { MinimalKeycap } from "./minimal";
import { PBTKeycap } from "./pbt";
import { MintKeycap } from "./mint";
import { useKeyEvent } from "@/stores/key_event";

export interface KeycapProps {
    event: KeyEvent;
    isPressed: boolean;
    lastest: boolean;
}

export const components = {
    mint: MintKeycap,
    minimal: MinimalKeycap,
    laptop: LaptopKeycap,
    lowprofile: LowProfileKeycap,
    pbt: PBTKeycap,
} as const;

export const Keycap = (props: KeycapProps) => {
    const style = useKeyStyle(state => state.appearance.style);
    const KeycapComponent = components[style];
    
    const staticHold = useKeyEvent(state => state.staticHold);
    return <KeycapComponent {...props} isPressed={props.isPressed && !staticHold} />;
};
