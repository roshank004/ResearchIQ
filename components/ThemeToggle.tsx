"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const value = localStorage.getItem("researchiq-theme") === "dark";
    document.documentElement.classList.toggle("dark", value);
    setDark(value);
  }, []);
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("researchiq-theme", next ? "dark" : "light");
    setDark(next);
  };
  return <button type="button" onClick={toggle} aria-label={`Switch to ${dark ? "light" : "dark"} mode`} className="surface grid size-10 place-items-center rounded-xl">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>;
}
