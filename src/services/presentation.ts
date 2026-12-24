export interface PresentationController {
  readonly blocked: boolean;
  check(): void;
  dispose(): void;
}

/** Device presentation is transient UI state, never part of a player save. */
export function initPresentation(): PresentationController {
  return {
    blocked: false,
    check: () => {},
    dispose: () => {},
  };
}
