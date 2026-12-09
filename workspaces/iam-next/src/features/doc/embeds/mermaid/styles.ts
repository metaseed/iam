import { css } from '@std-ui/core';

// Diagrams.
export const styles = css`
	.mermaid-diagram { margin: 1em 0; overflow-x: auto; text-align: center; }
	.mermaid-diagram .mermaid-source { text-align: left; white-space: pre; }
	.mermaid-diagram.mermaid-done svg { max-width: 100%; height: auto; }
	.mermaid-diagram.mermaid-error { outline: 1px solid var(--iam-error); }
`;
