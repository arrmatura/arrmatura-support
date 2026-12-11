import { expect } from "bun:test";
import { waitFor } from "./waitFor.ts";

/** Waits until a service that sets `isLoading` on its first line has finished loading. */
export const settled = (service: { isLoading: boolean }) => waitFor(() => expect(service.isLoading).toBe(false));
