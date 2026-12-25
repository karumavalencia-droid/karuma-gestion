export const allergenEnglish: Record<string, string> = {
  "Información parcial. Si tienes alergias, consulta al equipo antes de pedir para confirmar ingredientes y posibles contactos cruzados. La ausencia de una indicación no garantiza que el plato sea seguro.": "Partial information. If you have allergies, ask our team about ingredients and possible cross-contact before ordering. A missing label does not mean a dish is safe.",
  "Consultar alérgenos con el equipo": "Ask our team about allergens",
  "Contiene:": "Contains:",
  "Consultar antes de pedir:": "Check before ordering:",
  "pescado": "fish",
  "crustáceos": "crustaceans",
  "moluscos": "molluscs",
  "leche": "milk",
  "soja": "soy",
  "sésamo": "sesame",
  "mostaza": "mustard",
  "gluten": "gluten",
  "huevo": "egg",
  "almendra": "almond",
  "frutos de cáscara": "tree nuts",
  "sulfitos": "sulphites"
};

type Allergen = "pescado" | "crustáceos" | "moluscos" | "leche" | "soja" | "sésamo" | "mostaza" | "gluten" | "huevo" | "almendra" | "frutos de cáscara" | "sulfitos";

export interface AllergenInfo {
  contiene?: Allergen[];
  consultar?: Allergen[];
}

export function AllergyNotice() {
  return <p className="my-4 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950">Información parcial. Si tienes alergias, consulta al equipo antes de pedir para confirmar ingredientes y posibles contactos cruzados. La ausencia de una indicación no garantiza que el plato sea seguro.</p>;
}

export function MenuAllergens({ info }: { info: AllergenInfo }) {
  if (!info.contiene?.length && !info.consultar?.length) {
    return <p className="mt-1 text-sm text-stone-700">Consultar alérgenos con el equipo</p>;
  }
  function line(title: string, values?: Allergen[]) {
    if (!values?.length) return null;
    return <p className="mt-1 text-sm text-amber-950">
      <strong>{title}</strong>{" "}
      {values.map((value, i) => <span key={value}>{i > 0 && ", "}<span>{value}</span></span>)}
    </p>;
  }
  return <>
    {line("Contiene:", info.contiene)}
    {line("Consultar antes de pedir:", info.consultar)}
  </>;
}
