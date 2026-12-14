import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Check, Moon, Sun } from "lucide-react"
import { useTranslation } from "react-i18next"
import { useEffect, useRef, useState } from "react"

export function ThemeModeToggle() {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const show = () => {
    clearTimeout(timer.current)
    setOpen(true)
  }
  return <div className="relative" onMouseEnter={show}
    onMouseLeave={() => { timer.current = window.setTimeout(() => setOpen(false), 160) }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}
    onKeyDown={e => {
      if (e.key === "Escape") { setOpen(false); e.currentTarget.querySelector("button")?.focus() }
    }}>
    <Button variant="ghost" size="icon" aria-expanded={open}
      aria-label={t("toggleTheme", "Toggle theme")} onClick={show}>
      <Sun className="dark:hidden" /><Moon className="hidden dark:block" />
    </Button>
    {open && <div className="absolute z-50 top-full right-0 pt-1.5">
      <div className="bg-popover text-popover-foreground rounded-xl shadow-lg w-48 p-1 border animate-in fade-in slide-in-from-top-1">
        {(["light", "dark", "system"] as const).map(mode =>
          <button key={mode} aria-pressed={mode === theme}
            className="flex items-center justify-between w-full rounded-lg px-3 py-2 hover:bg-accent text-sm"
            onClick={() => { setTheme(mode); setOpen(false) }}>
            {t(mode, { light: "Light", dark: "Dark", system: "System" }[mode])}
            {mode === theme && <Check size={16} className="text-[var(--mint)]" />}
          </button>)}
      </div>
    </div>}
  </div>
}
