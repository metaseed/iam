import './ui/tokens.css';
import './ui/base.css';
import './app.ts';
import { registerServiceWorker } from './pwa.ts';
import { initTheme } from './ui/theme.ts';

initTheme();
void registerServiceWorker();
