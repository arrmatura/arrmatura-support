/** One `.xml` source, plus the class implementing it when a `<Name>.ts` sits beside the file. */
export type Source = {
  /** Identifier the import binds to — the basename with dots turned into underscores. */
  key: string;
  /** File name, used for ordering and for the duplicate check. */
  name: string;
  /** Import specifier of the `.xml`. */
  xml: string;
  /** Import specifier of the sibling `.ts`, when there is one. */
  service?: string;
  /**
   * True when the `.xml` holds nothing but the signature stub of `service` — one `<Component>`,
   * named after the file. Such a stub is never imported: the class registers under the very same
   * tag and the registry is last-write-wins, so the stub would be dead weight.
   */
  stubOnly?: boolean;
};
