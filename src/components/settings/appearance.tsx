import { useKeyEvent } from "@/stores/key_event";
import { Switch } from "../ui/switch";
import { emitTo } from "@tauri-apps/api/event";
import { RotateCw } from "lucide-react";
import { Button } from "../ui/button";
import { useEffect, useState } from "react";

import { AlignmentSelector } from "@/components/ui/alignment-selector";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { NumberInput } from "@/components/ui/number-input";
import { NumberScrubber } from "@/components/ui/number-input-scrub";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { useKeyStyle } from "@/stores/key_style";
import { ComputerIcon, KeyframesDoubleIcon, KeyframesDoubleRemoveIcon, Link02Icon, ParagraphSpacingIcon, TextAlignLeftIcon, Unlink02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { availableMonitors, Monitor } from "@tauri-apps/api/window";
import { useTranslation } from 'react-i18next'


export const AppearanceSettings = () => {
    const { t } = useTranslation()
    const appearance = useKeyStyle(state => state.appearance);
    const setAppearance = useKeyStyle(state => state.setAppearance);


    const preview = (change: Partial<Pick<typeof appearance, "animation" | "animationDuration">> = {}) => {
        if (Object.keys(change).length) setAppearance(change);
        const { animation, animationDuration } = { ...appearance, ...change };
        void emitTo("main", "preview-animation", { animation, animationDuration });
    };

    const smartMove=useKeyEvent(s=>s.smartMove);
    const [marginLinked, setMarginLinked] = useState(appearance.marginX === appearance.marginY);
    const [monitors, setMonitors] = useState<Monitor[]>([]);

    useEffect(() => {
        availableMonitors().then(monitors => {
            setMonitors(monitors);
        });
    }, []);

    return <div className="options">

        <h2 className="text-sm text-muted-foreground font-medium">{t('position', 'Position')}</h2>
        {
            monitors.length > 0 &&
            <Item variant="muted">
                <ItemContent>
                    <ItemTitle>
                        <HugeiconsIcon icon={ComputerIcon} size="1em" />
                        {t('display', 'Display')}
                    </ItemTitle>
                    <ItemDescription>
                        {t('changeMonitordisplayForTheVisualisation', 'Change monitor/display for the visualisation.')}
                    </ItemDescription>
                </ItemContent>
                <ItemActions>
                    <Select
                        value={appearance.monitor ?? "smart"}
                        onValueChange={(value) => {
                            setAppearance({ monitor: value === "smart" ? null : value });
                        }}
                    >
                        <SelectTrigger className="w-auto">
                            <SelectValue placeholder={t('selectDisplay', 'Select Display')} />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectGroup>
                                <SelectItem value="smart">Smart Monitor</SelectItem>
                                {
                                    monitors.map((monitor, index) => (
                                        <SelectItem key={monitor.name} value={monitor.name ?? index.toString()}>
                                            {t('displayIndex', 'Display {{index}}', { index: index + 1 })} ({monitor.size.width}x{monitor.size.height})
                                        </SelectItem>
                                    ))
                                }
                            </SelectGroup>
                        </SelectContent>
                    </Select>
                </ItemActions>
            </Item>
        }

        <Item variant="muted">
            <ItemContent><ItemTitle>Smart Position</ItemTitle>
                <ItemDescription>{smartMove ? "Карточки уступают место курсору" : "Карточки плавно становятся прозрачными под курсором"}</ItemDescription>
            </ItemContent>
            <ItemActions><span className="text-sm">Прозрачность</span><Switch aria-label="Смещать клавиши" checked={smartMove} onCheckedChange={smartMove=>useKeyEvent.getState().applyPreferences({smartMove})}/><span className="text-sm">Смещение</span></ItemActions>
        </Item>
        <Item variant="muted">
            <ItemContent className="self-start">
                <ItemTitle>
                    <HugeiconsIcon icon={TextAlignLeftIcon} size="1em" /> {t('alignment', 'Alignment')}
                </ItemTitle>
                <ItemDescription>
                    {t('positionOfTheKeyVisualizationOnTheScreen', 'Position of the key visualization on the screen')}
                </ItemDescription>
            </ItemContent>
            <ItemActions>
                <AlignmentSelector
                    className="w-32 h-28 text-base"
                    value={appearance.alignment}
                    onChange={(value) => { setAppearance({ alignment: value }); preview(); }}
                    disabledOptions={["center"]}
                />
            </ItemActions>
        </Item>

        <Item variant="muted">
            <ItemContent>
                <ItemTitle>
                    <HugeiconsIcon icon={ParagraphSpacingIcon} size="1em" /> {t('margin', 'Margin')}
                </ItemTitle>
                <ItemDescription>
                    {t('spaceFromTheEdgeOfTheScreen', 'Space from the edge of the screen')}
                </ItemDescription>
            </ItemContent>
            <ItemActions>
                <NumberScrubber
                    value={appearance.marginX}
                    onChange={marginLinked ? (marginX => { setAppearance({ marginX }); setAppearance({ marginY: marginX }); }) : (marginX => setAppearance({ marginX }))}
                    min={0}
                    max={200}
                    step={1}
                    icon={<span className="ml-0.5 text-xs font-medium">X</span>}
                    className="w-18"
                />
                <Toggle
                    variant="default"
                    pressed={marginLinked}
                    onPressedChange={(pressed) => {
                        setMarginLinked(pressed);
                        if (pressed) {
                            setAppearance({ marginY: appearance.marginX });
                        }
                    }}
                    aria-label={t('marginLinked', 'Margin linked')}
                >
                    <HugeiconsIcon icon={marginLinked ? Link02Icon : Unlink02Icon} size="1em" />
                </Toggle>
                <NumberScrubber
                    value={appearance.marginY}
                    onChange={(marginY) => setAppearance({ marginY })}
                    min={0}
                    max={200}
                    step={1}
                    icon={<span className="ml-0.5 text-xs font-medium">Y</span>}
                    className="w-18"
                    disabled={marginLinked}
                />
            </ItemActions>
        </Item>

        <h2 className="text-sm text-muted-foreground font-medium">{t('animation', 'Animation')}</h2>

        <Item variant="muted">
            <ItemContent>
                <ItemTitle>
                    <HugeiconsIcon icon={KeyframesDoubleIcon} size="1em" /> {t('animation', 'Animation')}
                </ItemTitle>
            </ItemContent>
            <ItemActions>
                <Select value={appearance.animation} onValueChange={(value) => preview({ animation: value as typeof appearance.animation })}>
                    <SelectTrigger className="w-32">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectGroup>
                            <SelectItem value="none">{t('none', 'None')}</SelectItem>
                            <SelectItem value="fade">{t('fade', 'Fade')}</SelectItem>
                            <SelectItem value="zoom">{t('zoom', 'Zoom')}</SelectItem>
                            <SelectItem value="float">{t('float', 'Float')}</SelectItem>
                            <SelectItem value="slide">{t('slide', 'Slide')}</SelectItem>
                        </SelectGroup>
                    </SelectContent>
                </Select>
                <Button size="icon" variant="ghost" title={t("replay", "Replay animation")}
                    aria-label={t("replay", "Replay animation")} onClick={() => preview()}><RotateCw /></Button>
            </ItemActions>
        </Item>

        <Item variant="muted">
            <ItemContent>
                <ItemTitle>
                    <HugeiconsIcon icon={KeyframesDoubleRemoveIcon} size="1em" /> {t('animationSpeed', 'Animation Speed')}
                </ItemTitle>
                <ItemDescription>
                    {t('higherTheValueSlowerTheAnimation', 'Higher the value, slower the animation')}
                </ItemDescription>
            </ItemContent>
            <ItemActions>
                <NumberInput
                    value={appearance.animationDuration}
                    onChange={(animationDuration) => Number.isFinite(animationDuration) && preview({ animationDuration })}
                    step={0.05}
                    minValue={0.05}
                    maxValue={1}
                    className="w-32 h-8"
                />
            </ItemActions>
        </Item>
    </div>;
}
