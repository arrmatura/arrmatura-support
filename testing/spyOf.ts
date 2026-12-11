import type { WebClientServiceStub } from "./WebClientServiceStub.ts";

/** The recorded calls of a service built over the stub; the service's own type does not declare them. */
export const spyOf = (service: unknown): WebClientServiceStub => service as WebClientServiceStub;
