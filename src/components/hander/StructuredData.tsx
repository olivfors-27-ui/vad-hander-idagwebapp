import { useEffect } from "react";

/**
 * Lägger in JSON-LD (schema.org) i dokumentets head. Sidans data finns först i
 * webbläsaren, så taggen skapas när komponenten renderas och tas bort när den
 * lämnar sidan. Ett id per typ gör att en ny sida ersätter den gamla taggen i
 * stället för att lägga till en dubbel.
 */
export function StructuredData({ id, data }: { id: string; data: unknown }) {
  const json = data ? JSON.stringify(data) : "";

  useEffect(() => {
    if (!json) return;
    let script = document.getElementById(id) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.type = "application/ld+json";
      script.id = id;
      document.head.appendChild(script);
    }
    script.text = json;
    return () => {
      document.getElementById(id)?.remove();
    };
  }, [id, json]);

  return null;
}
