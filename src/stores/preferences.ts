import * as v from "valibot";
import { alignmentForRow } from "@/types/style";
import { MappedKeys } from "@/types/event";

const bool = v.boolean();
const number = v.pipe(v.number(), v.finite(), v.minValue(-100000), v.maxValue(100000));
const positive = v.pipe(number, v.minValue(0));
const hex = v.pipe(v.string(), v.regex(/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i));
const alignment = v.picklist(Object.keys(alignmentForRow) as (keyof typeof alignmentForRow)[]);
const colors = v.object({color:hex, secondaryColor:hex, useGradient:bool, angle:v.optional(number)});
export const styleSchema = v.object({
    appearance: v.object({
        monitor:v.nullable(v.pipe(v.string(),v.maxLength(256))),
        flexDirection:v.picklist(["row","column"]), alignment,
        marginX:positive, marginY:positive, animation:v.picklist(["none","fade","zoom","float","slide"]),
        animationDuration:v.pipe(positive,v.maxValue(10)), style:v.picklist(["mint","minimal","laptop","lowprofile","pbt"])
    }),
    layout:v.object({showIcon:bool,showSymbol:bool,showPressCount:bool,iconAlignment:v.picklist(["flex-start","center","flex-end"])}),
    color:colors,
    modifier:v.object({highlight:bool,color:hex,secondaryColor:hex,textColor:hex,borderColor:hex}),
    text:v.object({size:positive,color:hex,alignment,caps:v.picklist(["uppercase","capitalize","lowercase"]),
        variant:v.picklist(["text","text-short","icon"]),
        beforeIcons:v.optional(v.object({variant:v.picklist(["text","text-short"]),showIcon:bool}))}),
    border:v.object({enabled:bool,width:positive,color:hex,radius:positive}),
    background:v.object({enabled:bool,color:hex}),
    mouse:v.object({showClicks:bool,size:positive,color:hex,keepHighlight:bool,showIndicator:bool,
        keepIndicator:bool,indicatorSize:positive,indicatorOffsetX:number,indicatorOffsetY:number}),
    customPalette:v.optional(v.object({color:colors,text:hex,border:hex}))
});

const shortcut = v.pipe(v.array(v.pipe(v.string(),v.regex(/^[A-Za-z0-9_]{1,48}$/))),v.maxLength(8));
const events = v.object({
    inkDelay:v.optional(v.pipe(v.number(),v.minValue(0),v.maxValue(30)),2),
    smartMove:v.optional(bool,false),presentation:v.optional(bool,false),
    appMode:v.optional(v.picklist(["off","only","except"]),"off"),
    apps:v.optional(v.pipe(v.array(v.pipe(v.string(),v.maxLength(260),v.regex(/^[^\\/]+\.exe$/i))),v.maxLength(256)),[]),
    dragThreshold:positive, filter:v.picklist(["none","modifiers","custom"]),
    allowedKeys:v.pipe(v.array(v.pipe(v.string(),v.check(k=>MappedKeys.has(k)))),v.maxLength(512)),
    showEventHistory:bool,maxHistory:v.pipe(positive,v.integer(),v.minValue(2),v.maxValue(12)),
    showMouseEvents:bool,lingerDurationMs:v.pipe(v.number(),v.minValue(0),v.maxValue(86400000)),
    englishLabels:bool,staticHold:bool,allShortcuts:bool,lensEnabled:v.optional(bool,false),findCursor:bool,toggleShortcut:shortcut
});

// Explicit allowlist keeps transient input, counters and application methods out of backups.
export const preferences = v.object({
    format:v.literal("jackey/1"),
    language:v.picklist(["ru-RU","en-US","zh-TW","zh-CN","fr-FR","es-ES"]),
    theme:v.picklist(["light","dark","system"]), startup:bool,
    correction:v.object({enabled:bool,mode:v.picklist(["manual","auto"]),
        shortcut:v.pipe(shortcut,v.minLength(2),v.maxLength(5)),
        exceptions:v.pipe(v.string(),v.maxLength(8000))}),
    style:styleSchema, events
});
export type Preferences = v.InferOutput<typeof preferences>;
export type Backup = Preferences | { format:"legacy"; style:Preferences["style"] };

export function parseBackup(raw:string):Backup {
    if (raw.length > 262144) throw new Error("size");
    const data = JSON.parse(raw);
    if ("format" in data) return v.parse(preferences,data);
    return { format:"legacy",style:v.parse(styleSchema,data) };
}
