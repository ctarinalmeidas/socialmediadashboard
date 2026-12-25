/** Pedidos em curso, por chave: continuam quando se sai da página, e ao voltar o estado é o verdadeiro. */
import { useSyncExternalStore } from "react";

const running = new Set<string>(), watchers = new Set<() => void>();
export const isRunning = (k: string) => running.has(k);
export const setRunning = (k: string, on: boolean) => { if (on) running.add(k); else running.delete(k); watchers.forEach((f) => f()); };
const watch = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
export const useRunning = (k: string) => useSyncExternalStore(watch, () => running.has(k), () => false);
