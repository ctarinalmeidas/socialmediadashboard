"use client";
import { Lightbulb } from "lucide-react";
import { useStore } from "@/lib/store";
import { draftPoint, useAddPoint } from "@/lib/use-brainstorm";
import type { IdeaDraft } from "@/lib/idea-bank";
import type { Brand } from "@/lib/types";
import { SaveIdea } from "./save-idea";

/** Levar um dado de qualquer página para o Brainstorm. Ao lado do botão de guardar, com o mesmo aspeto; carregar outra vez retira. */
export function ToBrainstorm({ brand, draft, img }: { brand: Brand; draft: IdeaDraft; img?: string }) {
  const { toast } = useStore();
  const { has, toggle } = useAddPoint(brand);
  const p = draftPoint(draft, img);
  const on = has(p.id);
  return (
    <button type="button" className={`idea-save${on ? " on" : ""}`} aria-pressed={on} aria-label={`Adicionar ao brainstorm: ${draft.title}`} title={on ? "No brainstorm. Retirar" : "Adicionar ao brainstorm"}
      onClick={(e) => {
        e.preventDefault(); e.stopPropagation();
        const r = toggle(p), go = { label: "Abrir brainstorm", href: "/brainstorm" };
        if (r === "junto") toast("Adicionado ao brainstorm.", go);
        else if (r === "cheio") toast("O brainstorm já tem 4 insights escolhidos. Este ficou nas sugestões.", go);
        else toast("Retirado do brainstorm.");
      }}>
      <Lightbulb aria-hidden fill={on ? "currentColor" : "none"} />
    </button>
  );
}

/** Os dois destinos de um dado: levar para o Brainstorm e guardar no banco de ideias. */
export const IdeaActions = (p: { brand: Brand; draft: IdeaDraft; img?: string }) => <span className="bs-pair"><ToBrainstorm {...p} /><SaveIdea brand={p.brand} draft={p.draft} /></span>;
