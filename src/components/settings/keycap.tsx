import { emitTo } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { Rule } from "./rule";
import { AlignmentSelector } from "@/components/ui/alignment-selector";
import { Button } from "@/components/ui/button";
import { ColorInput } from "@/components/ui/color-picker";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGrid, ItemGroup, ItemTitle } from "@/components/ui/item";
import { KeySample } from "../keycaps/sample";
import { NumberInput } from "@/components/ui/number-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { KeyStyleState, useKeyStyle } from "@/stores/key_style";
import { AlignHorizontalCenterIcon, AlignLeftIcon, AlignRightIcon, Refresh01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Shuffle } from "lucide-react";
import { colord } from "colord";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";
import { useTranslation } from 'react-i18next'

export interface KeycapTheme {
    name: string;
    primary: string;
    secondary: string;
    text: string;
}

export const colorSchemes: KeycapTheme[] = [
    { name: "jackey", primary: "#01bc8f", secondary: "#009c78", text: "#ffffff" },
    {
        name: "Silver",
        primary: "#f8f8f8",
        secondary: "#dcdcdc",
        text: "#000000",
    },
    {
        name: "Stone",
        primary: "#606060",
        secondary: "#4b4b4b",
        text: "#f8f8f8",
    },
    {
        name: "Lime",
        primary: "#606060",
        secondary: "#4b4b4b",
        text: "#D6ED17",
    },
    {
        name: "Cyber",
        primary: "#00B1D2",
        secondary: "#008ea8",
        text: "#FDDB27",
    },
    {
        name: "Turquoise",
        primary: "#42EADD",
        secondary: "#2ec4b8",
        text: "#ffffff",
    },
    {
        name: "Blue",
        primary: "#2196f3",
        secondary: "#1976d2",
        text: "#ffffff",
    },
    {
        name: "Yellow",
        primary: "#FDDB27",
        secondary: "#dfc019",
        text: "#000000",
    },
    {
        name: "Green",
        primary: "#66bb6a",
        secondary: "#43a047",
        text: "#ffffff",
    },
    {
        name: "Pink",
        primary: "#f06292",
        secondary: "#d81b60",
        text: "#ffffff",
    },
    {
        name: "Red",
        primary: "#ef5350",
        secondary: "#c62828",
        text: "#ffffff",
    },
    {
        name: "Pansy",
        primary: "#673ab7",
        secondary: "#4527a0",
        text: "#ffc107",
    },
    {
        name: "Eclipse",
        primary: "#343148",
        secondary: "#252333",
        text: "#D7C49E",
    },
    {
        name: "Bumblebee",
        primary: "#404040",
        secondary: "#2e2e2e",
        text: "#FDDB27",
    },
    {
        name: "Charcoal",
        primary: "#404040",
        secondary: "#2e2e2e",
        text: "#FFFFFF",
    },
];

// Older versions rounded some saved swatches through HSL (e.g. #01bc8f to #01bc90).
function sameColor(a: string, b: string) {
    const x = colord(a).toRgb(), y = colord(b).toRgb();
    return x.a === y.a && Math.max(Math.abs(x.r-y.r), Math.abs(x.g-y.g), Math.abs(x.b-y.b)) <= 1;
}

export const KeycapSettings = () => {
    const { t } = useTranslation()
    const appearance = useKeyStyle(state => state.appearance);
    const previewKeys = (hold = false) => {
        void emitTo("main", "preview-animation", { animation: appearance.animation, animationDuration: appearance.animationDuration, hold });
    };
    const closeKeys = () => { void emitTo("main", "end-alignment-preview"); };
    useEffect(() => closeKeys, []);
    const setAppearance = useKeyStyle(state => state.setAppearance);

    const text = useKeyStyle(state => state.text);
    const setTextStyle = useKeyStyle(state => state.setText);

    const layout = useKeyStyle(state => state.layout);
    const setLayoutStyle = useKeyStyle(state => state.setLayout);

    const modifier = useKeyStyle(state => state.modifier);
    const setModifierStyle = useKeyStyle(state => state.setModifier);

    const color = useKeyStyle(state => state.color);
    const setColorStyle = useKeyStyle(state => state.setColor);

    const border = useKeyStyle(state => state.border);
    const setBorderStyle = useKeyStyle(state => state.setBorder);

    const background = useKeyStyle(state => state.background);
    const setBackgroundStyle = useKeyStyle(state => state.setBackground);


    const applyStyle = useKeyStyle(state => state.applyStyle);
    const saved = useKeyStyle(state => state.customPalette);
    const base = useKeyStyle.getInitialState();
    const match = (p: NonNullable<typeof saved>) => colorSchemes.find(s =>
        !p.color.useGradient && sameColor(p.color.color, s.primary) &&
        sameColor(p.color.secondaryColor, s.secondary) && sameColor(p.text, s.text) &&
        (!border.enabled || sameColor(p.border, s.name === "jackey" ? base.border.color : s.secondary)));
    const current = { color, text: text.color, border: border.color };
    const active = match(current);
    const customPalette = active ? saved : current;
    const palette = customPalette && !match(customPalette) ? [colorSchemes[0], { name: "custom", primary: customPalette.color.color,
        secondary: customPalette.color.secondaryColor, text: customPalette.text }, ...colorSchemes.slice(1)] : colorSchemes;
    const choosePalette = (scheme: KeycapTheme) => {
        const custom = scheme.name === "custom" ? customPalette : undefined;
        applyStyle({
            customPalette,
            ...(scheme.name === "jackey" ? { modifier: { ...modifier, highlight:false } } : {}),
            color: custom?.color ?? { color: scheme.primary, secondaryColor: scheme.secondary, useGradient: false },
            text: { ...text, color: scheme.text },
            border: { ...border, color: custom?.border ?? (scheme.name === "jackey" ? base.border.color : scheme.secondary) }
        });
    };
    const resetTitle = t("resetJackey", "Restore jackey style");
    const resetStyle = () => {
        const { layout, color, modifier, text, border, background } = base;
        applyStyle({ layout, color, modifier, text, border, background, customPalette,
            appearance: { ...appearance, style: "laptop" } });
    };

    const randomizeStyle = () => {
        if (!active) applyStyle({ customPalette });
        const scheme = colorSchemes[Math.floor(Math.random() * colorSchemes.length)];
        setLayoutStyle({
            showIcon: Math.random() > 0.5,
            showSymbol: Math.random() > 0.5,
        });
        setColorStyle({
            color: scheme.primary,
            secondaryColor: scheme.secondary,
            useGradient: Math.random() > 0.5,
        });
        setBorderStyle({ color: scheme.secondary, radius: Math.random() });
        setTextStyle({ color: scheme.text });
        if (modifier.highlight) {
            const modScheme = colorSchemes[Math.floor(Math.random() * colorSchemes.length)];
            setModifierStyle({
                color: modScheme.primary,
                secondaryColor: modScheme.secondary,
                borderColor: modScheme.secondary,
                textColor: modScheme.text,
            });
        } else if (background.enabled) {
            setBackgroundStyle({ color: scheme.text });
        }
    }

    return <div className="options">

        <h2 className="text-sm text-muted-foreground font-medium">{t('preset', 'Preset')}</h2>
        <div className="style-choices">
            {(["laptop", "mint", "lowprofile", "pbt", "minimal"] as const).map(style =>
                <button key={style} aria-pressed={appearance.style === style}
                    title={t(style, style)} aria-label={t(style, style)} onClick={() => {
                        setAppearance({ style });
                        previewKeys();
                    }}>
                    <KeySample style={style} />
                </button>)}
        </div>
        <Item variant="muted">
            <ItemActions className="w-full">
                <div className="palette-row" role="group" aria-label={t("paletteTitle", "Colors")}>
                    {palette.map(scheme => {
                        const custom = scheme.name === "custom";
                        const label = custom ? t("editedPalette", "Custom color") :
                            scheme.name === "jackey" ? t("myPalette", "My palette") : scheme.name;
                        const gradient = custom && customPalette?.color.useGradient;
                        return <button key={scheme.name} aria-pressed={(active?.name ?? "custom") === scheme.name}
                            aria-label={label} title={label} onClick={() => { choosePalette(scheme); previewKeys(); }}
                            style={{ color: scheme.text, background: gradient
                                ? `linear-gradient(${customPalette.color.angle ?? 180}deg, ${scheme.primary}, ${scheme.secondary})`
                                : scheme.primary }}>
                            {scheme.name === "jackey" ? "✦" : "a"}
                        </button>;
                    })}
                </div>
                <Button variant="ghost" size="icon" title={t("randomStyle", "Random style")}
                    aria-label={t("randomStyle", "Random style")} onClick={() => { randomizeStyle(); previewKeys(); }}><Shuffle /></Button>
                <Button variant="ghost" size="icon" title={resetTitle} aria-label={resetTitle} onClick={() => { resetStyle(); previewKeys(); }} className="active:rotate-90">
                    <HugeiconsIcon icon={Refresh01Icon} />
                </Button>

            </ItemActions>
        </Item>

        <Collapsible defaultOpen={true}>
            <CollapsibleTrigger>
                <h2 className="text-sm text-muted-foreground font-medium">{t('text', 'Text')}</h2>
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-y-4 pt-4">
                <Rule label={t("iconsInstead", "Use icons instead of words (Shift, Enter…)")}
                    checked={text.variant === "icon"} onChange={enabled => {
                        if (enabled && text.variant !== "icon") {
                            setTextStyle({ variant: "icon", beforeIcons: { variant: text.variant, showIcon: layout.showIcon } });
                            setLayoutStyle({ showIcon: true });
                        } else {
                            setTextStyle({ variant: text.beforeIcons?.variant ?? "text-short", beforeIcons: undefined });
                            setLayoutStyle({ showIcon: text.beforeIcons?.showIcon ?? false });
                        }
                    }} />

                <ItemGrid className="md:grid-cols-[240px_1fr]">
                    <div onPointerEnter={() => previewKeys(true)} onPointerLeave={closeKeys} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) closeKeys(); }}>
                    <AlignmentSelector
                        value={text.alignment}
                        onChange={(value) => { setTextStyle({ alignment: value }); previewKeys(true); }}
                        className="w-full h-48 text-2xl"
                    />
                    </div>
                    <ItemGroup>
                        <Item variant="muted" className="flex-2">
                            <ItemContent>
                                <ItemTitle>{t('size', 'Size')}</ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <NumberInput
                                    value={text.size}
                                    onChange={(value) => setTextStyle({ size: value })} minValue={8}
                                    className="w-28 h-8"
                                />
                            </ItemActions>
                        </Item>
                        <Item variant="muted" className="flex-2">
                            <ItemContent>
                                <ItemTitle>{t('variant', 'Variant')}</ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <Select value={text.variant} onValueChange={(value) => {
                                    setTextStyle({ variant: value as KeyStyleState["text"]["variant"], beforeIcons: undefined });
                                    if (value === "icon") {
                                        setLayoutStyle({ showIcon: true });
                                    }
                                }}>
                                    <SelectTrigger className="w-28">
                                        <SelectValue placeholder={t('textVariant', 'text variant')} />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="text">{t('fullText', 'Full Text')}</SelectItem>
                                        <SelectItem value="text-short">{t('shortText', 'Short Text')}</SelectItem>
                                        <SelectItem value="icon">{t('iconOnly', 'Icon Only')}</SelectItem>
                                    </SelectContent>
                                </Select>

                            </ItemActions>
                        </Item>
                        <Item variant="muted" className="flex-2">
                            <ItemContent>
                                <ItemTitle>{t('textCap', 'Text Cap')}</ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <ToggleGroup
                                    type="single"
                                    data-case-picker="" value={text.caps} onValueChange={(value) => value && setTextStyle({ caps: value as KeyStyleState["text"]["caps"] })}
                                    variant="outline"
                                    className="w-28"
                                >
                                    <ToggleGroupItem className="w-1/3" value="uppercase">{t('aa', 'AA')}</ToggleGroupItem>
                                    <ToggleGroupItem className="w-1/3" value="capitalize">{t('aa2', 'Aa')}</ToggleGroupItem>
                                    <ToggleGroupItem className="w-1/3" value="lowercase">{t('aa3', 'aa')}</ToggleGroupItem>
                                </ToggleGroup>
                            </ItemActions>
                        </Item>
                    </ItemGroup>
                </ItemGrid>
                <ItemGrid>
                    <Item variant="muted" className={modifier.highlight ? "" : "col-span-2"}>
                        <ItemContent>
                            <ItemTitle>{t('textColor', 'Text Color')}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <ColorInput value={text.color} onChange={(color) => setTextStyle({ color })} />
                        </ItemActions>
                    </Item>
                    {
                        modifier.highlight &&
                        <Item variant="muted">
                            <ItemContent>
                                <ItemTitle>{t('modifierColor', 'Modifier Color')}</ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <ColorInput value={modifier.textColor} onChange={(textColor) => setModifierStyle({ textColor })} />
                            </ItemActions>
                        </Item>
                    }
                </ItemGrid>
            </CollapsibleContent>
        </Collapsible>

        <Collapsible>
            <CollapsibleTrigger>
                <h2 className="text-sm text-muted-foreground font-medium">{t('layout', 'Layout')}</h2>
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-y-4 pt-4">
                <ItemGrid>
                    <Item variant="muted">
                        <ItemContent>
                            <ItemTitle>{t('icon', 'Icon')}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <Switch
                                checked={layout.showIcon}
                                onCheckedChange={(showIcon) => setLayoutStyle({ showIcon })}
                                disabled={text.variant === "icon"}
                            />
                        </ItemActions>
                    </Item>
                    <Item variant="muted">
                        <ItemContent>
                            <ItemTitle>{t('alignment', 'Alignment')}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <ToggleGroup
                                type="single"
                                value={layout.iconAlignment}
                                onValueChange={(value) => value && setLayoutStyle({ iconAlignment: value as KeyStyleState["layout"]["iconAlignment"] })}
                                variant="outline"
                                className="w-28"
                                disabled={!layout.showIcon}
                            >
                                <ToggleGroupItem className="w-1/3" value="flex-start">
                                    <HugeiconsIcon icon={AlignLeftIcon} />
                                </ToggleGroupItem>
                                <ToggleGroupItem className="w-1/3" value="center">
                                    <HugeiconsIcon icon={AlignHorizontalCenterIcon} />
                                </ToggleGroupItem>
                                <ToggleGroupItem className="w-1/3" value="flex-end">
                                    <HugeiconsIcon icon={AlignRightIcon} />
                                </ToggleGroupItem>
                            </ToggleGroup>
                        </ItemActions>
                    </Item>
                </ItemGrid>
                <Item variant="muted">
                    <ItemContent>
                        <ItemTitle>{t('symbol', 'Symbol')}</ItemTitle>
                        <ItemDescription>{t('displaySymbolCharactersLikeEtc', 'Display symbol characters like !, @, #, etc.')}</ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <Switch
                            checked={layout.showSymbol}
                            onCheckedChange={(showSymbol) => setLayoutStyle({ showSymbol })}
                        />
                    </ItemActions>
                </Item>
                {
                    appearance.style !== "minimal" &&
                    <Item variant="muted">
                        <ItemContent>
                            <ItemTitle>{t('pressCount', 'Press Count')}</ItemTitle>
                            <ItemDescription>{t('displayTheNumberOfTimesAKeyHasBeen', 'Display the number of times a key has been pressed.')}</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <Switch
                                checked={layout.showPressCount}
                                onCheckedChange={(showPressCount) => setLayoutStyle({ showPressCount })}
                            />
                        </ItemActions>
                    </Item>
                }
            </CollapsibleContent>
        </Collapsible>

        {
            appearance.style !== "minimal" &&
            <Collapsible>
                <CollapsibleTrigger>
                    <h2 className="text-sm text-muted-foreground font-medium">{t('color', 'Color')}</h2>
                </CollapsibleTrigger>
                <CollapsibleContent className="flex flex-col gap-y-4 pt-4">
                    <Item variant="muted">
                        <ItemContent>
                            <ItemTitle>{t('highlightModifier', 'Highlight Modifier')}</ItemTitle>
                            <ItemDescription>{t('useDifferentColorForModifierKeys', 'Use different color for modifier keys')}</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <Switch checked={modifier.highlight} onCheckedChange={(highlight) => setModifierStyle({ highlight })} />
                        </ItemActions>
                    </Item>
                    {
                        appearance.style !== "lowprofile" &&
                        <Item variant="muted">
                            <ItemContent>
                                <ItemTitle>{t('gradient', 'Gradient')}</ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <Switch
                                    checked={color.useGradient}
                                    onCheckedChange={(useGradient) => setColorStyle({ useGradient })}
                                />
                            </ItemActions>
                        </Item>
                    }
                    {color.useGradient && appearance.style !== "lowprofile" &&
                        <Item variant="muted">
                            <ItemContent><ItemTitle>{t("gradientAngle", "Gradient angle")}</ItemTitle></ItemContent>
                            <ItemActions>
                                <RangeEdit label={t("gradientAngle", "Gradient angle")} unit="°" max={360}
                                    value={color.angle ?? (appearance.style === "pbt" ? 90 : 180)}
                                    onChange={angle => setColorStyle({ angle })} />
                            </ItemActions>
                        </Item>}
                    {
                        (appearance.style === "laptop") ?
                            <ItemGrid>
                                <Item variant="muted" className={modifier.highlight ? "" : "col-span-2"}>
                                    <ItemContent>
                                        <ItemTitle>{t('normal', 'Normal')}</ItemTitle>
                                    </ItemContent>
                                    <ItemActions>
                                        <ColorInput value={color.color} onChange={(color) => setColorStyle({ color })} />
                                    </ItemActions>
                                </Item>
                                {
                                    modifier.highlight &&
                                    <Item variant="muted">
                                        <ItemContent>
                                            <ItemTitle>{t('modifier', 'Modifier')}</ItemTitle>
                                        </ItemContent>
                                        <ItemActions>
                                            <ColorInput value={modifier.color} onChange={(color) => setModifierStyle({ color })} />
                                        </ItemActions>
                                    </Item>
                                }
                            </ItemGrid> :
                            <>
                                {modifier.highlight && <h1>{t('normalColor', 'Normal Color')}</h1>}
                                <ItemGrid>
                                    <Item variant="muted">
                                        <ItemContent>
                                            <ItemTitle>{t('primary', 'Primary')}</ItemTitle>
                                        </ItemContent>
                                        <ItemActions>
                                            <ColorInput
                                                value={color.color}
                                                onChange={(color) => setColorStyle({ color })}
                                            />
                                        </ItemActions>
                                    </Item>
                                    <Item variant="muted">
                                        <ItemContent>
                                            <ItemTitle>{t('secondary', 'Secondary')}</ItemTitle>
                                        </ItemContent>
                                        <ItemActions>
                                            <ColorInput
                                                value={color.secondaryColor}
                                                onChange={(secondaryColor) => setColorStyle({ secondaryColor })}
                                            />
                                        </ItemActions>
                                    </Item>
                                </ItemGrid>
                                {
                                    modifier.highlight && <>
                                        <h1>{t('modifierColor', 'Modifier Color')}</h1>
                                        <ItemGrid>
                                            <Item variant="muted">
                                                <ItemContent>
                                                    <ItemTitle>{t('primary', 'Primary')}</ItemTitle>
                                                </ItemContent>
                                                <ItemActions>
                                                    <ColorInput
                                                        value={modifier.color}
                                                        onChange={(color) => setModifierStyle({ color })}
                                                    />
                                                </ItemActions>
                                            </Item>
                                            <Item variant="muted">
                                                <ItemContent>
                                                    <ItemTitle>{t('secondary', 'Secondary')}</ItemTitle>
                                                </ItemContent>
                                                <ItemActions>
                                                    <ColorInput
                                                        value={modifier.secondaryColor}
                                                        onChange={(secondaryColor) => setModifierStyle({ secondaryColor })}
                                                    />
                                                </ItemActions>
                                            </Item>
                                        </ItemGrid>
                                    </>
                                }
                            </>
                    }
                </CollapsibleContent>
            </Collapsible>
        }

        <Collapsible>
            <CollapsibleTrigger>
                <h2 className="text-sm text-muted-foreground font-medium">{t('border', 'Border')}</h2>
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-y-4 pt-4">
                <ItemGrid>
                    <Item variant="muted">
                        <ItemContent className="min-h-6 h-full justify-center">
                            <ItemTitle>{t('enable', 'Enable')}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <Switch id="borderEnabled" checked={border.enabled} onCheckedChange={(enabled) => setBorderStyle({ enabled })} />
                        </ItemActions>
                    </Item>
                    <Item variant="muted">
                        <ItemContent>
                            <ItemTitle>{t('width', 'Width')}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <NumberInput
                                minValue={0.5}
                                step={0.5}
                                value={border.width}
                                onChange={(width) => setBorderStyle({ width })}
                                className="max-w-20 h-8"
                                isDisabled={!border.enabled}
                            />
                        </ItemActions>
                    </Item>
                    <Item variant="muted" className={modifier.highlight ? "" : "col-span-2"}>
                        <ItemContent>
                            <ItemTitle>{t('color', 'Color')}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <ColorInput
                                value={border.color}
                                onChange={(color) => setBorderStyle({ color })}
                                disabled={!border.enabled}
                            />
                        </ItemActions>
                    </Item>
                    {
                        modifier.highlight && <Item variant="muted">
                            <ItemContent>
                                <ItemTitle>{t('modifierColor', 'Modifier Color')}</ItemTitle>
                            </ItemContent>
                            <ItemActions>
                                <ColorInput
                                    value={modifier.borderColor}
                                    onChange={(color) => setModifierStyle({ borderColor: color })}
                                    disabled={!border.enabled}
                                />
                            </ItemActions>
                        </Item>
                    }
                </ItemGrid>
                <Item variant="muted">
                    <ItemContent>
                        <ItemTitle>{t('radius', 'Radius')}</ItemTitle>
                    </ItemContent>
                    <ItemActions>
                        <div className="w-4 h-4 border-l-2 border-t-2 border-primary/50" style={{ borderTopLeftRadius: `${border.radius * 100}%` }} />
                        <RangeEdit label={t('radius', 'Radius')} unit="%" max={100}
                            value={Math.round(border.radius * 100)} onChange={v => setBorderStyle({ radius: v / 100 })} />
                    </ItemActions>
                </Item>
            </CollapsibleContent>
        </Collapsible>

        <Collapsible>
            <CollapsibleTrigger>
                <h2 className="text-sm text-muted-foreground font-medium">{t('background', 'Background')}</h2>
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-y-4 pt-4">
                <ItemGrid>
                    <Item variant="muted">
                        <ItemContent className="min-h-6 h-full justify-center">
                            <ItemTitle>{t('enable', 'Enable')}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <Switch checked={background.enabled} onCheckedChange={(enabled) => setBackgroundStyle({ enabled })} />
                        </ItemActions>
                    </Item>
                    <Item variant="muted">
                        <ItemContent>
                            <ItemTitle>{t('color', 'Color')}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <ColorInput value={background.color} onChange={(color) => setBackgroundStyle({ color })} disabled={!background.enabled} />
                        </ItemActions>
                    </Item>
                </ItemGrid>
            </CollapsibleContent>
        </Collapsible>
    </div>;
}

function RangeEdit({ label, unit, value, max, onChange }: {
    label: string; unit: string; value: number; max: number; onChange: (value: number) => void;
}) {
    return <>
        <Slider min={0} max={max} step={1} value={[value]} aria-label={label}
            onValueChange={([next]) => onChange(next)} className="w-40 h-8 mx-2" />
        <label className="range-edit">
            <NumberInput aria-label={label} minValue={0} maxValue={max} step={1}
                value={value} onChange={v => { if (Number.isFinite(v)) onChange(v); }} />
            {unit}
        </label>
    </>;
}
