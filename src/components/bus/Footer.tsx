import { tr } from "@/i18n";
import logoLight from "@/assets/nccusa-logo-light.png";

export function Footer() {
  return (
    <footer className="flex items-center gap-3 px-5 pb-10 pt-6">
      <img src={logoLight} alt="" className="h-10 w-auto dark:invert dark:hue-rotate-180" />
      <span className="grid leading-tight">
        <span className="text-sm font-bold text-text-primary">{tr("政大學生會", "NCCU Student Association")}</span>
        <span lang="en" className="text-xs font-medium text-text-secondary">NCCUSA</span>
        <span className="mt-1 text-xs text-text-secondary">© {new Date().getFullYear()} {tr("政大學生會", "NCCUSA")}</span>
      </span>
    </footer>
  );
}
