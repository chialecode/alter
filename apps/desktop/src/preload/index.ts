import { contextBridge } from 'electron';
import { version } from '../../package.json';

contextBridge.exposeInMainWorld('alter', { version } satisfies Window['alter']);
