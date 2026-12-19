export const registrars: readonly string[] = ["Vanesa", "Carlos", "Edu", "Celeste"];

export function creationActor(account: string, selected: unknown) {
  if (typeof selected !== "string" || !registrars.includes(selected)) return account;
  return `personal: ${selected} (selección manual · cuenta: ${account.replace(/^personal: /, "")})`;
}
