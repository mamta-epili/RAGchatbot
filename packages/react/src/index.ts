/**
 * @guardrag/react — React bindings for @guardrag/core.
 *
 *   <RagChat client={client} />            full panel
 *   useRagChat({ client })                 headless state for a custom UI
 */
export { RagChat, type RagChatProps } from "./RagChat.js";
export { useRagChat, type UiMessage, type UseRagChatOptions, type UseRagChatReturn } from "./useRagChat.js";
export { SourceList, renderWithCitations, type SourceListProps } from "./Citations.js";
export { CSS as guardRagCss, injectStyles } from "./styles.js";
