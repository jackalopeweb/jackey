import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Check, FolderOpen, Plus, RefreshCw, Search, X } from "lucide-react";
import { Button } from "../ui/button";
import { useKeyEvent } from "@/stores/key_event";
import { toast } from "sonner";

type App = {name:string; exe:string; running:boolean};
const normalize=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");

export function AppPicker(){
    const apps=useKeyEvent(s=>s.apps);
    const mode=useKeyEvent(s=>s.appMode);
    const [opened,show]=useState(false);
    const [query,search]=useState("");
    const [catalog,setCatalog]=useState<App[]>([]);
    const [version,refresh]=useState(0);
    const [loading,busy]=useState(false);
    useEffect(()=>{
        let live=true;
        busy(true);
        invoke<App[]>("application_list").then(items=>{
            if(live)setCatalog((items??[]).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:"base"})));
        }).catch(()=>{if(live)toast.error("Не удалось загрузить список программ")})
          .finally(()=>{if(live)busy(false)});
        return ()=>{live=false};
    },[version]);
    const save=(names:string[])=>{
        const unique=[...new Set(names)];
        if(unique.length>256){toast.error("Можно выбрать до 256 программ");return}
        useKeyEvent.getState().applyPreferences({apps:unique});
    };
    const remove=(exe:string)=>save(apps.filter(n=>n!==exe));
    const pick=async()=>{
        const files=await open({multiple:true,filters:[{name:"Программы",extensions:["exe"]}]});
        if(files)save([...apps,...files.map(f=>f.split(/[\\/]/).pop()!.toLowerCase())]);
    };
    const term=normalize(query);
    const results=catalog.filter(a=>normalize(a.name).includes(term)||normalize(a.exe).includes(term));
    return <div className="flex flex-col gap-3 min-w-0 w-full">
        <div className="flex flex-wrap gap-2 items-center">
            <Button variant="outline" aria-expanded={opened} onClick={()=>{
                if(!opened){refresh(n=>n+1);search("")}
                show(!opened);
            }}>{opened?<Check/>:<Plus/>}{opened?"Готово":"Добавить приложение"}</Button>
            {apps.map(exe=><Button variant="outline" className="max-w-full" key={exe} title={exe} aria-label={"Убрать "+exe} onClick={()=>remove(exe)}>
                <span className="truncate">{catalog.find(a=>a.exe===exe)?.name??exe}</span><X/>
            </Button>)}
            {!apps.length && mode==="only" && <span className="text-sm">Показ скрыт, пока список пуст</span>}
        </div>
        {opened && <section className="rounded-2xl border bg-background p-3 text-base" onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();show(false)}}}>
            <div className="flex gap-2 items-center border-b pb-2">
                <Search size={19} className="text-muted-foreground"/>
                <input autoFocus type="search" aria-label="Поиск программ" placeholder="Поиск программ"
                    className="min-w-0 flex-1 bg-transparent outline-none" value={query} onChange={e=>search(e.target.value)}/>
                <Button variant="ghost" size="icon" aria-label="Обновить список" disabled={loading} onClick={()=>refresh(n=>n+1)}><RefreshCw/></Button>
            </div>
            <div className="overflow-y-auto max-h-56 my-2 overscroll-contain" key={term}>
                {results.map(a=>{
                    const selected=apps.includes(a.exe);
                    return <button type="button" key={a.exe} aria-pressed={selected}
                        className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-[var(--tint)] aria-pressed:bg-[var(--tint)]"
                        onClick={()=>selected?remove(a.exe):save([...apps,a.exe])}>
                        <span className="flex-1 truncate" title={a.name}>{a.name}</span>
                        {a.running && <span className="text-xs text-[var(--mint)]">Открыто</span>}
                        <span className="truncate max-w-[38%] text-sm text-muted-foreground">{a.exe}</span>
                        <Check size={18} className={selected?"text-[var(--mint)]":"invisible"}/>
                    </button>
                })}
                {!results.length && <p className="py-3 text-sm text-muted-foreground">{loading?"Ищу программы…":"Не найдено. Открой программу и обнови список или выбери файл."}</p>}
            </div>
            <div className="flex justify-between gap-2 border-t pt-2">
                <Button variant="ghost" onClick={pick}><FolderOpen/>Выбрать .exe</Button>
                <Button variant="outline" onClick={()=>show(false)}>Готово</Button>
            </div>
        </section>}
    </div>;
}
