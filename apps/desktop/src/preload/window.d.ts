import type { Workspace } from '../shared/workspace';

declare global {
  interface Window {
    readonly alter: Workspace;
  }
}
