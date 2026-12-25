/// <reference types="vite/client" />
import type { VoxPilotBridge } from '../electron/preload';

declare global {
  interface Window {
    voxpilot: VoxPilotBridge;
  }
}
