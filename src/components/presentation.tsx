import { useLayoutEffect, useRef } from "react";
import { useKeyEvent } from "@/stores/key_event";
import { useKeyStyle } from "@/stores/key_style";

type Props = {active:boolean; onDone:(visible:boolean)=>void};

export function Presentation({active,onDone}:Props){
    const surface=useRef<SVGSVGElement>(null);
    const color=useKeyStyle(s=>s.color.color);
    const delay=useKeyEvent(s=>s.inkDelay);
    const current=useRef<SVGPathElement|null>(null);

    useLayoutEffect(()=>{
        const svg=surface.current!;
        current.current=null;
        if(active)return;
        const paths=Array.from(svg.querySelectorAll("path"));
        if(!paths.length){onDone(false);return}
        const lengths=paths.map(path=>Math.max(30,path.getTotalLength()));
        const total=lengths.reduce((sum,n)=>sum+n,0);
        const duration=Math.min(2400,Math.max(650,total*.8));
        let elapsed=delay*1000;
        const animations=paths.map((path,i)=>{
            const time=duration*lengths[i]/total;
            const animation=path.animate([
                {strokeDashoffset:"0",opacity:1},
                {strokeDashoffset:"-0.8",opacity:1,offset:.8},
                {strokeDashoffset:"-1",opacity:0}
            ],{delay:elapsed,duration:time,fill:"both"});
            elapsed+=time;
            return animation;
        });
        animations[animations.length-1].onfinish=()=>onDone(false);
        return ()=>{
            for(const animation of animations){
                animation.onfinish=null;
                const line=(animation.effect as KeyframeEffect).target as SVGPathElement;
                if(animation.playState==="finished")line.remove();
                else animation.commitStyles();
                animation.cancel();
            }
        };
    },[active,delay,onDone]);

    return <svg ref={surface} className="fixed inset-0 w-full h-full touch-none"
        style={{pointerEvents:active?"auto":"none",cursor:"crosshair",background:active?"rgba(0,0,0,.005)":"transparent"}}
        onContextMenu={e=>e.preventDefault()}
        onPointerDown={e=>{
            if(!active)return;
            const svg=e.currentTarget;
            if(e.button===2){svg.replaceChildren();current.current=null;return}
            if(e.button!==0)return;
            const line=document.createElementNS("http://www.w3.org/2000/svg","path");
            line.setAttribute("fill","none");
            line.setAttribute("stroke",color);
            line.setAttribute("stroke-width","4");
            line.setAttribute("stroke-linecap","round");
            line.setAttribute("stroke-linejoin","round");
            line.setAttribute("pathLength","1");
            line.setAttribute("stroke-dasharray","1 1");
            line.setAttribute("d",`M${e.clientX} ${e.clientY}l.01 0`);
            svg.append(line);
            svg.setPointerCapture(e.pointerId);
            current.current=line;
        }}
        onPointerMove={e=>{
            const line=current.current;
            if(!active||!line||!(e.buttons&1))return;
            const samples=e.nativeEvent.getCoalescedEvents?.();
            const points=samples?.length?samples:[e.nativeEvent];
            line.setAttribute("d",line.getAttribute("d")+points.map(p=>"L"+p.clientX+" "+p.clientY).join(""));
        }}
        onLostPointerCapture={()=>{current.current=null}}
        onPointerUp={()=>{current.current=null}}
        onPointerCancel={()=>{current.current=null}}
    />;
}
