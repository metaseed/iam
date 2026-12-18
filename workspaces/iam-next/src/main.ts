import '@std-ui/components/tokens.css';
import '@std-ui/components/base.css';
import './ui/app-tokens.css';
import './app.ts';
import { registerServiceWorker } from './pwa.ts';
import { initTheme } from '@std-ui/components';
import { installRefresher } from './oauth/session.ts';

installRefresher();
initTheme({ storageKey: 'iam.theme' }); // the key the app has always used, so saved choices survive
void registerServiceWorker();
