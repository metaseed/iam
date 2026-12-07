// Layout shared by every routed page element (light DOM). Each page lists it in `static styles`; std-ui scopes a
// light-DOM sheet to the page's own tag with `@scope`, and `:host` means the page element.
import { css } from '@std-ui/core';

export const pageStyles = css`
	:host { display: block; max-width: 52rem; margin: 0 auto; padding: 1rem; }
`;
