/** One full-window menu. The app shows one at a time. */
export interface Screen {
  readonly el: HTMLElement;
  /** Set when the screen draws its own 3D picture instead of the county. */
  frame?(dt: number): void;
  /** Escape or the gamepad's back button. */
  back(): void;
  leave?(): void;
}
