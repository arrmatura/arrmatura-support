/** A service's signature: the mark of a stub, `<Name>.xml` beside the class in `<Name>.ts`. */
const SERVICE = /<Signature\b[^>]*\bkind="service"/;
const SIGNED = /<(Method|Prop|State)\s[^>]*?\bid="([^"]+)"/g;

/**
 * What the service stub `text` signs, each with its tag; `null` for any other CML. An id may stand for a family of
 * names: `all<Store>` for each name that starts with `all`, `<key>` for every name.
 */
export function signedOf(text: string): { tag: string; id: string }[] | null {
  if (!SERVICE.test(text)) return null;
  return [...text.matchAll(SIGNED)].map(([, tag, id]) => ({
    tag,
    id: id.replaceAll("&lt;", "<").replaceAll("&gt;", ">"),
  }));
}
