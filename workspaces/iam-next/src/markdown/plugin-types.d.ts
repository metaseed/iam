// These markdown-it plugins ship no types; they are all plain `md.use(plugin, options)` plugins.
type MdPlugin = (md: import('markdown-it').default, ...options: any[]) => void;

declare module 'markdown-it-sub' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-sup' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-ins' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-mark' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-abbr' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-deflist' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-footnote' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-imsize' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-video' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-container' { const plugin: MdPlugin; export default plugin; }
declare module 'markdown-it-emoji' { export const full: MdPlugin; export const light: MdPlugin; export const bare: MdPlugin; }
