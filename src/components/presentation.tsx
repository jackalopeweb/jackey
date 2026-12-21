import { useEffect, useRef } from "react";
import { useKeyStyle } from "@/stores/key_style";
import { useKeyEvent } from "@/stores/key_event";
import { invoke } from "@tauri-apps/api/core";

export function Presentation(){
    const canvas=useRef<HTMLCanvasElement>(null);
    const shade=useRef<HTMLDivElement>(null);
    const color=useKeyStyle(s=>s.color.color);
    useEffect(()=>{
        const el=canvas.current!, layer=shade.current!;
        const ctx=el.getContext("2d")!;
        const resize=()=>{
            el.width=innerWidth*devicePixelRatio;
            el.height=innerHeight*devicePixelRatio;
            ctx.scale(devicePixelRatio,devicePixelRatio);
            ctx.lineCap=ctx.lineJoin="round";
        };
        resize();
        let pen=false, x=0,y=0,light=false, pending=false, last=-100;
        const luminance=[1,3,5].reduce((sum,i,k)=>sum+parseInt(color.slice(i,i+2),16)*[.299,.587,.114][k],0);
        const point=(a:number,b:number)=>{
            layer.style.background="radial-gradient(circle at "+a+"px "+b+"px, transparent 96px, rgb(5 12 20 / 54%) 148px)";
            if(!pending && performance.now()-last>85){
                last=performance.now();pending=true;
                invoke<boolean[]>("light_backgrounds",{points:[[Math.round(a),Math.round(b)]]})
                    .then(v=>{light=!!v?.[0]}).catch(()=>{}).finally(()=>{pending=false});
            }
            if(pen){
                ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);
                const similar=light===(luminance>132);
                ctx.lineWidth=similar?8:6;
                ctx.strokeStyle=luminance>132?"#111923":"#fff";
                ctx.stroke();
                ctx.lineWidth=4;ctx.strokeStyle=color;ctx.stroke();
            }
            x=a;y=b;
        };
        const mouse=useKeyEvent.getState().mouse;
        point(mouse.x/devicePixelRatio,mouse.y/devicePixelRatio);
        el.onpointerdown=e=>{
            if(e.button===2){pen=false;ctx.clearRect(0,0,innerWidth,innerHeight);return}
            if(e.button!==0)return;
            x=e.clientX;y=e.clientY;pen=true;el.setPointerCapture(e.pointerId);
            point(x+.01,y);
        };
        el.onpointermove=e=>{if(!(e.buttons&1))pen=false;point(e.clientX,e.clientY)};
        el.onpointerup=el.onpointercancel=el.onlostpointercapture=()=>{pen=false};
        window.addEventListener("resize",resize);
        return ()=>{window.removeEventListener("resize",resize);el.onpointerdown=el.onpointermove=el.onpointerup=el.onpointercancel=el.onlostpointercapture=null};
    },[color]);
    return <div className="fixed inset-0" style={{background:"rgba(0,0,0,.01)"}} onContextMenu={e=>e.preventDefault()}>
        <div ref={shade} className="absolute inset-0"/>
        <canvas ref={canvas} className="absolute inset-0 w-full h-full touch-none cursor-crosshair"/>
    </div>;
}
