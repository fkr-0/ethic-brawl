/** Resolve the browser mount without changing production artifact relocatability. */
export function resolveViteBase(command: 'serve' | 'build'): string {
  // Production artifacts are relocatable below the artifacts hub, while the
  // dev server needs the real application mount so Vite can strip the prefix
  // before serving source-tree sprite assets.
  return command === 'serve' ? '/ethic-brawl/' : './';
}
