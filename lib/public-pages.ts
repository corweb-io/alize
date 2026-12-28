/** Pages anyone can read without an account. */
export const PUBLIC_PAGES = [
  { href: "/aide/connecteur", label: "Connecteur IA" },
  { href: "/support", label: "Support" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/conditions", label: "Conditions et mentions légales" },
] as const;

export function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGES.some(({ href }) => href === pathname);
}
